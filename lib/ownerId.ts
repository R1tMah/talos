/**
 * The owner's auth.users id, the same one public.is_owner() compares against. Only for who a
 * credential belongs to: the connector's TALOS_MCP_TOKEN and OAuth tokens issued before they
 * named a user act for this user. What a user may use is decided by their switches
 * (user_features, lib/features), never by comparing against this id.
 */
export const OWNER_ID = "440421a2-aa8b-4990-875e-f1433dd8be01";
