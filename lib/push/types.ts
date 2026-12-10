// The shapes the push code passes around. The service worker (public/sw.js) reads
// PushPayload: it shows title and body, coalesces by tag and opens url when tapped.

export interface PushPayload {
  title: string;
  body: string;
  tag: string;
  url: string;
}

/** Quiet hours as "HH:MM" wall-clock times in the owner's timezone. Equal times mean none. */
export interface Quiet {
  start: string;
  end: string;
}
