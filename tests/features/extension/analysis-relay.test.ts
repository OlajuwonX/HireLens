import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findApplicationRowForUser: vi.fn(),
  getOwnedResumeVersion: vi.fn(),
  findAnalysisForApplication: vi.fn(),
  listCorrectionsForAnalysis: vi.fn(),
  findFileAssetById: vi.fn(),
  readResumeText: vi.fn(),
  readFile: vi.fn(),
  boostApplication: vi.fn(),
  currentBoostStep: vi.fn(),
}));

vi.mock("@/features/applications/server/application.repository", () => ({
  findApplicationRowForUser: mocks.findApplicationRowForUser,
}));
vi.mock("@/features/resumes/server/resume-version.service", () => ({ getOwnedResumeVersion: mocks.getOwnedResumeVersion }));
vi.mock("@/features/analyses/server/analysis.repository", () => ({
  findAnalysisForApplication: mocks.findAnalysisForApplication,
  listCorrectionsForAnalysis: mocks.listCorrectionsForAnalysis,
}));
vi.mock("@/features/analyses/server/analysis.service", () => ({ describePreviousPass: () => null }));
vi.mock("@/features/analyses/server/analysis.mapper", () => ({ readStoredIntelligence: () => null }));
vi.mock("@/features/files/server/file-asset.repository", () => ({ findFileAssetById: mocks.findFileAssetById }));
vi.mock("@/lib/pdf/extract-text", () => ({ readResumeText: mocks.readResumeText }));
vi.mock("@/lib/storage/provider", () => ({ getStorageProvider: () => ({ readFile: mocks.readFile }) }));
vi.mock("@/features/extension/server/boost.service", () => ({
  boostApplication: mocks.boostApplication,
  currentBoostStep: mocks.currentBoostStep,
}));

const { buildRelayPrompt, submitRelayAnswer } = await import("@/features/extension/server/analysis-relay.service");

const worker = { userId: "user-1", workerId: "w-1" };
const job = {
  title: "Senior Frontend Engineer",
  company: "Raydar",
  location: null,
  workArrangement: "REMOTE",
  employmentType: "FULL_TIME",
  deadlineAt: null,
  source: null,
  sourceUrl: null,
  description: "Build the web app.",
  requirements: null,
};
const row = { application: { id: "a-1", publicId: "app-1", analysisId: null }, versionPublicId: "v-1", matchScore: null, job };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.findApplicationRowForUser.mockResolvedValue(row);
  mocks.currentBoostStep.mockReturnValue("analyze");
  mocks.getOwnedResumeVersion.mockResolvedValue({ extractedText: "Ada Lovelace, React engineer.", fileAssetId: "f-1" });
  mocks.listCorrectionsForAnalysis.mockResolvedValue([]);
});

describe("buildRelayPrompt", () => {
  it("builds the analysis prompt from the saved resume text", async () => {
    const result = await buildRelayPrompt(worker, "app-1");

    expect(result).toMatchObject({ ok: true, step: "analyze" });
    expect(result.ok && result.step !== "done" && result.prompt).toContain("Ada Lovelace, React engineer.");
  });

  it("reads the PDF when no text was saved, and explains when that fails", async () => {
    mocks.getOwnedResumeVersion.mockResolvedValue({ extractedText: null, fileAssetId: "f-1" });
    mocks.findFileAssetById.mockResolvedValue({ storageKey: "k", deletedAt: null });
    mocks.readFile.mockResolvedValue(new Uint8Array([1]));
    mocks.readResumeText.mockResolvedValue("From the PDF");

    expect(await buildRelayPrompt(worker, "app-1")).toMatchObject({ ok: true, prompt: expect.stringContaining("From the PDF") });

    mocks.readResumeText.mockResolvedValue(null);

    expect(await buildRelayPrompt(worker, "app-1")).toMatchObject({ ok: false, message: expect.stringContaining("text-based PDF") });
  });

  it("says when nothing is left to do, with the current score", async () => {
    mocks.findApplicationRowForUser.mockResolvedValue({ ...row, matchScore: 91 });
    mocks.currentBoostStep.mockReturnValue("done");

    expect(await buildRelayPrompt(worker, "app-1")).toEqual({ ok: true, step: "done", score: 91 });
  });

  it("refuses jobs that are not the user's", async () => {
    mocks.findApplicationRowForUser.mockResolvedValue(null);

    expect(await buildRelayPrompt(worker, "app-1")).toMatchObject({ ok: false });
  });
});

describe("submitRelayAnswer", () => {
  it("runs the normal analysis with Claude's reply, unmetered, for the expected step", async () => {
    mocks.boostApplication.mockResolvedValue({ ok: true, score: 87, previousScore: null, finished: true, gaps: [] });

    await submitRelayAnswer(worker, { applicationPublicId: "app-1", step: "analyze", text: "{}" });

    const [, publicId, options] = mocks.boostApplication.mock.calls[0];

    expect(publicId).toBe("app-1");
    expect(options).toMatchObject({ expectedStep: "analyze", runner: { unmetered: true } });
    expect((await options.runner.provider.analyzeApplication({})).rawResponse).toBe("{}");
  });
});
