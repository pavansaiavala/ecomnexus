import {
  createContext,
  useContext,
  useReducer,
  useCallback,
  type ReactNode,
} from 'react';

// ─── Inline Types ────────────────────────────────────────────────────────────

export type AnswerValue = string | string[] | number | null;
export type OnboardingScreen =
  | 'welcome'
  | 'chat'
  | 'classification'
  | 'plan'
  | 'execution'
  | 'complete';
export type BusinessArchetype =
  | 'd2c_brand'
  | 'marketplace_seller'
  | 'wholesale_distributor'
  | 'omnichannel_retail'
  | 'dropshipper'
  | 'subscription_box'
  | 'unknown';
export type ComplexityLevel = 'simple' | 'moderate' | 'complex' | 'enterprise';
export type StepStatus = 'pending' | 'running' | 'done' | 'error' | 'waiting_input';

export interface QuestionOption {
  id: string;
  label: string;
  description?: string;
  icon?: string;
  color?: string;
}

export interface Question {
  id: string;
  text: string;
  subtext?: string;
  whyWeAsk: string;
  type: 'single_choice' | 'multi_choice' | 'number' | 'text' | 'url';
  options?: QuestionOption[];
  unit?: string;
  placeholder?: string;
  optional?: boolean;
}

export interface ChannelDetected {
  id: string;
  name: string;
  icon: string;
  color: string;
}

export interface ModuleActivation {
  id: string;
  name: string;
  icon: string;
  reason: string;
  status: 'pending' | 'activating' | 'active';
}

export interface BusinessProfile {
  archetype: BusinessArchetype;
  archetypeLabel: string;
  complexityScore: number;
  complexityLevel: ComplexityLevel;
  channelsDetected: ChannelDetected[];
  modulesActivating: ModuleActivation[];
  insights: Array<{ icon: string; text: string }>;
}

export interface ConfigItem {
  id: string;
  title: string;
  description: string;
  icon: string;
  estimatedSeconds: number;
  status: 'auto' | 'input_needed' | 'optional';
  credentialFields?: Array<{
    key: string;
    label: string;
    type: 'text' | 'password' | 'url';
    placeholder?: string;
    required?: boolean;
  }>;
}

export interface ConfigGroup {
  id: string;
  name: string;
  icon: string;
  items: ConfigItem[];
}

export interface ConfigPlan {
  groups: ConfigGroup[];
  totalSteps: number;
  autoSteps: number;
  inputSteps: number;
  estimatedMinutes: number;
}

export interface LogLine {
  id: string;
  timestamp: number;
  text: string;
  type: 'info' | 'success' | 'error' | 'warn';
}

export interface ExecutionStep {
  id: string;
  title: string;
  groupName: string;
  status: StepStatus;
  logLines: LogLine[];
  error?: string;
  credentialFields?: Array<{
    key: string;
    label: string;
    type: 'text' | 'password' | 'url';
    placeholder?: string;
    required?: boolean;
  }>;
}

export interface ExecutionState {
  steps: ExecutionStep[];
  currentStepIndex: number;
  overallStatus: 'idle' | 'running' | 'paused' | 'done' | 'error';
  credentialInputs: Record<string, Record<string, string>>;
}

export interface OnboardingSession {
  sessionId: string | null;
  screen: OnboardingScreen;
  currentQuestion: Question | null;
  questionHistory: string[];
  answers: Record<string, AnswerValue>;
  businessProfile: BusinessProfile;
  configPlan: ConfigPlan | null;
  executionState: ExecutionState;
  isClassifying: boolean;
  isGeneratingPlan: boolean;
  completionStats: {
    modulesConfigured: number;
    integrationsConnected: number;
    workflowsCreated: number;
  };
}

// ─── Question Bank ────────────────────────────────────────────────────────────

