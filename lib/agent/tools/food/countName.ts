import { g } from "../g";

export const countName = (servings: number, name: string) => (servings === 1 ? name : `${g(servings)}× ${name}`);
