import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { MaintenanceCalculator } from "@/components/MaintenanceCalculator";

it("shows a disabled Calculate and fill goals button before the user fills in the form", () => {
  const onResult = vi.fn();
  const html = renderToStaticMarkup(createElement(MaintenanceCalculator, { onResult }));
  expect(html).toMatch(/<button[^>]* disabled="">Calculate and fill goals<\/button>/);
  expect(onResult).not.toHaveBeenCalled();
});
