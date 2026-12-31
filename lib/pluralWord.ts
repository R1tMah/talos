/** Only the word that agrees with `n`, for a unit shown beside a number drawn on its own. */
export const pluralWord = (n: unknown, one: string, many: string) => (n === 1 ? one : many);
