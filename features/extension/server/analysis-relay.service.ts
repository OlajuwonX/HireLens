import "server-only";

import { readStoredIntelligence } from "@/features/analyses/server/analysis.mapper";
import { findAnalysisForApplication, listCorrectionsForAnalysis } from "@/features/analyses/server/analysis.repository";
import { describePreviousPass } from "@/features/analyses/server/analysis.service";
import { toJobPostingInput } from "@/features/analyses/server/job-input";
import { findApplicationRowForUser, type ApplicationRow } from "@/features/applications/server/application.repository";
import { findFileAssetById } from "@/features/files/server/file-asset.repository";
import { getOwnedResumeVersion } from "@/features/resumes/server/resume-version.service";
import type { WorkerIdentity } from "@/features/worker/server/worker-auth";
import { buildRelayAnalysisPrompt } from "@/lib/ai/prompts/relay-analysis";
import { createRelayProvider } from "@/lib/ai/providers/relay-provider";
import { extractSourceEvidence, formatSourceEvidence } from "@/lib/ai/source-evidence";
import { readResumeText } from "@/lib/pdf/extract-text";
import { getStorageProvider } from "@/lib/storage/provider";
import type { BoostStep } from "../match";
import { boostApplication, currentBoostStep, type BoostResult } from "./boost.service";

export type RelayPrompt =
  | { ok: true; step: "analyze" | "refine"; system: string; prompt: string }
  | { ok: true; step: "done"; score: number | null }
  | { ok: false; message: string };

const NO_TEXT = "HireLens could not read the text of your resume. Upload a text-based PDF to use Claude.";

async function resumeText(userId: string, version: { extractedText: string | null; fileAssetId: string }) {
  if (version.extractedText?.trim()) {
    return version.extractedText;
  }

  const asset = await findFileAssetById({ userId, id: version.fileAssetId });

  if (!asset || asset.deletedAt) {
    return null;
  }

  try {
    return (await readResumeText(await getStorageProvider().readFile(asset.storageKey)))?.trim() || null;
  } catch {
    return null;
  }
}

async function refinementContext(userId: string, row: ApplicationRow, refine: boolean) {
  const analysisId = row.application.analysisId;
  const [previous, corrections] = await Promise.all([
    refine ? findAnalysisForApplication({ userId, applicationId: row.application.id }) : null,
    analysisId ? listCorrectionsForAnalysis({ userId, analysisId }) : [],
  ]);

  return {
    previousPass: describePreviousPass(previous ? readStoredIntelligence(previous) : null),
    priorCorrections: corrections.map((correction) => ({
      requirement: correction.requirement,
      markedIncorrect: correction.markedIncorrect,
      evidence: correction.evidence,
      notes: correction.notes,
    })),
  };
}

export async function buildRelayPrompt(worker: WorkerIdentity, publicId: string): Promise<RelayPrompt> {
  const userId = worker.userId;
  const row = await findApplicationRowForUser({ userId, publicId });

  if (!row) {
    return { ok: false, message: "That job is not in your HireLens account." };
  }

  const step = currentBoostStep(row);

  if (step === "done") {
    return { ok: true, step, score: row.matchScore };
  }

  const version = row.versionPublicId ? await getOwnedResumeVersion({ userId, versionPublicId: row.versionPublicId }) : null;

  if (!version) {
    return { ok: false, message: "Attach a resume to this job in HireLens first." };
  }

  const text = await resumeText(userId, version);

  if (!text) {
    return { ok: false, message: NO_TEXT };
  }

  const context = await refinementContext(userId, row, step === "refine");
  const { system, prompt } = buildRelayAnalysisPrompt({
    resume: { pdfBytes: new Uint8Array(), filename: "resume.pdf", text },
    sourceEvidence: formatSourceEvidence(extractSourceEvidence(text)),
    job: toJobPostingInput(row.job),
    ...context,
  });

  return { ok: true, step, system, prompt };
}

export function submitRelayAnswer(
  worker: WorkerIdentity,
  input: { applicationPublicId: string; step: BoostStep; text: string },
): Promise<BoostResult> {
  return boostApplication(worker, input.applicationPublicId, {
    runner: { provider: createRelayProvider(input.text), unmetered: true },
    expectedStep: input.step,
  });
}
