import type { BankWrite } from "@/lib/resumeBankData";

/** What a write's outcome says, or null when it saved. */
export function bankProblem(res: BankWrite, existsText = "That's already in the bank."): string | null {
  switch (res.status) {
    case "saved":
      return null;
    case "exists":
      return existsText;
    case "invalid":
      return res.detail;
    case "not_found":
      return "It was removed. Reload the page.";
    default:
      return "Failed. Try again.";
  }
}