export const QUESTIONS: Question[] = [
  {
    id: 'q_business_model',
    text: 'What best describes your business model?',
    subtext: 'This helps us configure the right sales channels and workflows.',
    whyWeAsk: 'Your business model determines which modules and integrations we activate by default.',
    type: 'single_choice',
    options: [
      { id: 'd2c', label: 'Direct to Consumer', description: 'You sell directly to end customers', icon: 'Globe', color: '--blue' },
      { id: 'marketplace', label: 'Marketplace Seller', description: 'Amazon, Flipkart, Meesho etc.', icon: 'Store', color: '--teal' },
      { id: 'wholesale', label: 'Wholesale / B2B', description: 'You sell to other businesses', icon: 'Building2', color: '--purple' },
      { id: 'omni', label: 'Omnichannel', description: 'Multiple channels simultaneously', icon: 'RefreshCw', color: '--green' },
      { id: 'dropship', label: 'Dropshipping', description: 'Supplier ships directly to customer', icon: 'Truck', color: '--pink' },
    ],
  },
  {
    id: 'q_channels_count',
    text: 'How many sales channels do you currently operate?',
    subtext: 'Include your website, marketplaces, social commerce, etc.',
    whyWeAsk: 'More channels means we need to activate multi-channel sync and order routing.',
    type: 'number',
    unit: 'channels',
    placeholder: '1',
  },
  {
    id: 'q_sku_count',
    text: 'How many SKUs (products) are in your catalog?',
    whyWeAsk: 'SKU volume determines the complexity of your inventory configuration.',
    type: 'single_choice',
    options: [
      { id: 'tiny', label: '1 – 50', description: 'Getting started', icon: 'Package', color: '--green' },
      { id: 'small', label: '51 – 500', description: 'Growing catalog', icon: 'Layers', color: '--blue' },
      { id: 'medium', label: '501 – 5,000', description: 'Mid-market', icon: 'Grid', color: '--teal' },
      { id: 'large', label: '5,000+', description: 'Enterprise catalog', icon: 'Database', color: '--purple' },
    ],
  },
  {
    id: 'q_warehouses',
    text: 'How is your inventory stored?',
    whyWeAsk: 'Multiple locations require advanced warehouse routing and fulfillment rules.',
    type: 'single_choice',
    options: [
      { id: 'single', label: 'Single location', description: 'One warehouse or home/office', icon: 'Home', color: '--green' },
      { id: 'multi', label: '2–5 locations', description: 'Multiple warehouses', icon: 'MapPin', color: '--blue' },
      { id: 'many', label: '6+ locations', description: 'Large fulfillment network', icon: 'Network', color: '--purple' },
      { id: '3pl', label: '3PL / Fulfillment partner', description: 'Outsourced fulfillment', icon: 'Truck', color: '--teal' },
    ],
  },
  {
    id: 'q_daily_orders',
    text: 'How many orders do you process per day on average?',
    whyWeAsk: 'Order volume affects automation thresholds and batch processing settings.',
    type: 'single_choice',
    options: [
      { id: 'low', label: '< 50/day', description: 'Early stage', icon: 'TrendingUp', color: '--green' },
      { id: 'mid', label: '50–500/day', description: 'Growing fast', icon: 'BarChart2', color: '--blue' },
      { id: 'high', label: '500–5000/day', description: 'Scale operations', icon: 'Zap', color: '--teal' },
      { id: 'enterprise', label: '5000+/day', description: 'Enterprise volume', icon: 'Server', color: '--purple' },
    ],
  },
  {
    id: 'q_current_tools',
    text: 'Are you migrating from an existing system?',
    whyWeAsk: 'Knowing your current stack helps us configure the right data import path.',
    type: 'single_choice',
    optional: true,
    options: [
      { id: 'none', label: 'Starting fresh', description: 'No existing system', icon: 'Sparkles', color: '--purple' },
      { id: 'excel', label: 'Excel / Sheets', description: 'Spreadsheet-based', icon: 'Table', color: '--green' },
      { id: 'unicommerce', label: 'Unicommerce', description: 'Migrating from UC', icon: 'RefreshCw', color: '--blue' },
      { id: 'other_oms', label: 'Other OMS', description: 'Different platform', icon: 'ArrowRightLeft', color: '--teal' },
    ],
  },
  {
    id: 'q_website_url',
    text: 'What is your website URL?',
    subtext: 'Optional — we\'ll pre-configure your brand settings.',
    whyWeAsk: 'We use this to auto-detect your platform (Shopify, WooCommerce, etc.) and brand colors.',
    type: 'url',
    placeholder: 'https://yourstore.com',
    optional: true,
  },
];

// ─── Local Classification ────────────────────────────────────────────────────

