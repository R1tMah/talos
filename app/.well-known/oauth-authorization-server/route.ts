import { authorizationServerMetadata } from "@/lib/oauth/authorizationServerMetadata";
import { metadataResponse } from "@/lib/oauth/metadataResponse";

export function GET(req: Request) {
  return metadataResponse(authorizationServerMetadata(req.url));
}
