import { metadataResponse } from "@/lib/oauth/metadataResponse";
import { protectedResourceMetadata } from "@/lib/oauth/protectedResourceMetadata";

// The root form; clients that follow RFC 9728's path rule ask .../oauth-protected-resource/api/mcp.
export function GET(req: Request) {
  return metadataResponse(protectedResourceMetadata(req.url));
}
