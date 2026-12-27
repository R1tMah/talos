/**
 * The part of a Home card a name is for: its title (null), one of its lines (that line's row key),
 * or one pill of a line that shows one per status or stage.
 */
export type CardPart = null | string | { row: string; of: string };
