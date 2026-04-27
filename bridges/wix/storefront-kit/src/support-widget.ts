import { postJson } from "./transport.js";
import type { NexusConfig } from "./types.js";

export class SupportWidget {
  static auto(config: NexusConfig): void {
    if (document.getElementById("nexus-support-btn")) return;

    const btn = document.createElement("button");
    btn.id = "nexus-support-btn";
    btn.textContent = "?";
    btn.style.cssText = `
      position:fixed;bottom:20px;right:20px;width:48px;height:48px;
      border-radius:50%;background:#111;color:#fff;border:none;
      font-size:20px;cursor:pointer;z-index:9998;box-shadow:0 4px 12px rgba(0,0,0,.3);
    `;
    btn.addEventListener("click", () => openSupportModal(config));
    document.body.appendChild(btn);
  }
}

function openSupportModal(config: NexusConfig): void {
  const existing = document.getElementById("nexus-support-modal");
  if (existing) { existing.remove(); return; }

  const modal = document.createElement("div");
  modal.id = "nexus-support-modal";
  modal.innerHTML = `
    <div style="position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:9999;display:flex;align-items:center;justify-content:center;font-family:sans-serif;">
      <div style="background:#fff;padding:24px;border-radius:8px;max-width:400px;width:90%;box-shadow:0 4px 20px rgba(0,0,0,.2);">
        <h3 style="margin:0 0 12px">Support</h3>
        <input id="nexus-sup-name" placeholder="Your name" style="width:100%;padding:8px;margin-bottom:8px;border:1px solid #ddd;border-radius:4px;box-sizing:border-box;" />
        <input id="nexus-sup-email" placeholder="Email" style="width:100%;padding:8px;margin-bottom:8px;border:1px solid #ddd;border-radius:4px;box-sizing:border-box;" />
        <textarea id="nexus-sup-msg" placeholder="How can we help?" style="width:100%;padding:8px;margin-bottom:8px;border:1px solid #ddd;border-radius:4px;box-sizing:border-box;height:80px;"></textarea>
        <div style="display:flex;gap:8px;justify-content:flex-end;">
          <button id="nexus-sup-cancel" style="padding:8px 16px;border:none;background:#f0f0f0;border-radius:4px;cursor:pointer;">Close</button>
          <button id="nexus-sup-submit" style="padding:8px 16px;border:none;background:#111;color:#fff;border-radius:4px;cursor:pointer;">Send</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  modal.querySelector("#nexus-sup-cancel")?.addEventListener("click", () => modal.remove());
  modal.querySelector("#nexus-sup-submit")?.addEventListener("click", async () => {
    const name = (modal.querySelector("#nexus-sup-name") as HTMLInputElement)?.value;
    const email = (modal.querySelector("#nexus-sup-email") as HTMLInputElement)?.value;
    const message = (modal.querySelector("#nexus-sup-msg") as HTMLTextAreaElement)?.value;
    if (!name || !email || !message) return;
    await postJson({
      url: `${config.apiEndpoint}/bridges/tickets/`,
      body: { tenant_id: config.tenantId, name, email, message },
    });
    modal.remove();
    alert("Message sent. We'll get back to you soon.");
  });
}
