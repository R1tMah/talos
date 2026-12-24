"use client";

import { createContext } from "react";
import type { BaseTag } from "@/lib/resumeBaseTags";

/** The live bases' tags (lib/resumeBaseTags), for the tag toggles and chips under it. */
export const BaseTagsContext = createContext<BaseTag[]>([]);
