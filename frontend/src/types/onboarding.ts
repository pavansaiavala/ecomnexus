// Answer types
export type AnswerValue = string | string[] | number | null;
export type OnboardingScreen = 'welcome' | 'chat' | 'classification' | 'plan' | 'execution' | 'complete';
export type BusinessArchetype = 'd2c_brand' | 'marketplace_seller' | 'wholesale_distributor' | 'omnichannel_retail' | 'dropshipper' | 'subscription_box' | 'unknown';
export type ComplexityLevel = 'simple' | 'moderate' | 'complex' | 'enterprise';
export type StepStatus = 'pending' | 'running' | 'done' | 'error' | 'waiting_input';

// Question model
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

// Business profile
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

// Config plan
export interface CredentialField {
  key: string;
  label: string;
  type: 'text' | 'password' | 'url';
  placeholder?: string;
  required?: boolean;
}

export interface ConfigItem {
  id: string;
  title: string;
  description: string;
  icon: string;
  estimatedSeconds: number;
  status: 'auto' | 'input_needed' | 'optional';
  credentialFields?: CredentialField[];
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

// Execution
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
  credentialFields?: CredentialField[];
}

export interface ExecutionState {
  steps: ExecutionStep[];
  currentStepIndex: number;
  overallStatus: 'idle' | 'running' | 'paused' | 'done' | 'error';
  startedAt?: number;
  completedAt?: number;
  credentialInputs: Record<string, Record<string, string>>;
}

// Module health for completion screen
export interface ModuleHealth {
  name: string;
  icon: string;
  status: 'healthy' | 'warning' | 'error' | 'skipped';
  detail?: string;
}
