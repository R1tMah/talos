/** An image shown inside an email's HTML (`<img src="cid:…">`), attached inline. */
export interface InlineImage {
  cid: string;
  contentType: string;
  filename: string;
  data: Uint8Array;
}
