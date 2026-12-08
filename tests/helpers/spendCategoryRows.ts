import { ownerListRows } from "./ownerListRows";

/** spend_categories as the migration seeds it, for fake databases. */
export const spendCategoryRows = () => ownerListRows("spend");
