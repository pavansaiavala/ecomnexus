# Nexus Hostinger Storefront Kit

Vanilla JS bundle for Hostinger ecommerce stores to enable Nexus tracking, cart abandonment, returns, and support widgets.

## Installation

1. Build the kit:
```bash
npm install
npm run build
```

2. Copy `dist/nexus-hostinger.min.js` to your Hostinger site (Website → Integrations → Custom Code).

3. Add the configuration script before the bundle:
```html
<script>
window.NEXUS_CONFIG = {
  tenantId: "YOUR_TENANT_ID",
  apiEndpoint: "https://api.yourdomain.com",
  trackingKey: "YOUR_TRACKING_KEY"
};
</script>
<script src="nexus-hostinger.min.js" async></script>
```

## Features

- Behavioral tracking (page views, product views)
- Cart abandonment detection (WooCommerce + custom cart support)
- Return request widget (`[data-nexus-return]`)
- Floating support button
