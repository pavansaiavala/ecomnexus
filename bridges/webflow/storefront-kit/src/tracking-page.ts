/**
 * Order tracking widget.
 *
 * Merchant drops `<div data-nexus-widget="order-tracking"></div>` anywhere in
 * their Webflow site (usually on a dedicated /track page). We find all such
 * elements, read the order identifier + signature from either the element
 * data attributes or URL params, and render a self-contained tracking UI
 * inside a Shadow DOM to isolate from Webflow's theme styles.
 *
 * Data flow:
 *   1. Read order_token (signed URL from Nexus) OR order_id + email
 *   2. GET {api}/track/v1/orders/{token}  -> returns status + timeline + map coords
 *   3. Render timeline + optional map iframe + "Report a problem" button
 *
 * If the fetch fails we show a gentle fallback: "Enter your order number and
 * email to track". NEVER show a stack trace or a blank screen.
 */

import type { NexusConfig } from "./types.js";

interface TrackingResponse {
  order_id: string;
  status: string;
  timeline: Array<{ at: string; label: string; description?: string }>;
  map?: { lat: number; lng: number; carrier: string } | null;
  problem_report_url?: string;
}

export function mountTrackingWidgets(config: NexusConfig): void {
  const mounts = document.querySelectorAll<HTMLElement>(
    '[data-nexus-widget="order-tracking"]',
  );
  mounts.forEach((host) => void mountOne(host, config));
}

async function mountOne(host: HTMLElement, config: NexusConfig): Promise<void> {
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = shellHtml("Loading tracking details…");

  const token = readToken(host);
  if (!token) {
    shadow.innerHTML = lookupFormHtml();
    wireLookupForm(shadow, config);
    return;
  }

  try {
    const resp = await fetch(
      `${config.apiEndpoint.replace(/\/+$/, "")}/track/v1/orders/${encodeURIComponent(token)}`,
      {
        headers: {
          "X-Nexus-Tracking-Key": config.trackingKey,
          "X-Nexus-Tenant": config.tenantId,
        },
        credentials: "omit",
      },
    );
    if (!resp.ok) throw new Error(`status ${resp.status}`);
    const data = (await resp.json()) as TrackingResponse;
    shadow.innerHTML = renderTracking(data);
  } catch (e) {
    console.warn("[nexus] tracking fetch failed:", e);
    shadow.innerHTML = errorHtml();
  }
}

function readToken(host: HTMLElement): string | null {
  const attr = host.getAttribute("data-order-token");
  if (attr) return attr;
  const params = new URLSearchParams(location.search);
  return params.get("order_token") ?? params.get("token") ?? null;
}

function shellHtml(msg: string): string {
  return `${baseStyles()}<div class="wrap"><div class="card"><div class="muted">${escape(msg)}</div></div></div>`;
}

function lookupFormHtml(): string {
  return `${baseStyles()}
  <div class="wrap">
    <form class="card" id="lookup">
      <h3>Track your order</h3>
      <label>Order number<input name="order_id" required></label>
      <label>Email<input name="email" type="email" required></label>
      <button type="submit">Track</button>
    </form>
  </div>`;
}

function renderTracking(data: TrackingResponse): string {
  const timeline = data.timeline
    .map(
      (t) => `
      <li class="step">
        <div class="dot"></div>
        <div>
          <strong>${escape(t.label)}</strong>
          <div class="muted small">${escape(new Date(t.at).toLocaleString())}</div>
          ${t.description ? `<div class="small">${escape(t.description)}</div>` : ""}
        </div>
      </li>`,
    )
    .join("");

  const map = data.map
    ? `<iframe class="map" src="https://maps.google.com/maps?q=${data.map.lat},${data.map.lng}&z=13&output=embed" loading="lazy" title="Delivery location"></iframe>`
    : "";

  const problem = data.problem_report_url
    ? `<a class="btn secondary" href="${escape(data.problem_report_url)}">Report a problem</a>`
    : "";

  return `${baseStyles()}
  <div class="wrap">
    <div class="card">
      <div class="row">
        <h3>Order #${escape(data.order_id)}</h3>
        <span class="badge">${escape(data.status)}</span>
      </div>
      <ul class="timeline">${timeline}</ul>
      ${map}
      ${problem}
    </div>
  </div>`;
}

function errorHtml(): string {
  return `${baseStyles()}
  <div class="wrap"><div class="card">
    <h3>Could not load tracking</h3>
    <p class="muted">Please double-check your order number and try again in a minute.</p>
  </div></div>`;
}

function wireLookupForm(shadow: ShadowRoot, config: NexusConfig): void {
  const form = shadow.querySelector<HTMLFormElement>("#lookup");
  if (!form) return;
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const orderId = String(fd.get("order_id") ?? "").trim();
    const email = String(fd.get("email") ?? "").trim();
    if (!orderId || !email) return;
    const url = new URL(location.href);
    url.searchParams.set("order_id", orderId);
    url.searchParams.set("email", email);
    // Let Nexus resolve to a signed token via a redirect endpoint.
    location.href = `${config.apiEndpoint.replace(/\/+$/, "")}/track/v1/resolve?order_id=${encodeURIComponent(orderId)}&email=${encodeURIComponent(email)}&return=${encodeURIComponent(url.toString())}`;
  });
}

function escape(s: unknown): string {
  return String(s).replace(/[&<>"']/g, (c) => {
    switch (c) {
      case "&": return "&amp;";
      case "<": return "&lt;";
      case ">": return "&gt;";
      case '"': return "&quot;";
      default: return "&#39;";
    }
  });
}

function baseStyles(): string {
  return `<style>
    :host { all: initial; font: 14px/1.5 -apple-system, system-ui, sans-serif; color: #1a1a1a; }
    .wrap { max-width: 640px; margin: 1rem auto; }
    .card { background: #fff; border: 1px solid #eee; border-radius: 10px; padding: 1.25rem; }
    h3 { margin: 0 0 0.75rem; font-size: 1.1rem; }
    .row { display: flex; justify-content: space-between; align-items: center; }
    .badge { background: #146de4; color: #fff; padding: 0.15rem 0.6rem; border-radius: 999px; font-size: 0.75rem; font-weight: 600; }
    .muted { color: #777; }
    .small { font-size: 0.85em; }
    .timeline { list-style: none; padding: 0.5rem 0 0; margin: 0; }
    .step { display: flex; gap: 0.75rem; padding: 0.5rem 0; border-left: 2px solid #eee; padding-left: 0.75rem; }
    .dot { width: 10px; height: 10px; border-radius: 50%; background: #146de4; margin-top: 0.4rem; flex: 0 0 auto; }
    .map { width: 100%; height: 220px; border: 0; border-radius: 8px; margin-top: 0.75rem; }
    .btn { display: inline-block; margin-top: 0.75rem; padding: 0.5rem 1rem; border-radius: 6px; border: 1px solid #ddd; background: #fff; color: #1a1a1a; text-decoration: none; font-weight: 500; }
    .btn.secondary { background: #f5f5f5; }
    form label { display: block; margin: 0.5rem 0; }
    form input { width: 100%; padding: 0.5rem; border: 1px solid #ddd; border-radius: 6px; margin-top: 0.25rem; }
    form button { padding: 0.5rem 1.2rem; background: #146de4; color: #fff; border: 0; border-radius: 6px; font-weight: 500; cursor: pointer; }
  </style>`;
}