export function deriveProfile(answers: Record<string, AnswerValue>): BusinessProfile {
  const model = answers['q_business_model'] as string;
  let archetype: BusinessArchetype = 'unknown';
  let archetypeLabel = 'Your Business';

  if (model === 'd2c') { archetype = 'd2c_brand'; archetypeLabel = 'D2C Brand'; }
  else if (model === 'marketplace') { archetype = 'marketplace_seller'; archetypeLabel = 'Marketplace Seller'; }
  else if (model === 'wholesale') { archetype = 'wholesale_distributor'; archetypeLabel = 'Wholesale Distributor'; }
  else if (model === 'omni') { archetype = 'omnichannel_retail'; archetypeLabel = 'Omnichannel Retailer'; }
  else if (model === 'dropship') { archetype = 'dropshipper'; archetypeLabel = 'Dropshipper'; }

  const channelCount = Number(answers['q_channels_count'] || 1);
  const skuBand = answers['q_sku_count'] as string;
  const warehouseAns = answers['q_warehouses'] as string;

  let score = Math.min(channelCount * 15, 45);
  if (skuBand === 'small') score += 15;
  else if (skuBand === 'medium') score += 25;
  else if (skuBand === 'large') score += 35;
  if (warehouseAns === 'multi') score += 10;
  else if (warehouseAns === 'many') score += 20;
  score = Math.min(score, 100);

  let complexityLevel: ComplexityLevel = 'simple';
  if (score >= 70) complexityLevel = 'enterprise';
  else if (score >= 45) complexityLevel = 'complex';
  else if (score >= 20) complexityLevel = 'moderate';

  const channelsDetected: ChannelDetected[] = [];
  if (model === 'd2c' || model === 'omni') {
    channelsDetected.push({ id: 'website', name: 'Website', icon: 'Globe', color: '--blue' });
  }
  if (model === 'marketplace' || model === 'omni') {
    channelsDetected.push({ id: 'amazon', name: 'Amazon', icon: 'Store', color: '--teal' });
  }
  if (model === 'omni') {
    channelsDetected.push({ id: 'social', name: 'Social Commerce', icon: 'Share2', color: '--pink' });
  }

  const modulesActivating: ModuleActivation[] = [
    { id: 'inventory', name: 'Inventory', icon: 'Package', reason: 'Core module', status: 'pending' },
    { id: 'orders', name: 'Orders', icon: 'ShoppingBag', reason: 'Core module', status: 'pending' },
  ];
  if (warehouseAns === 'multi' || warehouseAns === 'many') {
    modulesActivating.push({ id: 'logistics', name: 'Logistics', icon: 'Truck', reason: 'Multiple warehouses detected', status: 'pending' });
  }
  if (channelCount > 2 || model === 'omni') {
    modulesActivating.push({ id: 'channels', name: 'Channel Sync', icon: 'RefreshCw', reason: `${channelCount} channels detected`, status: 'pending' });
  }
  if (model === 'marketplace' || model === 'omni') {
    modulesActivating.push({ id: 'marketplace', name: 'Marketplace', icon: 'Store', reason: 'Marketplace model detected', status: 'pending' });
  }

  const insights: Array<{ icon: string; text: string }> = [];
  if (archetype !== 'unknown') {
    insights.push({ icon: 'Sparkles', text: `Optimized for ${archetypeLabel} workflows` });
  }
  if (complexityLevel === 'enterprise') {
    insights.push({ icon: 'Shield', text: 'Enterprise-grade automation enabled' });
  }

  return { archetype, archetypeLabel, complexityScore: score, complexityLevel, channelsDetected, modulesActivating, insights };
}

