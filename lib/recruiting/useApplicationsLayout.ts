"use client";

import { useEffect, useState } from "react";

export type ApplicationsLayout = "list" | "pipeline";

const KEY = "talos.applications.layout";

/** List or Pipeline, remembered on this device. List until the stored choice is read. */
export function useApplicationsLayout(): [ApplicationsLayout, (l: ApplicationsLayout) => void] {
  const [layout, setLayout] = useState<ApplicationsLayout>("list");
  useEffect(() => {
    try {
      if (localStorage.getItem(KEY) === "pipeline") setLayout("pipeline");
    } catch {
      // Storage blocked (private mode): stay on List.
    }
  }, []);
  const choose = (l: ApplicationsLayout) => {
    setLayout(l);
    try {
      localStorage.setItem(KEY, l);
    } catch {
      // Not remembered, still switched.
    }
  };
  return [layout, choose];
}
