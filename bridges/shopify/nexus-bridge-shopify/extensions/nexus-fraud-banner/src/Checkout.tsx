/**
 * Checkout UI extension — fraud nudge banner (spec A.4.3 Option 1).
 *
 * Reads the `_nexus_fraud_score` cart attribute set by our backend via
 * the Cart API during checkout init. If score >= 61 we surface a Polaris
 * Banner nudging toward prepaid. Does NOT block COD — that's the job
 * of the Shopify Function on Plus plans.
 */
import {
  reactExtension,
  Banner,
  useAttributes,
} from "@shopify/ui-extensions-react/checkout";

export default reactExtension(
  "purchase.checkout.payment-method-list.render-before",
  () => <NexusFraudGuard />,
);

function NexusFraudGuard() {
  const attrs = useAttributes();
  const raw = attrs.find((a) => a.key === "_nexus_fraud_score")?.value ?? "0";
  const fraudScore = parseInt(raw, 10);

  if (!Number.isFinite(fraudScore) || fraudScore < 61) {
    return null;
  }

  return (
    <Banner status="info" title="Save 5% by paying online">
      Pay with UPI or Card to get an instant ₹100 discount. Cash on
      Delivery is best avoided for first-time orders.
    </Banner>
  );
}