export function buildConfigPlan(profile: BusinessProfile): ConfigPlan {
  const groups: ConfigGroup[] = [
    {
      id: 'store',
      name: 'Store Settings',
      icon: 'Store',
      items: [
        { id: 'store_name', title: 'Configure store name & timezone', description: 'Basic store identity', icon: 'Settings', estimatedSeconds: 5, status: 'auto' },
        { id: 'store_currency', title: 'Set currency & locale', description: 'INR + en-IN', icon: 'IndianRupee', estimatedSeconds: 3, status: 'auto' },
      ],
    },
    {
      id: 'finance',
      name: 'Finance & Tax',
      icon: 'Receipt',
      items: [
        { id: 'finance_tax', title: 'Configure GST settings', description: 'GSTIN + tax rates', icon: 'Receipt', estimatedSeconds: 10, status: 'auto' },
        { id: 'finance_invoice', title: 'Set up invoice prefix', description: 'Invoice numbering', icon: 'FileText', estimatedSeconds: 3, status: 'auto' },
      ],
    },
  ];

  if (profile.complexityScore >= 20) {
    groups.push({
      id: 'inventory',
      name: 'Inventory',
      icon: 'Package',
      items: [
        { id: 'inv_warehouse', title: 'Configure warehouse', description: 'Default warehouse setup', icon: 'Warehouse', estimatedSeconds: 8, status: 'auto' },
        { id: 'inv_reorder', title: 'Set reorder thresholds', description: 'Low stock alerts', icon: 'AlertTriangle', estimatedSeconds: 5, status: 'auto' },
      ],
    });
  }

  if (profile.archetype === 'marketplace_seller' || profile.archetype === 'omnichannel_retail') {
    groups.push({
      id: 'marketplace',
      name: 'Marketplace Integration',
      icon: 'Store',
      items: [
        {
          id: 'mkt_amazon',
          title: 'Connect Amazon Seller Account',
          description: 'SP-API credentials required',
          icon: 'Store',
          estimatedSeconds: 30,
          status: 'input_needed',
          credentialFields: [
            { key: 'seller_id', label: 'Seller ID', type: 'text', placeholder: 'AXXXXXXXXXX', required: true },
            { key: 'mws_auth_token', label: 'MWS Auth Token', type: 'password', placeholder: 'amzn.mws...', required: true },
          ],
        },
      ],
    });
  }

  if (profile.complexityScore >= 45) {
    groups.push({
      id: 'automation',
      name: 'Automation Rules',
      icon: 'Zap',
      items: [
        { id: 'auto_routing', title: 'Configure order routing rules', description: 'Auto-assign orders to warehouses', icon: 'GitBranch', estimatedSeconds: 8, status: 'auto' },
        { id: 'auto_alerts', title: 'Set up alert notifications', description: 'Low stock & SLA breach alerts', icon: 'Bell', estimatedSeconds: 4, status: 'auto' },
      ],
    });
  }

  const totalSteps = groups.reduce((s, g) => s + g.items.length, 0);
  const autoSteps = groups.reduce((s, g) => s + g.items.filter(i => i.status === 'auto').length, 0);
  const inputSteps = totalSteps - autoSteps;

  return {
    groups,
    totalSteps,
    autoSteps,
    inputSteps,
    estimatedMinutes: Math.ceil(totalSteps * 0.5),
  };
}

export function buildExecutionSteps(plan: ConfigPlan): ExecutionStep[] {
  return plan.groups.flatMap(group =>
    group.items.map(item => ({
      id: item.id,
      title: item.title,
      groupName: group.name,
      status: 'pending' as StepStatus,
      logLines: [],
      credentialFields: item.credentialFields,
    }))
  );
}

export function getNextQuestion(answers: Record<string, AnswerValue>, history: string[]): Question | null {
  for (const q of QUESTIONS) {
    if (!history.includes(q.id)) {
      return q;
    }
  }
  return null;
}

// ─── Initial State ────────────────────────────────────────────────────────────

const EMPTY_PROFILE: BusinessProfile = {
  archetype: 'unknown',
  archetypeLabel: 'Your Business',
  complexityScore: 0,
  complexityLevel: 'simple',
  channelsDetected: [],
  modulesActivating: [],
  insights: [],
};

const INITIAL_EXECUTION: ExecutionState = {
  steps: [],
  currentStepIndex: 0,
  overallStatus: 'idle',
  credentialInputs: {},
};

const INITIAL_SESSION: OnboardingSession = {
  sessionId: null,
  screen: 'welcome',
  currentQuestion: QUESTIONS[0],
  questionHistory: [],
  answers: {},
  businessProfile: EMPTY_PROFILE,
  configPlan: null,
  executionState: INITIAL_EXECUTION,
  isClassifying: false,
  isGeneratingPlan: false,
  completionStats: { modulesConfigured: 0, integrationsConnected: 0, workflowsCreated: 0 },
};

// ─── Reducer ─────────────────────────────────────────────────────────────────

type Action =
  | { type: 'SET_SCREEN'; screen: OnboardingScreen }
  | { type: 'SUBMIT_ANSWER'; questionId: string; value: AnswerValue }
  | { type: 'SKIP_QUESTION'; questionId: string }
  | { type: 'GO_BACK' }
  | { type: 'SET_CLASSIFYING'; value: boolean }
  | { type: 'SET_PROFILE'; profile: BusinessProfile }
  | { type: 'SET_GENERATING_PLAN'; value: boolean }
  | { type: 'SET_PLAN'; plan: ConfigPlan }
  | { type: 'INIT_EXECUTION'; steps: ExecutionStep[] }
  | { type: 'SET_STEP_STATUS'; stepId: string; status: StepStatus; logLine?: LogLine }
  | { type: 'ADD_LOG_LINE'; stepId: string; logLine: LogLine }
  | { type: 'SET_OVERALL_STATUS'; status: ExecutionState['overallStatus'] }
  | { type: 'SET_STEP_INDEX'; index: number }
  | { type: 'SET_CREDENTIAL_INPUT'; stepId: string; fieldKey: string; value: string }
  | { type: 'SET_COMPLETION_STATS'; stats: OnboardingSession['completionStats'] };

