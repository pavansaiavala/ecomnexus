/**
 * Nexus Payment Customizer — Shopify Function (JS target).
 *
 * Hides the Cash on Delivery payment method when the Nexus fraud score
 * on the cart is at or above the shop-configured threshold (spec A.4.2).
 *
 * Score is sourced in this priority order:
 *   1. Cart attribute `_nexus_fraud_score` (most up to date — set during
 *      checkout init via the Cart API)
 *   2. Customer metafield `nexus.fraud_score` (falls back when customer
 *      is signed in but the cart attribute hasn't been populated yet)
 *
 * Threshold:
 *   - Shop metafield `nexus.cod_block_score` when present
 *   - Default: 61 (spec A.4.2)
 */

interface RunInput {
  cart: {
    attribute: { value: string | null } | null;
    buyerIdentity: {
      customer: {
        id: string;
        metafield: { value: string | null } | null;
      } | null;
    } | null;
  };
  paymentMethods: Array<{ id: string; name: string }>;
  shop: {
    metafield: { value: string | null } | null;
  };
}

type Operation =
  | { hide: { paymentMethodId: string } }
  | { move: { paymentMethodId: string; index: number } }
  | { rename: { paymentMethodId: string; name: string } };

interface FunctionResult {
  operations: Operation[];
}

const NO_CHANGES: FunctionResult = { operations: [] };

const COD_REGEX = /\b(cash\s*on\s*delivery|cod)\b/i;

export function run(input: RunInput): FunctionResult {
  const threshold = parseInt(input.shop.metafield?.value ?? "61", 10) || 61;

  const cartValue = input.cart.attribute?.value ?? null;
  const customerValue = input.cart.buyerIdentity?.customer?.metafield?.value ?? null;
  const scoreStr = cartValue ?? customerValue ?? "0";
  const score = parseInt(scoreStr, 10);

  if (!Number.isFinite(score) || score < threshold) {
    return NO_CHANGES;
  }

  const operations: Operation[] = [];
  for (const pm of input.paymentMethods) {
    if (COD_REGEX.test(pm.name)) {
      operations.push({ hide: { paymentMethodId: pm.id } });
    }
  }
  return { operations };
}

export default run;
