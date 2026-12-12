/**
 * The link the computer's QR code opens on the phone: the invite page, which shows that
 * phone's Add to Home Screen steps when signed out, and goes straight in when signed in.
 */
export const phoneLink = (origin: string) => `${origin}/login?invite`;
