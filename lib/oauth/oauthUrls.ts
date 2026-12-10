/** Every URL of the OAuth layer, on the request's own origin (also the issuer). */
export function oauthUrls(requestUrl: string) {
  const origin = new URL(requestUrl).origin;
  return {
    issuer: origin,
    resource: `${origin}/api/mcp`,
    resourceMetadata: `${origin}/.well-known/oauth-protected-resource/api/mcp`,
    authorize: `${origin}/api/oauth/authorize`,
    token: `${origin}/api/oauth/token`,
    register: `${origin}/api/oauth/register`,
  };
}
