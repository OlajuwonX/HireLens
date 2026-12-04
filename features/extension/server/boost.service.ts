import "server-only";

import {
  findApplicationRowForUser,
  promoteSavedApplication,
  type ApplicationRow,
} from "@/features/applications/server/application.repository";
import {
  analyzeOwnedApplication,
  ensureApplicationAnalysis,
  type AnalysisRunner,
} from "@/features/applications/server/application.service";
import { loadIntelligence } from "@/features/worker/server/task-payload";
import type { WorkerIdentity } from "@/features/worker/server/worker-auth";
import { boostFinished, nextBoostStep, type BoostStep } from "../match";

const GAP_LIMIT = 5;

export type BoostResult =
  | { ok: true; score: number | null; previousScore: number | null; finished: boolean; gaps: string[] }
  | { ok: false; limited: boolean; message: string };

type StepOutcome = { ok: true; stuck: boolean } | { ok: false; limited: boolean; message: string };

const isAnalyzed = (row: ApplicationRow) => Boolean(row.application.analysisId && row.analysisPublicId);

async function analyzeFirst(userId: string, publicId: string, runner?: AnalysisRunner): Promise<StepOutcome> {
  const result = await ensureApplicationAnalysis({ userId, publicId, runner });

  return result.ok ? { ok: true, stuck: false } : result;
}

async function refine(userId: string, row: ApplicationRow, runner?: AnalysisRunner): Promise<StepOutcome> {
  if (row.application.saveOnly) {
    await promoteSavedApplication({ userId, applicationId: row.application.id });
  }

  const result = await analyzeOwnedApplication({ userId, publicId: row.application.publicId, runner });

  if (!result.ok) {
    return { ok: false, limited: result.error === "LIMIT_REACHED", message: result.message };
  }

  return { ok: true, stuck: result.value.optimization === "ALREADY_OPTIMIZED" || result.value.optimization === "KEPT_PREVIOUS" };
}

async function loadGaps(userId: string, applicationId: string) {
  const intelligence = await loadIntelligence({ userId, applicationId });

  return (intelligence?.requirementMatches ?? [])
    .filter((match) => match.status === "MISSING" && match.importance === "REQUIRED")
    .map((match) => match.requirement)
    .slice(0, GAP_LIMIT);
}

export const STEP_CHANGED = "This job changed while Claude was working. Select Improve resume again.";

export function currentBoostStep(row: ApplicationRow) {
  return nextBoostStep({ analyzed: isAnalyzed(row), score: row.matchScore });
}

export async function boostApplication(
  worker: WorkerIdentity,
  publicId: string,
  options: { runner?: AnalysisRunner; expectedStep?: BoostStep } = {},
): Promise<BoostResult> {
  const userId = worker.userId;
  const row = await findApplicationRowForUser({ userId, publicId });

  if (!row) {
    return { ok: false, limited: false, message: "That job is not in your HireLens account." };
  }

  const previousScore = isAnalyzed(row) ? row.matchScore : null;
  const step = currentBoostStep(row);

  if (options.expectedStep && options.expectedStep !== step) {
    return { ok: false, limited: false, message: STEP_CHANGED };
  }

  const outcome: StepOutcome =
    step === "done"
      ? { ok: true, stuck: true }
      : step === "analyze"
        ? await analyzeFirst(userId, publicId, options.runner)
        : await refine(userId, row, options.runner);

  if (!outcome.ok) {
    return outcome;
  }

  const after = step === "done" ? row : await findApplicationRowForUser({ userId, publicId });
  const score = after?.matchScore ?? null;

  return {
    ok: true,
    score,
    previousScore,
    finished: boostFinished({ score, previous: previousScore, stuck: outcome.stuck }),
    gaps: after ? await loadGaps(userId, after.application.id) : [],
  };
}
