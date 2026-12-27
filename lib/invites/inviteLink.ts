/**
 * A friend's personal invite link. The code rides in `?invite=`, so the signup screen starts
 * with it filled in and any email they choose is accepted. A bare `?invite` (the computer's QR
 * code, `phoneLink`) still means "show the install steps" with no code.
 */
export const inviteLink = (origin: string, code: string) => `${origin}/login?invite=${encodeURIComponent(code)}`;
