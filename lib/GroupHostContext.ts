"use client";

import { createContext } from "react";

/** True inside a custom group's page, where the group's strip is the header and the URL belongs to the group. */
export const GroupHostContext = createContext(false);
