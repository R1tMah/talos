import { clip } from "../push/clip";
import type { PushPayload } from "../push/types";

export interface FeedbackSender {
  name: string | null;
  email: string | null;
}

/**
 * The owner's notification for one piece of feedback: who sent it in the title, the message
 * on one line, and the page it was about. Each has its own tag, so two in a row don't replace
 * each other on the lock screen.
 */
export function feedbackPush(id: string, from: FeedbackSender, message: string, path: string | null): PushPayload {
  const who = from.name?.trim() || from.email?.trim() || "someone";
  const body = path ? `${clip(message, 140)} (${clip(path, 40)})` : clip(message, 180);
  return { title: `Feedback from ${clip(who, 60)}`, body, tag: `feedback:${id}`, url: "/settings/feedback" };
}
