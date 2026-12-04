import { beforeEach, describe, expect, it, vi } from "vitest";
import { requiredGaps, topReasons } from "@/features/extension/report";

const mocks = vi.hoisted(() => ({ findApplicationRowForUser: vi.fn(), loadIntelligence: vi.fn() }));

vi.mock("@/features/applications/server/application.repository", () => ({
  findApplicationRowForUser: mocks.findApplicationRowForUser,
}));
vi.mock("@/features/worker/server/task-payload", () => ({ loadIntelligence: mocks.loadIntelligence }));

const { buildImproveReport } = await import("@/features/extension/server/report.service");

const worker = { userId: "user-1", workerId: "w-1" };
const row = (analyzed: boolean) => ({
  application: { id: "a-1", publicId: "app-1", analysisId: analyzed ? "an-1" : null },
  job: { title: "Engineer", company: "Acme" },
  matchScore: analyzed ? 88 : null,
});
const intelligence = {
  requirementMatches: [
    { requirement: "Kubernetes", status: "MISSING", importance: "REQUIRED" },
    { requirement: "Go", status: "MISSING", importance: "PREFERRED" },
    { requirement: "React", status: "STRONG", importance: "REQUIRED" },
  ],
  recommendations: [
    { priority: "LOW", problem: "Low", recommendedAction: "Do low" },
    { priority: "HIGH", problem: "High", recommendedAction: "Do high" },
    { priority: "MEDIUM", problem: "Medium", recommendedAction: "Do medium" },
    { priority: "HIGH", problem: "High two", recommendedAction: "Do high two" },
  ],
  improvedResume: { experience: [{}] },
  coverLetter: "Dear team",
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.loadIntelligence.mockResolvedValue(intelligence);
});

describe("report helpers", () => {
  it("keeps only missing required gaps", () => {
    expect(requiredGaps(intelligence as never)).toEqual(["Kubernetes"]);
    expect(requiredGaps(null)).toEqual([]);
  });

  it("orders reasons by priority and keeps three", () => {
    expect(topReasons(intelligence as never).map((reason) => reason.problem)).toEqual(["High", "High two", "Medium"]);
    expect(topReasons(null)).toEqual([]);
  });
});

describe("buildImproveReport", () => {
  it("reports the score, gaps, reasons and download paths", async () => {
    mocks.findApplicationRowForUser.mockResolvedValue(row(true));

    expect(await buildImproveReport(worker, "app-1")).toEqual({
      ok: true,
      report: {
        applicationPublicId: "app-1",
        title: "Engineer",
        company: "Acme",
        analyzed: true,
        score: 88,
        gaps: ["Kubernetes"],
        reasons: [
          { problem: "High", action: "Do high" },
          { problem: "High two", action: "Do high two" },
          { problem: "Medium", action: "Do medium" },
        ],
        tailored: true,
        resumePath: "/api/extension/resume?application=app-1",
        coverLetterPath: "/api/extension/cover-letter?application=app-1",
        openPath: "/dashboard/jobs?open=app-1",
      },
    });
  });

  it("reports an unanalyzed job without loading the analysis", async () => {
    mocks.findApplicationRowForUser.mockResolvedValue(row(false));

    const result = await buildImproveReport(worker, "app-1");

    expect(result).toMatchObject({ ok: true, report: { analyzed: false, score: null, gaps: [], tailored: false, coverLetterPath: null } });
    expect(mocks.loadIntelligence).not.toHaveBeenCalled();
  });

  it("refuses a job outside the account", async () => {
    mocks.findApplicationRowForUser.mockResolvedValue(null);

    expect(await buildImproveReport(worker, "app-1")).toEqual({ ok: false, message: "That job is not in your HireLens account." });
  });
});
