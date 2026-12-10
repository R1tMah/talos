import { registerClient } from "@/lib/oauth/registerClient";

/** RFC 7591 Dynamic Client Registration (Gemini registers itself here). Open, but only for allowed redirect hosts. */
export async function POST(req: Request) {
  let meta: unknown;
  try {
    meta = await req.json();
  } catch {
    meta = null;
  }
  const { status, body } = await registerClient(meta);
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}
