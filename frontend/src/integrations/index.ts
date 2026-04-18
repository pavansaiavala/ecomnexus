// Sprint 15: Integration Hub Exports
// All integration components are exported from here for easy imports

export { default as TallyIntegration } from './TallyIntegration';
export { default as PaymentGateways } from './PaymentGateways';
export { default as WhatsAppIntegration } from './WhatsAppIntegration';
export { default as ONDCIntegration } from './ONDCIntegration';

// Re-export from IntegrationsTab for convenience
export { 
  default as IntegrationsTab,
  TallyIntegration as TallyIntegrationTab,
  PaymentGateways as PaymentGatewaysTab,
  WhatsAppIntegration as WhatsAppIntegrationTab,
  ONDCIntegration as ONDCIntegrationTab,
  InboundWebhooks 
} from '../pages/settings/IntegrationsTab';
