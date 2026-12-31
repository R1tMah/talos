/** The sessionStorage key that keeps one season's recap, for one end date, from opening twice in a visit. */
export const recapShownKey = (seasonId: string, endsOn: string) => `talos.recapShown.${seasonId}.${endsOn}`;
