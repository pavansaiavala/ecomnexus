from django.urls import path

from . import views

app_name = 'nexus_onboarding'

urlpatterns = [
    path('sessions/', views.OnboardingSessionCreateView.as_view(), name='session-create'),
    path('sessions/<uuid:pk>/', views.OnboardingSessionDetailView.as_view(), name='session-detail'),
    path('sessions/<uuid:pk>/answers/', views.SubmitAnswerView.as_view(), name='submit-answer'),
    path('sessions/<uuid:pk>/classify/', views.ClassifyView.as_view(), name='classify'),
    path('sessions/<uuid:pk>/generate-plan/', views.GeneratePlanView.as_view(), name='generate-plan'),
    path('sessions/<uuid:pk>/execute-step/', views.ExecuteStepView.as_view(), name='execute-step'),
    path('sessions/<uuid:pk>/complete/', views.CompleteSessionView.as_view(), name='complete'),
    path('sessions/<uuid:pk>/questions/<str:question_id>/', views.QuestionView.as_view(), name='question'),
    path('ai-chat/', views.AiChatView.as_view(), name='ai-chat'),
    path('channel-verify/', views.ChannelVerifyView.as_view(), name='channel-verify'),
]
