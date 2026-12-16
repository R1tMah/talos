import { expect, it, vi } from "vitest";
import StartPage from "@/app/page";

vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(url); } }));

it("opens Home by default", async () => {
  await expect(StartPage({ searchParams: Promise.resolve({}) })).rejects.toThrow(/^\/tabs$/);
});

it("opens legacy logging links in Chat without interpreting message characters as URL parameters", async () => {
  await expect(StartPage({ searchParams: Promise.resolve({ say: "x & y" }) })).rejects.toThrow(/^\/chat\?say=x%20%26%20y$/);
});
