"use client";

import { createContext } from "react";
import type { FitTarget } from "@/lib/bulletFit/fitTarget";
import type { TemplateRow } from "@/lib/resumeBankData";

/** The template a screen's bullets are estimated against; null shows no estimate. */
export const BulletFitContext = createContext<FitTarget<TemplateRow> | null>(null);
