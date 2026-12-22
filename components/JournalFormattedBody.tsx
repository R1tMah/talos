import { Fragment, type ReactNode } from "react";
import { marked, type Token, type Tokens } from "marked";

function inline(tokens: Token[]): ReactNode {
  return tokens.map((token, index) => {
    switch (token.type) {
      case "strong":
        return <strong key={index}>{inline((token as Tokens.Strong).tokens)}</strong>;
      case "em":
        return <em key={index}>{inline((token as Tokens.Em).tokens)}</em>;
      default:
        return <Fragment key={index}>{token.raw}</Fragment>;
    }
  });
}

export function JournalFormattedBody({ body }: { body: string }) {
  return marked.lexer(body, { gfm: false }).map((token, index) => {
    switch (token.type) {
      case "heading": {
        const heading = token as Tokens.Heading;
        const Tag = (["h2", "h3", "h4", "h5", "h6", "h6"] as const)[heading.depth - 1];
        return <Tag key={index}>{inline(heading.tokens)}</Tag>;
      }
      case "paragraph":
        return <p key={index}>{inline((token as Tokens.Paragraph).tokens)}</p>;
      case "list": {
        const list = token as Tokens.List;
        const Tag = list.ordered ? "ol" : "ul";
        return <Tag key={index} start={list.start || undefined}>{list.items.map((item, itemIndex) => (
          <li key={itemIndex}>{item.tokens.map((part, partIndex) => (
            <Fragment key={partIndex}>{"tokens" in part && part.tokens ? inline(part.tokens) : part.raw}</Fragment>
          ))}</li>
        ))}</Tag>;
      }
      case "space":
        return null;
      default:
        return <div key={index}>{token.raw}</div>;
    }
  });
}
