"use client";

import { createContext } from "react";

/** The group owns the header while its active tracker is embedded. */
export const GroupHostContext = createContext<{ menu: HTMLDivElement | null } | null>(null);
