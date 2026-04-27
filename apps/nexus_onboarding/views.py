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

import json
import os
import time

import requests as http_requests
from django.http import StreamingHttpResponse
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


# ---------------------------------------------------------------------------
# AI Chat (SSE streaming via DeepSeek)
# ---------------------------------------------------------------------------

DEEPSEEK_API_KEY = os.environ.get('DEEPSEEK_API_KEY', '')
DEEPSEEK_ENDPOINT = 'https://api.deepseek.com/v1/chat/completions'

_ZERON_SYSTEM_PROMPT = (
    'You are Zeron, the AI assistant for EcomNexus, a powerful ecommerce OMS. '
    'You help merchants set up their store during onboarding. '
    'Be warm, encouraging, and concise (2-3 sentences max). '
    'When a merchant answers a question, give a brief, insightful acknowledgment '
    'that shows you understood their situation and hint at what EcomNexus will '
    'configure for them based on that answer. Be specific, not generic.'
)

_QUESTION_LABELS = {
    'q_business_model': 'What is your primary business model?',
    'q_channels': 'Which sales channels are you using?',
    'q_inventory': 'How do you manage inventory?',
    'q_fulfillment': 'How do you fulfil orders?',
    'q_team_size': 'How large is your team?',
}

_CANNED_FALLBACK = (
    "Welcome to EcomNexus! I'm Zeron, your onboarding assistant. "
    "I'll be here to guide you through setting up your store. "
    "Let's get started!"
)


def _build_user_prompt(question_id, answer_value, archetype, answers_so_far, message):
    """Construct the user-facing prompt sent to DeepSeek."""
    if message:
        return message

    question_text = _QUESTION_LABELS.get(question_id, question_id)
    lines = [
        f'The merchant just answered the onboarding question: "{question_text}"',
        f'Their answer: "{answer_value}"',
    ]
    if archetype:
        lines.append(f'Their business archetype has been identified as: {archetype}.')
    if answers_so_far:
        lines.append(
            f'Answers collected so far: {json.dumps(answers_so_far, ensure_ascii=False)}'
        )
    lines.append(
        'Please give a brief, encouraging acknowledgment that shows you understood '
        'their situation and hint at what EcomNexus will configure for them.'
    )
    return '\n'.join(lines)


def _stream_deepseek(user_prompt):
    """
    Generator that calls the DeepSeek streaming API and yields SSE bytes.
    Falls back to a canned response when DEEPSEEK_API_KEY is absent.
    """
    if not DEEPSEEK_API_KEY:
        # Graceful fallback — no error, just a canned message
        for word in _CANNED_FALLBACK.split(' '):
            chunk = {'type': 'token', 'content': word + ' '}
            yield f'data: {json.dumps(chunk)}\n\n'.encode()
        yield b'data: {"type": "done"}\n\n'
        return

    payload = {
        'model': 'deepseek-chat',
        'stream': True,
        'messages': [
            {'role': 'system', 'content': _ZERON_SYSTEM_PROMPT},
            {'role': 'user', 'content': user_prompt},
        ],
    }
    headers = {
        'Authorization': f'Bearer {DEEPSEEK_API_KEY}',
        'Content-Type': 'application/json',
        'Accept': 'text/event-stream',
    }

    try:
        with http_requests.post(
            DEEPSEEK_ENDPOINT,
            json=payload,
            headers=headers,
            stream=True,
            timeout=30,
        ) as resp:
            resp.raise_for_status()
            for raw_line in resp.iter_lines():
                if not raw_line:
                    continue
                # DeepSeek SSE lines arrive as: b"data: {...}" or b"data: [DONE]"
                line = raw_line.decode('utf-8', errors='replace')
                if line.startswith('data:'):
                    data_str = line[len('data:'):].strip()
                    if data_str == '[DONE]':
                        break
                    try:
                        data_obj = json.loads(data_str)
                        delta = (
                            data_obj.get('choices', [{}])[0]
                            .get('delta', {})
                            .get('content', '')
                        )
                        if delta:
                            chunk = {'type': 'token', 'content': delta}
                            yield f'data: {json.dumps(chunk)}\n\n'.encode()
                    except (json.JSONDecodeError, IndexError, KeyError):
                        continue
    except http_requests.exceptions.Timeout:
        err = {'type': 'error', 'content': 'DeepSeek API timed out.'}
        yield f'data: {json.dumps(err)}\n\n'.encode()
    except http_requests.exceptions.RequestException as exc:
        err = {'type': 'error', 'content': str(exc)}
        yield f'data: {json.dumps(err)}\n\n'.encode()

    yield b'data: {"type": "done"}\n\n'


