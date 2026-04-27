# Nexus Wix Storefront Kit

Vanilla JS bundle for Wix stores to enable Nexus tracking, cart abandonment, returns, and support widgets.

## Installation

1. Build the kit:
```bash
npm install
npm run build
```

2. Copy `dist/nexus-wix.min.js` to your Wix site custom code section (Settings → Custom Code).

3. Add the configuration script before the bundle:
```html
<script>
window.NEXUS_CONFIG = {
  tenantId: "YOUR_TENANT_ID",
  apiEndpoint: "https://api.yourdomain.com",
  trackingKey: "YOUR_TRACKING_KEY"
};
</script>
<script src="nexus-wix.min.js" async></script>
```

## Features

- Behavioral tracking (page views, product views)
- Cart abandonment detection
- Return request widget (`[data-nexus-return]`)
- Floating support button
