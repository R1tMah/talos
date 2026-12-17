import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { StatCard } from "@/components/StatCard";
import { SwipeNav } from "@/components/SwipeNav";

const prefetch = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => "/chat",
  useRouter: () => ({ prefetch }),
}));
vi.mock("@/components/useNavItems", () => ({
  useNavItems: () => ["/tabs", "/chat", "/watch"].map(href => ({ href })),
}));
vi.mock("@/lib/flags", () => ({ FLAGS: { automaticRequests: true } }));
vi.mock("react", async original => ({
  ...await original<typeof import("react")>(),
  useEffect: (effect: () => void) => effect(),
}));
const link = vi.fn((_props: unknown) => null);
vi.mock("next/link", () => ({ default: (props: unknown) => link(props) }));

afterEach(() => vi.unstubAllGlobals());

it("renders a dashboard link without requesting its route in advance", () => {
  renderToStaticMarkup(createElement(StatCard, { title: "Chess", value: "Open", href: "/tabs/chess" }));
  expect(link).toHaveBeenCalledWith(expect.objectContaining({ href: "/tabs/chess", prefetch: false }));
});

it("mounting swipe gestures does not load either neighboring route", () => {
  const doc = new EventTarget();
  const listen = vi.spyOn(doc, "addEventListener");
  vi.stubGlobal("document", doc);
  renderToStaticMarkup(createElement(SwipeNav));
  expect(listen).toHaveBeenCalledWith("touchstart", expect.any(Function), { passive: true });
  expect(prefetch).not.toHaveBeenCalled();
});
