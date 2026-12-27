import type { CardNames } from "./cardNames";

/** What the group sheet's rename fields need: the saved names, and what each line and pill says when it isn't renamed. */
export type GroupLineNames = {
  names: CardNames;
  builtIn: (card: string, key: string) => string | undefined;
  /** The pills a status or stage line shows now, each with what it counts and its built-in label. */
  values: (card: string, key: string) => { of: string; label: string }[];
};
