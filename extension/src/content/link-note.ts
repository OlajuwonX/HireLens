import type { FillData } from "../shared/types";

export function linkNote(fill: FillData): string[] {
  if (!fill.application) {
    return ["This job is not in HireLens, so your current resume was used. Select Improve resume on the job description first to tailor it."];
  }

  if (fill.linkedBy === "improve") {
    return [`Used the resume improved for ${fill.application.title} at ${fill.application.company}. If this form is for another job, replace it.`];
  }

  return [];
}
