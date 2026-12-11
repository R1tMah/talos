/** When a sealed value was made (`iat`, milliseconds), or undefined for one sealed before it carried one. */
export const issuedAt = (sealed: Record<string, unknown>): number | undefined => (typeof sealed.iat === "number" ? sealed.iat : undefined);
