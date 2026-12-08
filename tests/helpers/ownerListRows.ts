import { DEFAULT_STATUS_ROWS } from "@/lib/applicationStatuses";
import { DEFAULT_EXPERIENCE_ROWS } from "@/lib/experiences";
import type { ListKind } from "@/lib/ownerLists";
import { DEFAULT_CATEGORY_ROWS } from "@/lib/spending";

const STARTING = { spend: DEFAULT_CATEGORY_ROWS, status: DEFAULT_STATUS_ROWS, experience: DEFAULT_EXPERIENCE_ROWS };
const PREFIX = { spend: "cat", status: "status", experience: "exp" };

/** One of the owner's lists as the migrations seed it, as table rows for fake databases. */
export const ownerListRows = (kind: ListKind) =>
  STARTING[kind].map((c, i) => ({ id: `${PREFIX[kind]}-${c.key ?? c.name}`, name: c.name, key: c.key, position: i + 1, deleted_at: null as string | null }));
