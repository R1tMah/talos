// Preparation, Contacts and Resume have archive switches of their own (9H). Their cards used to
// show exactly while Applications did; 20261225180100 archives all three for an account with
// Applications archived, so no existing account's Home changes.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CHAT_TABS, ARCHIVABLE } from "../../lib/tabs";
import { GROUPABLE_CARDS, groupableCard } from "../../lib/groupableCards";
import { groupCardShown } from "../../lib/groupCardShown";
import { prepToolsOn } from "../../lib/prep/prepToolsOn";
import { SPECIALIST_TABS } from "../../lib/SPECIALIST_TABS";
import { tabCards } from "../../lib/tabCards";
import { TAB_SECTIONS } from "../../lib/tabSections";
import { visibleChatTabs } from "../../lib/visibleChatTabs";
import { withoutUnknownTab } from "../../lib/withoutUnknownTab";
import { EXPORTS } from "../../lib/exports";

const MODULES = ["prep", "contacts", "resume"] as const;
const CARDS = GROUPABLE_CARDS.map((c) => c.id as string);

/** What 20261225180100_career_modules_keep_hidden does to one account's archived_tabs. */
const keepHidden = (archived: string[]) =>
  archived.includes("applications") ? [...new Set([...archived, ...MODULES])].sort() : archived;

/** The rule before the switches: the three cards showed exactly while Applications did. */
const shownBefore = (card: string, archived: ReadonlySet<string>, owner: boolean) =>
  (MODULES as readonly string[]).includes(card) ? groupCardShown("applications", archived, owner) : groupCardShown(card, archived, owner);

describe("the three switches", () => {
  it("are archivable tabs named after their card and route", () => {
    for (const key of MODULES) {
      const tab = ARCHIVABLE.find((t) => t.key === key);
      expect(tab?.href, key).toBe(groupableCard(key)?.href);
      expect(tabCards(key), key).toEqual([key]);
    }
  });

  it("sit in the pickers' Recruiting section, and nowhere in Chat", () => {
    expect(TAB_SECTIONS.find((s) => s.title === "Recruiting")?.keys).toEqual(expect.arrayContaining([...MODULES]));
    for (const key of MODULES) expect(CHAT_TABS.map((t) => t.key as string), key).not.toContain(key);
    const chips = visibleChatTabs({ archived: new Set(), features: null, owner: true }).map((t) => t.key as string);
    for (const key of MODULES) expect(chips, key).not.toContain(key);
  });

  it("each hides only its own card, and Applications off hides none of them", () => {
    for (const key of MODULES) {
      // Preparation's card also stays while any of its sections' tools is on.
      expect(groupCardShown(key, new Set([key, ...(key === "prep" ? SPECIALIST_TABS : [])]), false), key).toBe(false);
      expect(groupCardShown(key, new Set(["applications"]), false), key).toBe(true);
      for (const other of MODULES.filter((m) => m !== key)) expect(groupCardShown(other, new Set([key]), false), other).toBe(true);
    }
  });

  it("each screen has the Hide button and the hidden bar, like every other tracker's", () => {
    const root = new URL("../../", import.meta.url).pathname;
    const screens = { prep: "components/prep/PrepScreen.tsx", contacts: "components/contacts/ContactsScreen.tsx", resume: "components/resume/ResumePage.tsx" };
    for (const [key, file] of Object.entries(screens)) {
      const src = readFileSync(`${root}${file}`, "utf8");
      // Preparation's take the tools hidden and restored with it.
      expect(src, key).toMatch(new RegExp(`<ArchiveButton tab="${key}"( also=\\{\\w+\\})? />`));
      expect(src, key).toMatch(new RegExp(`<ArchivedBar tab="${key}"( also=\\{[^}]+\\})? />`));
    }
  });

  it("grey out their exports in Settings > Export when archived", () => {
    expect(EXPORTS.find((e) => e.key === "prep")?.archive).toBe("prep");
    expect(EXPORTS.find((e) => e.key === "contacts")?.archive).toBe("contacts");
  });
});

describe("an existing account", () => {
  // Every archive an account could have had before: each subset of the switches that matter here.
  const before = ["applications", "callbacks", "leetcode", "personal", "weight", "chess"];
  const archives = Array.from({ length: 1 << before.length }, (_, mask) => before.filter((_, i) => mask & (1 << i)));

  it("sees the same Home after the migration as before it, for every archive", () => {
    for (const owner of [false, true]) {
      for (const archived of archives) {
        const after = new Set(keepHidden(archived));
        // Since Preparation became the hub, its card also shows while LeetCode or a mock tracker is on.
        const expected = (card: string) => shownBefore(card, new Set(archived), owner) || (card === "prep" && prepToolsOn(after, owner).length > 0);
        for (const card of CARDS) expect(groupCardShown(card, after, owner), `${card} with ${archived.join(",")}`).toBe(expected(card));
      }
    }
  });

  it("with Applications on keeps all three on, with no new keys", () => {
    expect(keepHidden(["callbacks"])).toEqual(["callbacks"]);
    for (const key of MODULES) expect(groupCardShown(key, new Set(["callbacks"]), false)).toBe(true);
  });
});

describe("saving a layout on a database without the migration", () => {
  const args = { p_card_ids: [], p_groups: [], p_removed_group_ids: [], p_home_cards: null, p_archive: ["weight", "prep", "contacts"], p_unarchive: ["resume", "runs"] };

  it("drops the one switch it refused and keeps the rest", () => {
    expect(withoutUnknownTab(args, "could not archive prep: invalid")).toEqual({ ...args, p_archive: ["weight", "contacts"] });
    expect(withoutUnknownTab(args, "could not restore resume: invalid")).toEqual({ ...args, p_unarchive: ["runs"] });
  });

  it("gives up on any other error, and on a switch it didn't send", () => {
    expect(withoutUnknownTab(args, "could not restore behavioral: refused")).toBeNull();
    expect(withoutUnknownTab(args, "could not archive chess: invalid")).toBeNull();
    expect(withoutUnknownTab(args, "no home cards row")).toBeNull();
    expect(withoutUnknownTab(args, undefined)).toBeNull();
  });
});
