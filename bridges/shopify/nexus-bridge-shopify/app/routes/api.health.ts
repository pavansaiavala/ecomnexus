import type { LoaderFunctionArgs } from "@remix-run/node";

export const loader = async ({ request: _request }: LoaderFunctionArgs) => {
  return new Response(
    JSON.stringify({
      ok: true,
      name: "nexus-bridge-shopify",
      version: "0.1.0",
      timestamp: new Date().toISOString(),
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
};
