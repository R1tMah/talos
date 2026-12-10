import { oauthUrls } from "./oauthUrls";

/** RFC 8414 metadata: code flow with PKCE S256 only, refresh tokens, and open (but redirect-restricted) DCR. */
export function authorizationServerMetadata(requestUrl: string) {
  const u = oauthUrls(requestUrl);
  return {
    issuer: u.issuer,
    authorization_endpoint: u.authorize,
    token_endpoint: u.token,
    registration_endpoint: u.register,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none", "client_secret_basic", "client_secret_post"],
    authorization_response_iss_parameter_supported: true,
  };
}
