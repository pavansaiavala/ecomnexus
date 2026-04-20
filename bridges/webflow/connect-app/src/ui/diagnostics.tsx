/**
 * Diagnostics page — shows recent webhook deliveries, sync status, and a
 * clear list of "what is NOT supported" so merchants don't open support
 * tickets for features Webflow's platform doesn't allow.
 */

import type { FC } from "hono/jsx";

interface DiagnosticsProps {
  siteId: string;
  recentDeliveries: Array<{
    id: string;
    eventType: string;
    status: string;
    error: string | null;
    receivedAt: string;
  }>;
  lastSyncAt: string | null;
}

export const DiagnosticsPage: FC<DiagnosticsProps> = (props) => (
  <html>
    <head>
      <meta charset="utf-8" />
      <title>Nexus Bridge — Diagnostics</title>
      <style>{styles}</style>
    </head>
    <body>
      <main>
        <h1>Diagnostics</h1>
        <p class="muted">Site: <code>{props.siteId}</code></p>

        <section>
          <h2>Capabilities</h2>
          <ul class="caps">
            <li class="ok">Order sync (real-time via webhook)</li>
            <li class="ok">Inventory sync (bidirectional)</li>
            <li class="ok">Product sync (via webhook + backfill)</li>
            <li class="warn">
              Behavioral tracking — requires Storefront Kit snippet
            </li>
            <li class="off">COD blocking at checkout — not possible on Webflow</li>
            <li class="off">Real-time shipping calc — Webflow has no carrier API</li>
            <li class="off">
              Native cart abandonment webhook — detected browser-side via
              Storefront Kit only
            </li>
            <li class="off">Native payment/refund/dispute events</li>
          </ul>
        </section>

        <section>
          <h2>Last sync</h2>
          <p>{props.lastSyncAt ?? "never"}</p>
        </section>

        <section>
          <h2>Recent webhook deliveries</h2>
          {props.recentDeliveries.length === 0 ? (
            <p class="muted">No webhooks received yet.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Received</th>
                  <th>Event</th>
                  <th>Status</th>
                  <th>Error</th>
                </tr>
              </thead>
              <tbody>
                {props.recentDeliveries.map((d) => (
                  <tr>
                    <td>{d.receivedAt}</td>
                    <td><code>{d.eventType}</code></td>
                    <td class={`status ${d.status}`}>{d.status}</td>
                    <td class="muted">{d.error ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </main>
    </body>
  </html>
);

const styles = `
  body { font: 14px/1.5 -apple-system, system-ui, sans-serif; color: #1a1a1a; margin: 0; background: #fafafa; }
  main { max-width: 900px; margin: 2rem auto; padding: 0 1rem; }
  h1 { font-size: 1.3rem; }
  section { background: #fff; border-radius: 8px; padding: 1.25rem; margin: 1rem 0; box-shadow: 0 1px 2px rgba(0,0,0,0.05); }
  .muted { color: #777; }
  .caps { list-style: none; padding: 0; }
  .caps li { padding: 0.4rem 0; }
  .caps li.ok::before { content: "✓ "; color: #096d30; font-weight: 700; }
  .caps li.warn::before { content: "⚠ "; color: #a56a00; font-weight: 700; }
  .caps li.off::before { content: "✗ "; color: #a30000; font-weight: 700; }
  table { width: 100%; border-collapse: collapse; }
  th, td { text-align: left; padding: 0.4rem 0.6rem; border-bottom: 1px solid #eee; }
  .status.received { color: #146de4; }
  .status.processed { color: #096d30; }
  .status.failed { color: #a30000; }
  code { background: #f3f3f3; padding: 0.1rem 0.4rem; border-radius: 3px; font-size: 0.85em; }
`;
