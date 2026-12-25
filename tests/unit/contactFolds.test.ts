import { describe, expect, it } from "vitest";
import { contactDetailsSummary } from "@/lib/contactFolds/contactDetailsSummary";
import { conversationsSummary } from "@/lib/contactFolds/conversationsSummary";
import { followUpFold } from "@/lib/contactFolds/followUpFold";
import { linkedJobsSummary } from "@/lib/contactFolds/linkedJobsSummary";

const none = { role: null, organization: null, email: null, phone: null, link: null };

describe("contact page folds' closed rows", () => {
  it("Details: role and organization, else the first way to reach them, else None added", () => {
    expect(contactDetailsSummary({ ...none, role: "Recruiter", organization: "Contoso" })).toBe("Recruiter · Contoso");
    expect(contactDetailsSummary({ ...none, organization: " Contoso " })).toBe("Contoso");
    expect(contactDetailsSummary({ ...none, role: " ", phone: "555-0100", link: "x.example" })).toBe("555-0100");
    expect(contactDetailsSummary(none)).toBe("None added");
  });

  it("Follow-up: words and when, open only when due today or overdue", () => {
    const today = "2026-12-24";
    expect(followUpFold(null, today)).toEqual({ summary: "None set", open: false });
    expect(followUpFold({ body: "\nEmail Ana\nabout Friday", due: "2026-12-30" }, today)).toEqual({ summary: "Email Ana · Due Dec 30", open: false });
    expect(followUpFold({ body: "Email Ana", due: today }, today)).toEqual({ summary: "Email Ana · Due today", open: true });
    expect(followUpFold({ body: "Email Ana", due: "2026-12-20" }, today)).toEqual({ summary: "Email Ana · Overdue, Dec 20", open: true });
    expect(followUpFold({ body: "Email Ana", due: null }, today)).toEqual({ summary: "Email Ana · No date", open: false });
  });

  it("Conversations: how many and the latest day, whatever the order", () => {
    expect(conversationsSummary([])).toBe("None logged");
    expect(conversationsSummary([{ occurredOn: "2026-11-02" }, { occurredOn: "2026-12-10" }])).toBe("2 logged · last Dec 10");
  });

  it("Jobs: the first job and how many more", () => {
    expect(linkedJobsSummary([])).toBe("None linked");
    expect(linkedJobsSummary([{ role: "Charge Nurse", organization: "Northwind" }])).toBe("Charge Nurse, Northwind");
    expect(linkedJobsSummary([{ role: "", organization: "Northwind" }, { role: "x", organization: "y" }, { role: "z", organization: "w" }])).toBe("Northwind +2");
  });
});
