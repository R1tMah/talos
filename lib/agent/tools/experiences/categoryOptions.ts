import { DEFAULT_EXPERIENCE_ROWS } from "@/lib/experiences";
import { liveNames } from "@/lib/ownerLists";
import type { Ctx } from "../Ctx";

export const categoryOptions = (ctx: Pick<Ctx, "experienceCategories">) => liveNames(ctx.experienceCategories ?? DEFAULT_EXPERIENCE_ROWS);
