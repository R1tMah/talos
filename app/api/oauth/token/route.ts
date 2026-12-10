import { exchangeToken } from "@/lib/oauth/exchangeToken";

/** The OAuth token endpoint: form-encoded, as RFC 6749 says (JSON is read too, for lenient clients). */
export async function POST(req: Request) {
  const type = req.headers.get("content-type") ?? "";
  let form: URLSearchParams;
  try {
    form = type.includes("application/json")
      ? new URLSearchParams(Object.entries((await req.json()) as Record<string, unknown>).map(([k, v]) => [k, String(v)]))
      : new URLSearchParams(await req.text());
  } catch {
    form = new URLSearchParams();
  }
  const { status, body } = await exchangeToken(form, req.headers.get("authorization"), req.url);
  return Response.json(body, {
    status,
    headers: { "cache-control": "no-store", pragma: "no-cache", ...(status === 401 ? { "www-authenticate": 'Basic realm="TALOS"' } : {}) },
  });
}
