// Settings > Account: everyone can sign out; Delete account waits until it's known this isn't the owner.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ rpc: () => new Promise(() => {}) }) }));

import { AccountSection } from "@/components/AccountSection";

describe("Settings > Account", () => {
  it("shows Sign out before is_owner() answers, and no Delete account yet", () => {
    const html = renderToStaticMarkup(createElement(AccountSection));
    expect(html).toContain("Sign out");
    expect(html).not.toContain("Delete account");
  });
});