function reducer(state: OnboardingSession, action: Action): OnboardingSession {
  switch (action.type) {
    case 'SET_SCREEN':
      return { ...state, screen: action.screen };

    case 'SUBMIT_ANSWER': {
      const newAnswers = { ...state.answers, [action.questionId]: action.value };
      const newHistory = state.questionHistory.includes(action.questionId)
        ? state.questionHistory
        : [...state.questionHistory, action.questionId];
      const nextQuestion = getNextQuestion(newAnswers, newHistory);
      const newProfile = deriveProfile(newAnswers);
      return {
        ...state,
        answers: newAnswers,
        questionHistory: newHistory,
        currentQuestion: nextQuestion,
        businessProfile: newProfile,
      };
    }

    case 'SKIP_QUESTION': {
      const newHistory = state.questionHistory.includes(action.questionId)
        ? state.questionHistory
        : [...state.questionHistory, action.questionId];
      const nextQuestion = getNextQuestion(state.answers, newHistory);
      return {
        ...state,
        questionHistory: newHistory,
        currentQuestion: nextQuestion,
      };
    }

    case 'GO_BACK': {
      if (state.questionHistory.length === 0) return state;
      const newHistory = state.questionHistory.slice(0, -1);
      const prevId = state.questionHistory[state.questionHistory.length - 1];
      const prevQuestion = QUESTIONS.find(q => q.id === prevId) || null;
      return {
        ...state,
        questionHistory: newHistory,
        currentQuestion: prevQuestion,
      };
    }

    case 'SET_CLASSIFYING':
      return { ...state, isClassifying: action.value };

    case 'SET_PROFILE':
      return { ...state, businessProfile: action.profile };

    case 'SET_GENERATING_PLAN':
      return { ...state, isGeneratingPlan: action.value };

    case 'SET_PLAN':
      return { ...state, configPlan: action.plan };

    case 'INIT_EXECUTION':
      return {
        ...state,
        executionState: {
          ...state.executionState,
          steps: action.steps,
          currentStepIndex: 0,
          overallStatus: 'idle',
        },
      };

    case 'SET_STEP_STATUS': {
      const steps = state.executionState.steps.map(s =>
        s.id === action.stepId
          ? {
              ...s,
              status: action.status,
              logLines: action.logLine ? [...s.logLines, action.logLine] : s.logLines,
            }
          : s
      );
      return { ...state, executionState: { ...state.executionState, steps } };
    }

    case 'ADD_LOG_LINE': {
      const steps = state.executionState.steps.map(s =>
        s.id === action.stepId
          ? { ...s, logLines: [...s.logLines, action.logLine] }
          : s
      );
      return { ...state, executionState: { ...state.executionState, steps } };
    }

    case 'SET_OVERALL_STATUS':
      return { ...state, executionState: { ...state.executionState, overallStatus: action.status } };

    case 'SET_STEP_INDEX':
      return { ...state, executionState: { ...state.executionState, currentStepIndex: action.index } };

    case 'SET_CREDENTIAL_INPUT': {
      const credentialInputs = {
        ...state.executionState.credentialInputs,
        [action.stepId]: {
          ...(state.executionState.credentialInputs[action.stepId] || {}),
          [action.fieldKey]: action.value,
        },
      };
      return { ...state, executionState: { ...state.executionState, credentialInputs } };
    }

    case 'SET_COMPLETION_STATS':
      return { ...state, completionStats: action.stats };

    default:
      return state;
  }
}

// ─── Context ─────────────────────────────────────────────────────────────────

interface OnboardingContextValue {
  session: OnboardingSession;
  dispatch: React.Dispatch<Action>;
  submitAnswer: (questionId: string, value: AnswerValue) => void;
  skipQuestion: (questionId: string) => void;
  goBack: () => void;
  classifyBusiness: () => void;
  generatePlan: () => void;
  executeStep: (stepId: string, credentials?: Record<string, string>) => Promise<void>;
  executeAll: () => Promise<void>;
  setScreen: (screen: OnboardingScreen) => void;
}

