import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { JournalFormattedBody } from "@/components/JournalFormattedBody";

it("formats journal headings, ordered and unordered lists, bold and italics", () => {
  const body = "## Today\n\n**Bold** and *italic*\n\n- One\n- Two\n\n3. Three";
  const html = renderToStaticMarkup(createElement(JournalFormattedBody, { body }));
  expect(html).toContain("<h3>Today</h3>");
  expect(html).toContain("<strong>Bold</strong> and <em>italic</em>");
  expect(html).toContain("<ul><li>One</li><li>Two</li></ul>");
  expect(html).toContain('<ol start="3"><li>Three</li></ol>');
});

it("renders HTML and links as plain text", () => {
  const body = '<script>alert(1)</script>\n\n[example](https://example.com)';
  const html = renderToStaticMarkup(createElement(JournalFormattedBody, { body }));
  expect(html).toContain("&lt;script&gt;");
  expect(html).toContain("[example](https://example.com)");
  expect(html).not.toContain("<script>");
  expect(html).not.toContain("<a");
});