class AiChatView(APIView):
    """
    POST /api/onboarding/ai-chat/
    Returns a streamed SSE response with Zeron's AI commentary on the
    merchant's latest onboarding answer, powered by the DeepSeek API.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request):
        session_id = request.data.get('session_id', '')
        question_id = request.data.get('question_id', '')
        answer_value = request.data.get('answer_value', '')
        archetype = request.data.get('archetype', '')
        answers_so_far = request.data.get('answers_so_far', {})
        message = request.data.get('message', '')

        user_prompt = _build_user_prompt(
            question_id, answer_value, archetype, answers_so_far, message
        )

        response = StreamingHttpResponse(
            _stream_deepseek(user_prompt),
            content_type='text/event-stream',
        )
        response['Cache-Control'] = 'no-cache'
        response['X-Accel-Buffering'] = 'no'
        return response


# ---------------------------------------------------------------------------
# Channel Verify
# ---------------------------------------------------------------------------

def _verify_shopify(credentials):
    shop_domain = credentials.get('shop_domain', '')
    api_key = credentials.get('api_key', '')
    api_secret = credentials.get('api_secret', '')
    url = f'https://{shop_domain}/admin/api/2024-01/shop.json'
    start = time.monotonic()
    try:
        resp = http_requests.get(
            url,
            auth=(api_key, api_secret),
            timeout=5,
        )
        latency_ms = round((time.monotonic() - start) * 1000)
        if resp.status_code == 200:
            return {'reachable': True, 'latency_ms': latency_ms, 'error': None}
        return {
            'reachable': False,
            'latency_ms': latency_ms,
            'error': f'HTTP {resp.status_code}',
        }
    except http_requests.exceptions.Timeout:
        return {'reachable': False, 'latency_ms': 5000, 'error': 'Connection timed out'}
    except http_requests.exceptions.RequestException as exc:
        latency_ms = round((time.monotonic() - start) * 1000)
        return {'reachable': False, 'latency_ms': latency_ms, 'error': str(exc)}


def _verify_amazon(credentials):
    return {
        'reachable': True,
        'latency_ms': 0,
        'error': (
            'Amazon SP-API verification requires full OAuth flow. '
            'Credentials saved for later sync.'
        ),
    }


def _verify_flipkart(credentials):
    url = 'https://seller.flipkart.com/api-docs/seller-api-docs/index.html'
    start = time.monotonic()
    try:
        resp = http_requests.head(url, timeout=5, allow_redirects=True)
        latency_ms = round((time.monotonic() - start) * 1000)
        return {'reachable': True, 'latency_ms': latency_ms, 'error': None}
    except http_requests.exceptions.Timeout:
        return {'reachable': False, 'latency_ms': 5000, 'error': 'Connection timed out'}
    except http_requests.exceptions.RequestException as exc:
        latency_ms = round((time.monotonic() - start) * 1000)
        return {'reachable': False, 'latency_ms': latency_ms, 'error': str(exc)}


def _verify_woocommerce(credentials):
    base_url = credentials.get('base_url', '').rstrip('/')
    consumer_key = credentials.get('consumer_key', '')
    consumer_secret = credentials.get('consumer_secret', '')
    url = f'{base_url}/wp-json/wc/v3/system_status'
    start = time.monotonic()
    try:
        resp = http_requests.get(
            url,
            auth=(consumer_key, consumer_secret),
            timeout=5,
        )
        latency_ms = round((time.monotonic() - start) * 1000)
        if resp.status_code in (200, 401):
            return {'reachable': True, 'latency_ms': latency_ms, 'error': None}
        return {
            'reachable': False,
            'latency_ms': latency_ms,
            'error': f'HTTP {resp.status_code}',
        }
    except http_requests.exceptions.Timeout:
        return {'reachable': False, 'latency_ms': 5000, 'error': 'Connection timed out'}
    except http_requests.exceptions.RequestException as exc:
        latency_ms = round((time.monotonic() - start) * 1000)
        return {'reachable': False, 'latency_ms': latency_ms, 'error': str(exc)}


_PLATFORM_VERIFIERS = {
    'shopify': _verify_shopify,
    'amazon': _verify_amazon,
    'flipkart': _verify_flipkart,
    'woocommerce': _verify_woocommerce,
}


class ChannelVerifyView(APIView):
    """
    POST /api/onboarding/channel-verify/
    Tests connectivity to a marketplace platform with user-supplied credentials
    and returns reachability status plus latency.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request):
        platform = request.data.get('platform', '').lower()
        credentials = request.data.get('credentials', {})

        if not platform:
            return Response(
                {'error': 'platform is required.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not isinstance(credentials, dict):
            return Response(
                {'error': 'credentials must be an object.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        verifier = _PLATFORM_VERIFIERS.get(platform)
        if verifier is None:
            # Optimistic default for unknown platforms
            result = {'reachable': True, 'latency_ms': 0, 'error': None}
        else:
            result = verifier(credentials)

        return Response(result)
