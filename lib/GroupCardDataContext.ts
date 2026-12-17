"use client";

import { createContext } from "react";
import type { GroupCardData } from "./GroupCardData";

/** Home's card data, for the group sheet's preview and its list of trackers. Null where none was given. */
export const GroupCardDataContext = createContext<GroupCardData | null>(null);
