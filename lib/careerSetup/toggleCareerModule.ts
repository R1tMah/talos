import type { CareerSetup } from "./CareerSetup";

/** Taps a module. Applications can't be left out. */
export function toggleCareerModule(setup: CareerSetup, key: string): CareerSetup {
  if (key === "applications") return setup;
  const modules = setup.modules.includes(key) ? setup.modules.filter((m) => m !== key) : [...setup.modules, key];
  return { ...setup, modules };
}
