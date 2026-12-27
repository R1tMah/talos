/**
 * How encrypted text starts, in notes.body and title, seasons.plan and season_notes.body. The
 * database guard (private_text_guard) matches the same prefix. "sym" text is under the user's
 * data key (written on a device); "sealed" text is to their public key (written by the server).
 */
export const ENVELOPE_PREFIX = "talos-private:v1:";
