/**
 * Minimal settings page. Webflow's Admin embed surface is limited (iframe-
 * based Designer / Dashboard embed); most of the settings live on the Nexus
 * dashboard. This page is just a status summary + disconnect button.
 *
 * Rendered as a JSX literal and converted to HTML via Hono's JSX renderer —
 * no React runtime required on the server.
 */

import type { FC } from "hono/jsx";

interface SettingsProps {
  siteUrl: string;
  siteId: string;
  installedAt: string;
  lastSyncAt: string | null;
  disconnectedAt: string | null;
  nexusInstallationId: string | null;
  dashboardUrl: string;
}

export const SettingsPage: FC<SettingsProps> = (props) => {
  const connected = !props.disconnectedAt;
  return (
    <html>
      <head>
        <meta charset="utf-8" />
        <title>Nexus Connect for Webflow</title>
        <style>{styles}</style>
      </head>
      <body>
        <main>
          <header>
            <h1>Nexus Connect for Webflow</h1>
            <span class={`status ${connected ? "ok" : "off"}`}>
              {connected ? "Connected" : "Disconnected"}
            </span>
          </header>

          <section class="summary">
            <dl>
              <dt>Site</dt>
              <dd>{props.siteUrl}</dd>
              <dt>Site ID</dt>
              <dd><code>{props.siteId}</code></dd>
              <dt>Installed</dt>
              <dd>{props.installedAt}</dd>
              <dt>Last sync</dt>
              <dd>{props.lastSyncAt ?? "never"}</dd>
              <dt>Nexus installation</dt>
              <dd><code>{props.nexusInstallationId ?? "not registered"}</code></dd>
            </dl>
          </section>

          <section class="actions">
            <a class="btn primary" href={props.dashboardUrl}>
              Open Nexus dashboard
            </a>
            <form method="post" action={`/oauth/disconnect/${props.siteId}`}>
              <button class="btn danger" type="submit">
                Disconnect
              </button>
            </form>
          </section>

          <section class="diag">
            <h2>Storefront Kit</h2>
            <p>
              To enable behavioral tracking, cart abandonment, tracking widget,
              returns, and support widget, paste this into your Webflow site
              footer code (Project Settings -&gt; Custom Code -&gt; Footer):
            </p>
            <pre>{snippet(props.siteId, props.nexusInstallationId ?? "")}</pre>
          </section>
        </main>
      </body>
    </html>
  );
};

function snippet(siteId: string, installationId: string): string {
  return `<script>
  window.NEXUS_CONFIG = {
    tenantId: "${installationId}",
    siteId: "${siteId}",
    trackingKey: "REPLACE_WITH_PUBLIC_TRACKING_KEY",
    apiEndpoint: "https://api.ecomnexus.com",
  };
</script>
<script src="https://cdn.ecomnexus.com/storefront-kit/v1/nexus-webflow.min.js" async></script>`;
}

const styles = `
  body { font: 14px/1.5 -apple-system, system-ui, sans-serif; color: #1a1a1a; margin: 0; background: #fafafa; }
  main { max-width: 720px; margin: 2rem auto; padding: 0 1rem; }
  header { display: flex; justify-content: space-between; align-items: center; }
  h1 { font-size: 1.3rem; margin: 0; }
  .status { padding: 0.25rem 0.6rem; border-radius: 999px; font-size: 0.8rem; font-weight: 600; }
  .status.ok { background: #d4f5e0; color: #096d30; }
  .status.off { background: #fde2e2; color: #7a1a1a; }
  section { background: #fff; border-radius: 8px; padding: 1.25rem; margin: 1rem 0; box-shadow: 0 1px 2px rgba(0,0,0,0.05); }
  dl { display: grid; grid-template-columns: 140px 1fr; gap: 0.5rem 1rem; margin: 0; }
  dt { font-weight: 500; color: #666; }
  code { background: #f3f3f3; padding: 0.1rem 0.4rem; border-radius: 3px; font-size: 0.85em; }
  pre { background: #1e1e1e; color: #e0e0e0; padding: 1rem; border-radius: 6px; overflow-x: auto; font-size: 0.8rem; }
  .actions { display: flex; gap: 0.75rem; }
  .btn { padding: 0.55rem 1.1rem; border-radius: 6px; border: 1px solid transparent; cursor: pointer; font-weight: 500; text-decoration: none; font-size: 0.9rem; }
  .btn.primary { background: #146de4; color: white; }
  .btn.danger { background: #fff; color: #a30000; border-color: #e0c0c0; }
`;
