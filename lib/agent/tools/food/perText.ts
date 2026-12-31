import { g } from "../g";
import { num } from "../num";

export const perText = (amount: unknown, unit: unknown) => (num(amount) === 1 ? `per ${unit}` : `per ${g(amount)} ${unit}`);
