export interface TransportOptions {
  url: string;
  body: unknown;
  headers?: Record<string, string>;
}

export interface TransportResult {
  ok: boolean;
  status: number;
  error?: string;
}

export async function postJson(opts: TransportOptions): Promise<TransportResult> {
  const body = JSON.stringify(opts.body);
  try {
    const resp = await fetch(opts.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(opts.headers ?? {}),
      },
      body,
      keepalive: true,
      credentials: "omit",
      mode: "cors",
    });
    return { ok: resp.ok, status: resp.status };
  } catch (e) {
    await delay(300);
    try {
      const resp = await fetch(opts.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(opts.headers ?? {}),
        },
        body,
        keepalive: true,
        credentials: "omit",
        mode: "cors",
      });
      return { ok: resp.ok, status: resp.status };
    } catch (e2) {
      return {
        ok: false,
        status: 0,
        error: e2 instanceof Error ? e2.message : String(e2),
      };
    }
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
