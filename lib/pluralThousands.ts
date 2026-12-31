/** plural with the count grouped in thousands ("1,204 weigh-ins"), for counts that can run large. */
export const pluralThousands = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
