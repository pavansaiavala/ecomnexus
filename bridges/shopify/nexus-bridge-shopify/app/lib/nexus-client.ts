/**
 * Thin re-export façade. Most code should import from `~/nexus.server`
 * directly. This module exists so tests and extensions can swap the
 * fetch implementation without touching the primary client.
 */
export {
  postToNexus,
  forwardWebhookToNexus,
  signNexusRequest,
  verifyNexusSignature,
  type NexusRequest,
  type NexusResponse,
} from "../nexus.server";
