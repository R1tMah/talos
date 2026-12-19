"use client";

import { useContext } from "react";
import { GroupHostContext } from "./GroupHostContext";

/** Whether this screen is shown inside a custom group's page rather than on its own page. */
export const useInGroup = () => Boolean(useContext(GroupHostContext));
