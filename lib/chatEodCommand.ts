import { eodCommand } from "./eod";

/**
 * What a Chat message does about End of day. A tab chip or AI off makes it an ordinary message.
 * Anyone but the owner gets "unavailable" for anything that would start EOD: Chat answers it
 * itself, so a one-shot "EOD: ..." paragraph, often journal-like, never reaches the server or a
 * model. Until is_owner() answers (null) it goes as the owner's would, and /api/eod refuses
 * anyone else.
 */
export function chatEodCommand(text: string, { owner, chosen, aiOff }: { owner: boolean | null; chosen: boolean; aiOff: boolean }) {
  const cmd = chosen || aiOff ? null : eodCommand(text);
  if (cmd && owner === false) return { kind: "unavailable" } as const;
  return cmd;
}
