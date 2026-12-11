/**
 * What a disabled user is told. NEXT_PUBLIC_OWNER_CONTACT (an email or a name) says whom to
 * contact; a user can't read the owner's address themselves.
 */
export const pausedText = () =>
  `Your account is paused. Contact ${process.env.NEXT_PUBLIC_OWNER_CONTACT?.trim() || "the person who invited you"}.`;
