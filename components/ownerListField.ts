import type { Field } from "@/components/FormSheet";
import { ownerListApi } from "@/lib/ownerListApi";
import { liveNames, type ListKind, type ListRow } from "@/lib/ownerLists";

const NOUN: Record<ListKind, string> = { spend: "category", status: "status", experience: "category" };

/**
 * A select of one of the owner's lists: the live names (plus `extra`, e.g. a blank first
 * choice), and "New category…" / "New status…" to add one and pick it.
 */
export const ownerListField = (kind: ListKind, list: ListRow[], field: Omit<Field, "type" | "options" | "addOption">, extra: string[] = []): Field => ({
  ...field,
  type: "select",
  options: [...extra, ...liveNames(list)],
  addOption: {
    label: `New ${NOUN[kind]}…`,
    placeholder: `${NOUN[kind][0].toUpperCase()}${NOUN[kind].slice(1)} name`,
    add: async (name) => {
      const out = await ownerListApi(kind).add(name);
      // One the owner already has (any case) is just picked.
      if (out.status === "saved" || out.status === "conflict") return { name: out.name };
      return { error: out.status === "invalid" ? "Use up to 40 characters." : "Couldn't add it." };
    },
  },
});