const OnboardingContext = createContext<OnboardingContextValue | undefined>(undefined);

// ─── Provider ────────────────────────────────────────────────────────────────

let logIdCounter = 0;
function makeLog(text: string, type: LogLine['type']): LogLine {
  return { id: `log-${++logIdCounter}`, timestamp: Date.now(), text, type };
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export function OnboardingProvider({ children }: { children: ReactNode }) {
  const [session, dispatch] = useReducer(reducer, INITIAL_SESSION);

  const submitAnswer = useCallback((questionId: string, value: AnswerValue) => {
    dispatch({ type: 'SUBMIT_ANSWER', questionId, value });
  }, []);

  const skipQuestion = useCallback((questionId: string) => {
    dispatch({ type: 'SKIP_QUESTION', questionId });
  }, []);

  const goBack = useCallback(() => {
    dispatch({ type: 'GO_BACK' });
  }, []);

  const classifyBusiness = useCallback(() => {
    dispatch({ type: 'SET_CLASSIFYING', value: true });
    const profile = deriveProfile(session.answers);
    dispatch({ type: 'SET_PROFILE', profile });
    dispatch({ type: 'SET_CLASSIFYING', value: false });
  }, [session.answers]);

  const generatePlan = useCallback(() => {
    dispatch({ type: 'SET_GENERATING_PLAN', value: true });
    const plan = buildConfigPlan(session.businessProfile);
    dispatch({ type: 'SET_PLAN', plan });
    const steps = buildExecutionSteps(plan);
    dispatch({ type: 'INIT_EXECUTION', steps });
    dispatch({ type: 'SET_GENERATING_PLAN', value: false });
  }, [session.businessProfile]);

  const executeStep = useCallback(async (stepId: string, _credentials?: Record<string, string>) => {
    dispatch({ type: 'SET_STEP_STATUS', stepId, status: 'running' });
    dispatch({ type: 'ADD_LOG_LINE', stepId, logLine: makeLog(`Starting: ${stepId}...`, 'info') });
    await sleep(600);
    dispatch({ type: 'ADD_LOG_LINE', stepId, logLine: makeLog('Applying configuration...', 'info') });
    await sleep(800);
    dispatch({ type: 'ADD_LOG_LINE', stepId, logLine: makeLog('Done.', 'success') });
    dispatch({ type: 'SET_STEP_STATUS', stepId, status: 'done' });
  }, []);

  const executeAll = useCallback(async () => {
    const steps = session.executionState.steps;
    if (steps.length === 0) return;

    dispatch({ type: 'SET_OVERALL_STATUS', status: 'running' });

    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      if (step.status === 'done') continue;

      dispatch({ type: 'SET_STEP_INDEX', index: i });
      dispatch({ type: 'SET_STEP_STATUS', stepId: step.id, status: 'running' });
      dispatch({ type: 'ADD_LOG_LINE', stepId: step.id, logLine: makeLog(`[${step.groupName}] ${step.title}`, 'info') });

      await sleep(400);
      dispatch({ type: 'ADD_LOG_LINE', stepId: step.id, logLine: makeLog('Applying settings...', 'info') });
      await sleep(700);
      dispatch({ type: 'ADD_LOG_LINE', stepId: step.id, logLine: makeLog('Configuration saved.', 'success') });
      dispatch({ type: 'SET_STEP_STATUS', stepId: step.id, status: 'done' });

      await sleep(200);
    }

    dispatch({ type: 'SET_OVERALL_STATUS', status: 'done' });

    const modulesConfigured = steps.filter(s => s.status === 'done').length;
    dispatch({
      type: 'SET_COMPLETION_STATS',
      stats: { modulesConfigured, integrationsConnected: 1, workflowsCreated: 2 },
    });
  }, [session.executionState.steps]);

  const setScreen = useCallback((screen: OnboardingScreen) => {
    dispatch({ type: 'SET_SCREEN', screen });
  }, []);

  const value: OnboardingContextValue = {
    session,
    dispatch,
    submitAnswer,
    skipQuestion,
    goBack,
    classifyBusiness,
    generatePlan,
    executeStep,
    executeAll,
    setScreen,
  };

  return (
    <OnboardingContext.Provider value={value}>
      {children}
    </OnboardingContext.Provider>
  );
}

export function useOnboarding(): OnboardingContextValue {
  const ctx = useContext(OnboardingContext);
  if (!ctx) throw new Error('useOnboarding must be used within OnboardingProvider');
  return ctx;
}
