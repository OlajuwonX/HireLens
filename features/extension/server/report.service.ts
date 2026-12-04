import "server-only";

import { findApplicationRowForUser } from "@/features/applications/server/application.repository";
import { openHref } from "@/features/applications/step-through";
import { loadIntelligence } from "@/features/worker/server/task-payload";
import type { WorkerIdentity } from "@/features/worker/server/worker-auth";
import { requiredGaps, topReasons, type ImproveReason } from "../report";

export type ImproveReport = {
  applicationPublicId: string;
  title: string;
  company: string;
  analyzed: boolean;
  score: number | null;
  gaps: string[];
  reasons: ImproveReason[];
  tailored: boolean;
  resumePath: string;
  coverLetterPath: string | null;
  openPath: string;
};

export type ReportResult = { ok: true; report: ImproveReport } | { ok: false; message: string };

export async function buildImproveReport(worker: WorkerIdentity, publicId: string): Promise<ReportResult> {
  const row = await findApplicationRowForUser({ userId: worker.userId, publicId });

  if (!row) {
    return { ok: false, message: "That job is not in your HireLens account." };
  }

  const analyzed = Boolean(row.application.analysisId);
  const intelligence = analyzed ? await loadIntelligence({ userId: worker.userId, applicationId: row.application.id }) : null;

  return {
    ok: true,
    report: {
      applicationPublicId: publicId,
      title: row.job.title,
      company: row.job.company,
      analyzed,
      score: analyzed ? row.matchScore : null,
      gaps: requiredGaps(intelligence),
      reasons: topReasons(intelligence),
      tailored: Boolean(intelligence && intelligence.improvedResume.experience.length > 0),
      resumePath: `/api/extension/resume?application=${publicId}`,
      coverLetterPath: intelligence?.coverLetter ? `/api/extension/cover-letter?application=${publicId}` : null,
      openPath: openHref("", publicId),
    },
  };
}
