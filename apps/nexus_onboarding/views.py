"""
nexus_onboarding.views
======================
DRF APIViews for the onboarding pipeline.

All business logic lives in services.py. Views handle:
- Request validation via serializers
- Session lookup and 404 handling
- Calling service functions
- Consistent response formatting
"""

from django.utils import timezone
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework import status

from .models import ConfigurationStep, OnboardingAnswer, OnboardingSession
from .serializers import (
    ConfigurationPlanSerializer,
    ConfigurationStepSerializer,
    ExecuteStepSerializer,
    OnboardingSessionSerializer,
    SubmitAnswerRequestSerializer,
)
from . import services


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _get_session_or_404(pk) -> tuple['OnboardingSession | None', 'Response | None']:
    """Return (session, None) on success or (None, 404 Response) on miss."""
    try:
        session = OnboardingSession.objects.get(pk=pk)
        return session, None
    except OnboardingSession.DoesNotExist:
        return None, Response(
            {'error': 'Onboarding session not found.'},
            status=status.HTTP_404_NOT_FOUND,
        )


# ---------------------------------------------------------------------------
# Session CRUD
# ---------------------------------------------------------------------------

class OnboardingSessionCreateView(APIView):
    """
    POST /api/onboarding/sessions/
    Create a new OnboardingSession and return the session details
    together with the first question in the flow.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request):
        try:
            # Derive org_schema from the tenant attached to the request by
            # django-tenants middleware; fall back to a safe default.
            tenant = getattr(request, 'tenant', None)
            org_schema = getattr(tenant, 'schema_name', 'public')

            first_question = services.get_first_question()
            session = OnboardingSession.objects.create(
                org_schema=org_schema,
                status='IN_PROGRESS',
                current_question_id=first_question['id'],
            )
            serializer = OnboardingSessionSerializer(session)
            return Response(
                {
                    'session': serializer.data,
                    'next_question': first_question,
                },
                status=status.HTTP_201_CREATED,
            )
        except Exception as exc:
            return Response(
                {'error': str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )


class OnboardingSessionDetailView(APIView):
    """
    GET /api/onboarding/sessions/{id}/
    Return full session state including all submitted answers.
    """
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        session, err = _get_session_or_404(pk)
        if err:
            return err
        serializer = OnboardingSessionSerializer(session)
        return Response(serializer.data)


# ---------------------------------------------------------------------------
# Answer submission
# ---------------------------------------------------------------------------

class SubmitAnswerView(APIView):
    """
    POST /api/onboarding/sessions/{id}/answers/
    Submit one answer, advance the question cursor, and return the next question.
    Idempotent: re-submitting the same question_id overwrites the previous answer.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        session, err = _get_session_or_404(pk)
        if err:
            return err

        req_serializer = SubmitAnswerRequestSerializer(data=request.data)
        if not req_serializer.is_valid():
            return Response(req_serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        validated = req_serializer.validated_data
        question_id = validated['question_id']
        answer_value = validated['answer_value']
        skipped = validated.get('skipped', False)

        try:
            answer, _created = OnboardingAnswer.objects.update_or_create(
                session=session,
                question_id=question_id,
                defaults={
                    'answer_value': answer_value,
                    'skipped': skipped,
                },
            )

            # Advance the session cursor
            next_question = services.get_next_question(question_id, answer_value)
            session.current_question_id = next_question['id'] if next_question else ''

            # Update completion percentage
            total_questions = len(services.QUESTIONS)
            answered_count = session.answers.count()
            session.completion_pct = round((answered_count / total_questions) * 100, 2)

            if next_question is None:
                # All questions done — mark in-progress but let merchant explicitly complete
                session.status = 'IN_PROGRESS'

            session.save(update_fields=['current_question_id', 'completion_pct', 'status'])

            return Response(
                {
                    'answer_id': str(answer.id),
                    'next_question': next_question,
                    'completion_pct': str(session.completion_pct),
                    'flow_complete': next_question is None,
                }
            )
        except Exception as exc:
            return Response({'error': str(exc)}, status=status.HTTP_400_BAD_REQUEST)


# ---------------------------------------------------------------------------
# Classification
# ---------------------------------------------------------------------------

class ClassifyView(APIView):
    """
    POST /api/onboarding/sessions/{id}/classify/
    Run the business archetype classification algorithm over the session's
    collected answers and persist a BusinessProfile record.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        session, err = _get_session_or_404(pk)
        if err:
            return err

        try:
            profile = services.classify_business(session)
            return Response({'profile': profile})
        except Exception as exc:
            return Response({'error': str(exc)}, status=status.HTTP_400_BAD_REQUEST)


# ---------------------------------------------------------------------------
# Plan generation
# ---------------------------------------------------------------------------

class GeneratePlanView(APIView):
    """
    POST /api/onboarding/sessions/{id}/generate-plan/
    Generate a ConfigurationPlan and ConfigurationStep records based on the
    session's BusinessProfile. Requires classify/ to have been called first.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        session, err = _get_session_or_404(pk)
        if err:
            return err

        try:
            plan_summary = services.generate_config_plan(session)
            # Also return full plan with steps for the frontend wizard
            plan = session.config_plan
            plan_serializer = ConfigurationPlanSerializer(plan)
            return Response(
                {
                    'summary': plan_summary,
                    'plan': plan_serializer.data,
                }
            )
        except Exception as exc:
            return Response({'error': str(exc)}, status=status.HTTP_400_BAD_REQUEST)


# ---------------------------------------------------------------------------
# Step execution
# ---------------------------------------------------------------------------

class ExecuteStepView(APIView):
    """
    POST /api/onboarding/sessions/{id}/execute-step/
    Execute a single named ConfigurationStep. Body: { step_id, credential_inputs }.
    Returns the updated step with result_data.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        session, err = _get_session_or_404(pk)
        if err:
            return err

        req_serializer = ExecuteStepSerializer(data=request.data)
        if not req_serializer.is_valid():
            return Response(req_serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        validated = req_serializer.validated_data
        step_id = validated['step_id']
        credential_inputs = validated.get('credential_inputs', {})

        try:
            plan = session.config_plan
        except Exception:
            return Response(
                {'error': 'No configuration plan found. Call generate-plan first.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            step = plan.steps.get(step_id=step_id)
        except ConfigurationStep.DoesNotExist:
            return Response(
                {'error': f'Step "{step_id}" not found in this plan.'},
                status=status.HTTP_404_NOT_FOUND,
            )

        try:
            result = services.execute_step(step, credential_inputs)
            step.refresh_from_db()
            step_serializer = ConfigurationStepSerializer(step)
            return Response(
                {
                    'step': step_serializer.data,
                    'result': result,
                }
            )
        except Exception as exc:
            return Response({'error': str(exc)}, status=status.HTTP_400_BAD_REQUEST)


# ---------------------------------------------------------------------------
# Session completion
# ---------------------------------------------------------------------------

class CompleteSessionView(APIView):
    """
    POST /api/onboarding/sessions/{id}/complete/
    Mark the session as COMPLETED and set onboarding_complete on the tenant settings.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        session, err = _get_session_or_404(pk)
        if err:
            return err

        try:
            session.status = 'COMPLETED'
            session.completed_at = timezone.now()
            session.completion_pct = 100
            session.save(update_fields=['status', 'completed_at', 'completion_pct'])

            # Best-effort: set onboarding_complete in TenantSettings
            try:
                from apps.nexus_core.models import TenantSettings
                tenant = getattr(request, 'tenant', None)
                if tenant:
                    TenantSettings.set(tenant, 'onboarding_complete', 'true', data_type='BOOLEAN')
            except Exception:
                pass  # Non-fatal; session status is the source of truth

            serializer = OnboardingSessionSerializer(session)
            return Response({'session': serializer.data})
        except Exception as exc:
            return Response({'error': str(exc)}, status=status.HTTP_400_BAD_REQUEST)


# ---------------------------------------------------------------------------
# Question lookup
# ---------------------------------------------------------------------------

class QuestionView(APIView):
    """
    GET /api/onboarding/sessions/{id}/questions/{question_id}/
    Return the question definition for question_id from the QUESTIONS constant.
    Session pk is validated to ensure the session exists.
    """
    permission_classes = [IsAuthenticated]

    def get(self, request, pk, question_id):
        session, err = _get_session_or_404(pk)
        if err:
            return err

        question = services.get_question_by_id(question_id)
        if question is None:
            return Response(
                {'error': f'Question "{question_id}" not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )
        return Response({'question': question})
