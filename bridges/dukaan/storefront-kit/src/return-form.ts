import { postJson } from "./transport.js";
import type { NexusConfig } from "./types.js";

export function mountReturnWidgets(config: NexusConfig): void {
  document.querySelectorAll<HTMLElement>("[data-nexus-return]").forEach((el) => {
    el.addEventListener("click", () => openReturnModal(config));
  });
}

function openReturnModal(config: NexusConfig): void {
  const existing = document.getElementById("nexus-return-modal");
  if (existing) existing.remove();

  const modal = document.createElement("div");
  modal.id = "nexus-return-modal";
  modal.innerHTML = `
    <div style="position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:9999;display:flex;align-items:center;justify-content:center;font-family:sans-serif;">
      <div style="background:#fff;padding:24px;border-radius:8px;max-width:400px;width:90%;box-shadow:0 4px 20px rgba(0,0,0,.2);">
        <h3 style="margin:0 0 12px">Initiate Return</h3>
        <input id="nexus-ret-order" placeholder="Order ID" style="width:100%;padding:8px;margin-bottom:8px;border:1px solid #ddd;border-radius:4px;box-sizing:border-box;" />
        <textarea id="nexus-ret-reason" placeholder="Reason for return" style="width:100%;padding:8px;margin-bottom:8px;border:1px solid #ddd;border-radius:4px;box-sizing:border-box;height:80px;"></textarea>
        <div style="display:flex;gap:8px;justify-content:flex-end;">
          <button id="nexus-ret-cancel" style="padding:8px 16px;border:none;background:#f0f0f0;border-radius:4px;cursor:pointer;">Cancel</button>
          <button id="nexus-ret-submit" style="padding:8px 16px;border:none;background:#111;color:#fff;border-radius:4px;cursor:pointer;">Submit</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  modal.querySelector("#nexus-ret-cancel")?.addEventListener("click", () => modal.remove());
  modal.querySelector("#nexus-ret-submit")?.addEventListener("click", async () => {
    const orderId = (modal.querySelector("#nexus-ret-order") as HTMLInputElement)?.value;
    const reason = (modal.querySelector("#nexus-ret-reason") as HTMLTextAreaElement)?.value;
    if (!orderId || !reason) return;
    await postJson({
      url: `${config.apiEndpoint}/bridges/returns/intent/`,
      body: { tenant_id: config.tenantId, order_id: orderId, reason },
    });
    modal.remove();
    alert("Return request submitted.");
  });
}
