// Logging food from a label photo: the pure pieces (reply check, servings math, serving
// split, downscale size) and /api/nutrition/label with the session and the model faked.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkLabelReply } from "@/lib/labelScan/labelReading";
import { downscaleSize } from "@/lib/labelScan/downscaleSize";
import { servingTotals } from "@/lib/labelScan/servingTotals";
import { splitServing } from "@/lib/labelScan/splitServing";
import { POST } from "@/app/api/nutrition/label/route";
import { model } from "../helpers/model";

vi.mock("@anthropic-ai/sdk", async () => (await import("../helpers/model")).sdkMock);
const usage = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[] }));
vi.mock("@/lib/agent/server", async () => {
  const { fakeDb } = await import("../helpers/fakeDb");
  return { userDb: async () => fakeDb({ tables: { api_usage: usage.rows } }).db };
});

const good = { is_label: true, name: "Peanut bar", serving_size: "1 bar (68 g)", calories: 250, protein_g: 12 };

describe("checkLabelReply", () => {
  it("takes a full reading as is", () => {
    expect(checkLabelReply(good)).toEqual({ ok: true, reading: { name: "Peanut bar", serving_size: "1 bar (68 g)", calories: 250, protein_g: 12 } });
  });

  it("coerces number strings, with or without the label's unit", () => {
    const r = checkLabelReply({ ...good, calories: " 210 ", protein_g: "7.5g" });
    expect(r).toMatchObject({ ok: true, reading: { calories: 210, protein_g: 7.5 } });
  });

  it("rounds to what the food log stores: whole calories, protein to a tenth", () => {
    expect(checkLabelReply({ ...good, calories: 199.6, protein_g: 3.04 })).toMatchObject({ reading: { calories: 200, protein_g: 3 } });
  });

  it("rejects missing, negative or non-numeric values", () => {
    for (const bad of [
      { ...good, calories: null }, { ...good, protein_g: undefined }, { ...good, calories: -5 },
      { ...good, protein_g: "-1" }, { ...good, calories: "about 200" }, { ...good, protein_g: Number.NaN },
    ]) expect(checkLabelReply(bad)).toEqual({ ok: false, reason: "malformed" });
  });

  it("tells 'not a label' apart from a reply that isn't the shape at all", () => {
    expect(checkLabelReply({ is_label: false, name: "", serving_size: "", calories: null, protein_g: null })).toEqual({ ok: false, reason: "not_label" });
    for (const bad of [null, "text", [good], { ...good, is_label: "yes" }]) expect(checkLabelReply(bad)).toEqual({ ok: false, reason: "malformed" });
  });

  it("fills an empty serving size and trims the name, which may stay empty", () => {
    expect(checkLabelReply({ ...good, name: "  ", serving_size: "" })).toMatchObject({ reading: { name: "", serving_size: "1 serving" } });
  });
});

describe("servingTotals", () => {
  it("multiplies per serving by servings, including halves", () => {
    expect(servingTotals({ calories: 250, protein_g: 12 }, 1.5)).toEqual({ calories: 375, protein_g: 18 });
    expect(servingTotals({ calories: 250, protein_g: 12 }, 0.5)).toEqual({ calories: 125, protein_g: 6 });
  });

  it("rounds like the database: whole calories, protein to a tenth", () => {
    expect(servingTotals({ calories: 115, protein_g: 3.3 }, 1.5)).toEqual({ calories: 173, protein_g: 5 });
    expect(servingTotals({ calories: 90, protein_g: 2.25 }, 3)).toEqual({ calories: 270, protein_g: 6.8 });
  });
});

describe("splitServing", () => {
  it("splits the leading amount from the unit", () => {
    expect(splitServing("1 bar (68 g)")).toEqual({ amount: 1, unit: "bar (68 g)" });
    expect(splitServing("2/3 cup (55g)")).toEqual({ amount: 0.67, unit: "cup (55g)" });
    expect(splitServing("1 1/2 cups")).toEqual({ amount: 1.5, unit: "cups" });
    expect(splitServing("28.5 g")).toEqual({ amount: 28.5, unit: "g" });
  });

  it("is one of the whole text when there's no leading amount", () => {
    expect(splitServing("about 15 chips")).toEqual({ amount: 1, unit: "about 15 chips" });
    expect(splitServing("")).toEqual({ amount: 1, unit: "serving" });
    expect(splitServing("30")).toEqual({ amount: 30, unit: "serving" });
  });
});

describe("downscaleSize", () => {
  it("brings the longest side down to 1200, keeping the shape", () => {
    expect(downscaleSize(4032, 3024)).toEqual({ width: 1200, height: 900 });
    expect(downscaleSize(3024, 4032)).toEqual({ width: 900, height: 1200 });
  });

  it("never enlarges a small photo", () => {
    expect(downscaleSize(800, 600)).toEqual({ width: 800, height: 600 });
    expect(downscaleSize(1200, 50)).toEqual({ width: 1200, height: 50 });
  });
});

// ---- The route ----------------------------------------------------------------------------

const reply = (json: unknown, stop_reason = "end_turn") => ({
  stop_reason, model: "claude-haiku-5-5", usage: { input_tokens: 1, output_tokens: 1 },
  content: [{ type: "text", text: typeof json === "string" ? json : JSON.stringify(json) }],
});

async function scan(photo: Blob | null = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: "image/jpeg" })) {
  const form = new FormData();
  if (photo) form.set("photo", photo);
  return POST(new Request("http://localhost/api/nutrition/label", { method: "POST", body: form }));
}

describe("/api/nutrition/label", () => {
  beforeEach(() => {
    model.reset();
    usage.rows.length = 0;
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("returns a good label's per-serving values, sends the photo as an image, and logs usage", async () => {
    model.raw(reply(good) as never);
    const res = await scan();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "read", reading: { name: "Peanut bar", serving_size: "1 bar (68 g)", calories: 250, protein_g: 12 } });
    const req = model.requests[0] as { model: string; output_config: { format: { type: string } }; messages: { content: { type: string; source?: { media_type: string; data: string } }[] }[] };
    expect(req.model).toBe("claude-haiku-5-5");
    expect(req.output_config.format.type).toBe("json_schema");
    expect(req.messages[0].content[0]).toMatchObject({ type: "image", source: { media_type: "image/jpeg", data: "/9j/" } });
    expect(usage.rows).toMatchObject([{ model: "claude-haiku-5-5", input_tokens: 1, output_tokens: 1 }]);
  });

  it("says plainly when the photo isn't a label", async () => {
    model.raw(reply({ is_label: false, name: "", serving_size: "", calories: null, protein_g: null }) as never);
    const res = await scan();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "unreadable" });
  });

  it("treats a malformed reply as unreadable, never as a reading", async () => {
    for (const bad of [reply("Calories: 250, protein 12 g"), reply({ ...good, calories: -1 }), reply(good, "max_tokens")]) {
      model.raw(bad as never);
      const res = await scan();
      expect(res.status).toBe(502);
      expect(await res.json()).toEqual({ status: "unreadable" });
    }
  });

  it("refuses a missing or non-image upload without calling the model", async () => {
    expect((await scan(null)).status).toBe(400);
    expect((await scan(new Blob(["hi"], { type: "text/plain" }))).status).toBe(415);
    expect(model.requests).toHaveLength(0);
  });
});
