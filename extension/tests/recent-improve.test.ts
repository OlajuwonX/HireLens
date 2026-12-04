import { describe, expect, it } from "vitest";
import { recentImproveFor } from "../src/background/recent-improve";
import type { ImproveState } from "../src/shared/types";

const now = 1_000_000_000;
const done = (overrides: Partial<Extract<ImproveState, { status: "done" }>> = {}): ImproveState => ({
  status: "done",
  report: {
    applicationPublicId: "app-1",
    title: "Engineer",
    company: "Walrus",
    analyzed: true,
    score: 88,
    gaps: [],
    reasons: [],
    tailored: true,
    resumePath: "",
    coverLetterPath: null,
    openPath: "",
  },
  before: 70,
  notes: [],
  pageUrl: "https://jobs.ashbyhq.com/walrus/1",
  finishedAt: now - 60_000,
  ...overrides,
});

describe("recentImproveFor", () => {
  it("uses the last Improve job on the same site", () => {
    expect(recentImproveFor(done(), { url: "https://jobs.ashbyhq.com/walrus/1/application", text: "" }, now)).toBe("app-1");
  });

  it("uses it on another site when the form names the company", () => {
    expect(recentImproveFor(done(), { url: "https://boards.greenhouse.io/x/9", text: "Apply to WALRUS today" }, now)).toBe("app-1");
  });

  it("ignores it for an unrelated form", () => {
    expect(recentImproveFor(done(), { url: "https://careers.globex.test/apply", text: "Globex application" }, now)).toBeUndefined();
  });

  it("ignores runs that are old, unfinished or failed", () => {
    const page = { url: "https://jobs.ashbyhq.com/walrus/1", text: "" };

    expect(recentImproveFor(done({ finishedAt: now - 4 * 60 * 60 * 1000 }), page, now)).toBeUndefined();
    expect(recentImproveFor({ status: "running", step: "", startedAt: now }, page, now)).toBeUndefined();
    expect(recentImproveFor({ status: "failed", message: "", finishedAt: now }, page, now)).toBeUndefined();
    expect(recentImproveFor(null, page, now)).toBeUndefined();
  });
});
