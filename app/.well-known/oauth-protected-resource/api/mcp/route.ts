import { metadataResponse } from "@/lib/oauth/metadataResponse";
import { protectedResourceMetadata } from "@/lib/oauth/protectedResourceMetadata";

export function GET(req: Request) {
  return metadataResponse(protectedResourceMetadata(req.url));
}
