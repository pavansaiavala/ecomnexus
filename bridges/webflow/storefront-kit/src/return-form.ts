/**
 * Return request widget. Merchant places:
 *   <div data-nexus-widget="return-request"></div>
 *
 * Reads order_id + email from URL params OR data attributes, renders a form
 * in Shadow DOM, posts to Nexus's returns intake endpoint. Status updates
 * afterwards flow through the tracking widget.
 */

import type { NexusConfig } from "./types.js";

export function mountReturnWidgets(config: NexusConfig): void {
  const mounts = document.querySelectorAll<HTMLElement>(
    '[data-nexus-widget="return-request"]',
  );
  mounts.forEach((host) => mountOne(host, config));
}

function mountOne(host: HTMLElement, config: NexusConfig): void {
  const shadow = host.attachShadow({ mode: "open" });
  const orderId = host.getAttribute("data-order-id") ?? getParam("order_id") ?? "";
  const email = host.getAttribute("data-email") ?? getParam("email") ?? "";

  shadow.innerHTML = formHtml(orderId, email);

  const form = shadow.querySelector<HTMLFormElement>("#return-form");
  const msg = shadow.querySelector<HTMLDivElement>("#return-msg");
  if (!form || !msg) return;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const body = {
      tenant_id: config.tenantId,
      site_id: config.siteId,
      order_id: String(fd.get("order_id") ?? ""),
      email: String(fd.get("email") ?? ""),
      items: (String(fd.get("items") ?? "").split(",").map((s) => s.trim()).filter(Boolean)),
      reason: String(fd.get("reason") ?? ""),
      notes: String(fd.get("notes") ?? ""),
    };
    const submit = form.querySelector<HTMLButtonElement>("button[type=submit]");
    if (submit) submit.disabled = true;
    msg.textContent = "Submitting…";
    try {
      const resp = await fetch(
        `${config.apiEndpoint.replace(/\/+$/, "")}/returns/v1/requests`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Nexus-Tracking-Key": config.trackingKey,
            "X-Nexus-Tenant": config.tenantId,
          },
          credentials: "omit",
          body: JSON.stringify(body),
        },
      );
      if (!resp.ok) throw new Error(`status ${resp.status}`);
      const data = (await resp.json()) as { request_id: string };
      msg.innerHTML = `<strong>Return request submitted.</strong><br>Reference: ${escape(data.request_id)}`;
      form.style.display = "none";
    } catch (err) {
      console.warn("[nexus] return submit failed:", err);
      msg.textContent = "We couldn't submit your return just now. Please try again in a moment.";
      if (submit) submit.disabled = false;
    }
  });
}

function getParam(key: string): string | null {
  return new URLSearchParams(location.search).get(key);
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

function formHtml(orderId: string, email: string): string {
  return `<style>
    :host { all: initial; font: 14px/1.5 -apple-system, system-ui, sans-serif; color: #1a1a1a; }
    .wrap { max-width: 560px; margin: 1rem auto; }
    .card { background: #fff; border: 1px solid #eee; border-radius: 10px; padding: 1.25rem; }
    h3 { margin: 0 0 0.75rem; font-size: 1.1rem; }
    label { display: block; margin: 0.6rem 0; font-weight: 500; }
    input, textarea, select { width: 100%; padding: 0.55rem; border: 1px solid #ddd; border-radius: 6px; margin-top: 0.25rem; font: inherit; }
    button { padding: 0.55rem 1.2rem; background: #146de4; color: #fff; border: 0; border-radius: 6px; font-weight: 500; cursor: pointer; margin-top: 0.5rem; }
    #return-msg { margin-top: 0.75rem; color: #444; }
  </style>
  <div class="wrap">
    <div class="card">
      <h3>Request a return</h3>
      <form id="return-form">
        <label>Order number<input name="order_id" value="${escape(orderId)}" required></label>
        <label>Email<input name="email" type="email" value="${escape(email)}" required></label>
        <label>Items (comma-separated SKUs)<input name="items" placeholder="SKU-123, SKU-456"></label>
        <label>Reason
          <select name="reason" required>
            <option value="">— select —</option>
            <option>Damaged</option>
            <option>Wrong item</option>
            <option>Doesn't fit</option>
            <option>No longer needed</option>
            <option>Other</option>
          </select>
        </label>
        <label>Notes (optional)<textarea name="notes" rows="3"></textarea></label>
        <button type="submit">Submit return</button>
        <div id="return-msg"></div>
      </form>
    </div>
  </div>`;
}
