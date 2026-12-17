/** One entry in a dashboard card's ⋯ menu (components/CardMenu.tsx); `items` makes it open a second list. */
export interface CardMenuItem {
  key: string;
  label: string;
  /** A line under the label: what the action means. */
  hint?: string;
  danger?: boolean;
  onSelect?: () => void;
  items?: CardMenuItem[];
}
