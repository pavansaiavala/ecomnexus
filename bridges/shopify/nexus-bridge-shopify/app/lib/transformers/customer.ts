/**
 * Shopify Customer → Nexus Customer transformer.
 */

export interface NexusCustomer {
  source: "shopify";
  source_id: string;
  email: string | null;
  phone: string | null;
  first_name: string | null;
  last_name: string | null;
  state: string | null;
  verified_email: boolean;
  orders_count: number;
  total_spent_paise: number;
  tags: string[];
  accepts_marketing: boolean;
  marketing_opt_in_level: string | null;
  addresses: Array<Record<string, unknown>>;
  created_at: string | null;
  updated_at: string | null;
  raw: Record<string, unknown>;
}

const toPaise = (v: unknown): number => {
  const n = typeof v === "string" ? parseFloat(v) : Number(v ?? 0);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
};

const asString = (v: unknown): string | null => (v == null ? null : String(v));

export function transformCustomer(payload: Record<string, unknown>): NexusCustomer {
  const tagsRaw = payload.tags;
  return {
    source: "shopify",
    source_id: String(payload.id ?? ""),
    email: asString(payload.email),
    phone: asString(payload.phone),
    first_name: asString(payload.first_name),
    last_name: asString(payload.last_name),
    state: asString(payload.state),
    verified_email: Boolean(payload.verified_email),
    orders_count: Number(payload.orders_count ?? 0),
    total_spent_paise: toPaise(payload.total_spent),
    tags: typeof tagsRaw === "string"
      ? tagsRaw.split(",").map((t) => t.trim()).filter(Boolean)
      : Array.isArray(tagsRaw) ? tagsRaw.map(String) : [],
    accepts_marketing: Boolean(payload.accepts_marketing),
    marketing_opt_in_level: asString(payload.marketing_opt_in_level),
    addresses: (payload.addresses ?? []) as Array<Record<string, unknown>>,
    created_at: asString(payload.created_at),
    updated_at: asString(payload.updated_at),
    raw: payload,
  };
}
