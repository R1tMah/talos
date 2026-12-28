/** Why the last answer to a question didn't save, on the card that's still open (11C). */
export function SaveError({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <p className="rc-error" role="alert">
      {text}
    </p>
  );
}
