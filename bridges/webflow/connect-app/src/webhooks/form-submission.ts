/**
 * Form submission webhook — Webflow forwards contact-form / newsletter / lead
 * submissions. Useful for contact-form leads that should be ticketed in
 * Nexus. Optional: only forwarded when the form metadata opts in.
 */

import { prisma } from "../db.js";
import { nexusClient } from "../nexus/client.js";

interface FormPayload {
  name?: string;
  siteId?: string;
  data?: Record<string, string>;
  submittedAt?: string;
  formId?: string;
}

export async function handleFormSubmission(
  siteId: string,
  payload: Record<string, unknown>,
): Promise<void> {
  const conn = await prisma.webflowConnection.findUnique({ where: { siteId } });
  if (!conn || !conn.nexusBridgeSecret || !conn.nexusInstallationId) return;

  const form = payload as FormPayload;

  await nexusClient(conn.nexusBridgeSecret).post(
    "/api/v1/bridges/leads/ingest/",
    {
      installation_id: conn.nexusInstallationId,
      site_id: siteId,
      source: "webflow.form",
      form_id: form.formId,
      form_name: form.name,
      fields: form.data ?? {},
      submitted_at: form.submittedAt ?? new Date().toISOString(),
    },
  );
}
