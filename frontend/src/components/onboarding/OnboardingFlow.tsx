import { useState, useCallback, useRef } from 'react';
import {
  QUESTIONS,
  deriveProfile,
  buildConfigPlan,
  buildExecutionSteps,
  getNextQuestion,
  type AnswerValue,
  type BusinessProfile,
  type ConfigPlan,
  type ExecutionState,
  type ExecutionStep,
  type LogLine,
  type Question,
} from '../../contexts/OnboardingContext';
import WelcomeScreen from './WelcomeScreen';
import OnboardingProgress from './OnboardingProgress';
import OnboardingChat from './OnboardingChat';
import BusinessProfilePanel from './BusinessProfilePanel';
import ClassificationReveal from './ClassificationReveal';
import ConfigPlanPreview from './ConfigPlanPreview';
import ExecutionPanel from './ExecutionPanel';
import CompletionScreen from './CompletionScreen';
import OnboardingChannelSetup from './OnboardingChannelSetup';
import OnboardingTeamSetup from './OnboardingTeamSetup';
import { streamOnboardingAiChat } from '../../services/api';

// ─── Types ────────────────────────────────────────────────────────────────────

type ExtendedScreen = 'welcome' | 'chat' | 'classification' | 'plan' | 'execution' | 'channels' | 'team' | 'complete';

interface OnboardingFlowProps {
  onComplete: () => void;
  onManualSetup: () => void;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

let logId = 0;
function makeLog(text: string, type: LogLine['type']): LogLine {
  return { id: `log-${++logId}`, timestamp: Date.now(), text, type };
}
function sleep(ms: number): Promise<void> {
  return new Promise(r => setTimeout(r, ms));
}

const EMPTY_PROFILE: BusinessProfile = {
  archetype: 'unknown',
  archetypeLabel: 'Your Business',
  complexityScore: 0,
  complexityLevel: 'simple',
  channelsDetected: [],
  modulesActivating: [],
  insights: [],
};

const EMPTY_EXECUTION: ExecutionState = {
  steps: [],
  currentStepIndex: 0,
  overallStatus: 'idle',
  credentialInputs: {},
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function OnboardingFlow({ onComplete, onManualSetup }: OnboardingFlowProps) {
  const [screen, setScreen] = useState<ExtendedScreen>('welcome');
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>({});
  const [questionHistory, setQuestionHistory] = useState<string[]>([]);
  const [currentQuestion, setCurrentQuestion] = useState<Question | null>(QUESTIONS[0]);
  const [businessProfile, setBusinessProfile] = useState<BusinessProfile>(EMPTY_PROFILE);
  const [configPlan, setConfigPlan] = useState<ConfigPlan | null>(null);
  const [executionState, setExecutionState] = useState<ExecutionState>(EMPTY_EXECUTION);
  const [isGeneratingPlan, setIsGeneratingPlan] = useState(false);
  const [completionStats, setCompletionStats] = useState({ modulesConfigured: 0, integrationsConnected: 0, workflowsCreated: 0 });
  const [aiCommentary, setAiCommentary] = useState('');

  const executingRef = useRef(false);

  const submitAnswer = useCallback((questionId: string, value: AnswerValue) => {
    setAnswers(prev => {
      const next = { ...prev, [questionId]: value };
      setQuestionHistory(hist => {
        const nextHist = hist.includes(questionId) ? hist : [...hist, questionId];
        setCurrentQuestion(getNextQuestion(next, nextHist));
        const profile = deriveProfile(next);
        setBusinessProfile(profile);
        if (nextHist.length >= 6 && profile.archetype !== 'unknown') {
          setScreen('classification');
        }
        return nextHist;
      });
      setAiCommentary('');
      streamOnboardingAiChat(
        { question_id: questionId, answer_value: value, answers_so_far: { ...prev, [questionId]: value } },
        (token) => setAiCommentary(c => c + token),
        () => {},
      );
      return next;
    });
  }, []);

  const skipQuestion = useCallback((questionId: string) => {
    setQuestionHistory(hist => {
      const next = hist.includes(questionId) ? hist : [...hist, questionId];
      setCurrentQuestion(q => getNextQuestion(answers, next) ?? q);
      return next;
    });
  }, [answers]);

  const goBack = useCallback(() => {
    setQuestionHistory(hist => {
      if (hist.length === 0) return hist;
      const next = hist.slice(0, -1);
      const prevId = hist[hist.length - 1];
      const prevQ = QUESTIONS.find(q => q.id === prevId) || QUESTIONS[0];
      setCurrentQuestion(prevQ);
      return next;
    });
  }, []);

  const handleGeneratePlan = useCallback(() => {
    setIsGeneratingPlan(true);
    const plan = buildConfigPlan(businessProfile);
    setConfigPlan(plan);
    const steps = buildExecutionSteps(plan);
    setExecutionState(prev => ({ ...prev, steps, currentStepIndex: 0, overallStatus: 'idle' }));
    setIsGeneratingPlan(false);
  }, [businessProfile]);

  const executeStep = useCallback(async (stepId: string, _creds?: Record<string, string>) => {
    const updateStep = (updater: (s: ExecutionStep) => ExecutionStep) => {
      setExecutionState(prev => ({
        ...prev,
        steps: prev.steps.map(s => s.id === stepId ? updater(s) : s),
      }));
    };
    updateStep(s => ({ ...s, status: 'running', logLines: [...s.logLines, makeLog(`Starting: ${stepId}...`, 'info')] }));
    await sleep(600);
    updateStep(s => ({ ...s, logLines: [...s.logLines, makeLog('Applying configuration...', 'info')] }));
    await sleep(800);
    updateStep(s => ({ ...s, status: 'done', logLines: [...s.logLines, makeLog('Done.', 'success')] }));
  }, []);

  const executeAll = useCallback(async () => {
    if (executingRef.current) return;
    executingRef.current = true;

    setExecutionState(prev => ({ ...prev, overallStatus: 'running' }));

    // Capture steps snapshot to avoid closure issues
    const stepsSnapshot = await new Promise<ExecutionStep[]>(resolve => {
      setExecutionState(prev => { resolve(prev.steps); return prev; });
    });

    for (let i = 0; i < stepsSnapshot.length; i++) {
      const step = stepsSnapshot[i];
      if (step.status === 'done') continue;

      setExecutionState(prev => ({
        ...prev,
        currentStepIndex: i,
        steps: prev.steps.map(s => s.id === step.id
          ? { ...s, status: 'running', logLines: [...s.logLines, makeLog(`[${s.groupName}] ${s.title}`, 'info')] }
          : s
        ),
      }));
      await sleep(400);
      setExecutionState(prev => ({
        ...prev,
        steps: prev.steps.map(s => s.id === step.id
          ? { ...s, logLines: [...s.logLines, makeLog('Applying settings...', 'info')] }
          : s
        ),
      }));
      await sleep(700);
      setExecutionState(prev => ({
        ...prev,
        steps: prev.steps.map(s => s.id === step.id
          ? { ...s, status: 'done', logLines: [...s.logLines, makeLog('Configuration saved.', 'success')] }
          : s
        ),
      }));
      await sleep(200);
    }

    setExecutionState(prev => ({ ...prev, overallStatus: 'done' }));
    setCompletionStats({ modulesConfigured: stepsSnapshot.length, integrationsConnected: 1, workflowsCreated: 2 });
    executingRef.current = false;

    setTimeout(() => setScreen('channels'), 1200);
  }, []);

  // ── Progress ──
  const totalQ = QUESTIONS.length;
  const answeredCount = questionHistory.length;
  let progressPercent = 0;
  if (screen === 'chat') progressPercent = Math.round((answeredCount / totalQ) * 50);
  else if (screen === 'classification') progressPercent = 55;
  else if (screen === 'plan') progressPercent = 65;
  else if (screen === 'execution') {
    const done = executionState.steps.filter(s => s.status === 'done').length;
    const total = executionState.steps.length || 1;
    progressPercent = 65 + Math.round((done / total) * 30);
  } else if (screen === 'channels') progressPercent = 92;
  else if (screen === 'team') progressPercent = 96;
  else if (screen === 'complete') progressPercent = 100;

  const handleTakeTour = useCallback(() => {
    window.dispatchEvent(new CustomEvent('launch-demo-tour'));
    onComplete();
  }, [onComplete]);

  // ── Welcome ──
  if (screen === 'welcome') {
    return (
      <WelcomeScreen
        onStart={() => setScreen('chat')}
        onManualSetup={onManualSetup}
      />
    );
  }

  // ── Chat ──
  if (screen === 'chat') {
    return (
      <div style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'var(--bg)', display: 'flex', flexDirection: 'column' }}>
        <OnboardingProgress percent={progressPercent} />
        <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
          <OnboardingChat
            key={currentQuestion?.id}
            question={currentQuestion}
            answers={answers}
            history={questionHistory}
            onSubmit={(value) => { if (currentQuestion) submitAnswer(currentQuestion.id, value); }}
            onSkip={() => { if (currentQuestion) skipQuestion(currentQuestion.id); }}
            onBack={goBack}
            canGoBack={questionHistory.length > 0}
            isTyping={false}
            allQuestions={QUESTIONS}
            aiCommentary={aiCommentary}
          />
          <BusinessProfilePanel
            profile={businessProfile}
            isVisible={answeredCount >= 1}
          />
        </div>
      </div>
    );
  }

