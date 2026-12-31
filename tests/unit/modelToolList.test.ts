// What the model is sent, byte for byte: every tool's name, description and schema, in order.
// The list is part of the cached request prefix, so moving code around must not change it.
// Update the snapshot (npx vitest run -u) only when a tool is meant to change.

import { expect, test } from "vitest";
import { MODEL_TOOLS, TOOLS } from "@/lib/agent/tools";

test("the model's tool list is unchanged", () => {
  expect(JSON.stringify(MODEL_TOOLS, null, 2)).toMatchSnapshot();
});

test("the registry holds the same tools, in order, with the same cards and hooks", () => {
  const registry = Object.entries(TOOLS).map(([key, t]) => ({
    key, name: t.name, display: t.display, confirm: t.confirm, offered: !!t.definition, check: !!t.check, fill: !!t.fill,
  }));
  expect(JSON.stringify(registry, null, 2)).toMatchSnapshot();
});
