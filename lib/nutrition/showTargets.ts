/**
 * Whether Food log shows targets (target, meter, left/over) or the totals alone. `targets_for`
 * always returns numbers, the settings defaults (2000 kcal / 150 g) for someone who never chose
 * any, so the screen asks whether the user has a phase with a calorie target: Settings > Targets
 * and the Weight screen's phases are the only ways to set one, and both write a phase. A
 * nutrition preference (4D/4E) belongs here when it ships. Null is not known yet.
 */
export function showTargets(targetsSet: boolean | null): boolean {
  return targetsSet === true;
}