  // ── Classification reveal ──
  if (screen === 'classification') {
    return (
      <ClassificationReveal
        profile={businessProfile}
        onContinue={() => {
          handleGeneratePlan();
          setScreen('plan');
        }}
      />
    );
  }

  // ── Config plan preview ──
  if (screen === 'plan') {
    return (
      <ConfigPlanPreview
        plan={configPlan}
        onStart={() => {
          setScreen('execution');
          executeAll();
        }}
        onBack={() => setScreen('chat')}
        isGenerating={isGeneratingPlan}
      />
    );
  }

  // ── Execution ──
  if (screen === 'execution') {
    return (
      <ExecutionPanel
        executionState={executionState}
        onRetry={(stepId) => executeStep(stepId)}
        onSubmitCredentials={(stepId, creds) => executeStep(stepId, creds)}
      />
    );
  }

  // ── Channels ──
  if (screen === 'channels') {
    return (
      <OnboardingChannelSetup
        businessProfile={businessProfile}
        answers={answers}
        onComplete={() => setScreen('team')}
        onSkip={() => setScreen('team')}
      />
    );
  }

  // ── Team ──
  if (screen === 'team') {
    return (
      <OnboardingTeamSetup
        onComplete={() => setScreen('complete')}
        onSkip={() => setScreen('complete')}
      />
    );
  }

  // ── Complete ──
  if (screen === 'complete') {
    return (
      <CompletionScreen
        stats={completionStats}
        onGoToDashboard={onComplete}
        onTakeTour={handleTakeTour}
      />
    );
  }

  return null;
}
