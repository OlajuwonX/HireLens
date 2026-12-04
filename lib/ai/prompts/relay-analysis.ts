import { z } from "zod";
import { applicationIntelligenceSchema } from "../schemas/application-intelligence.schema";
import type { ApplicationIntelligenceInput } from "../types";
import { createApplicationIntelligencePrompt, formatPreviousOptimization } from "./application-intelligence.prompt";
import { BASE_SYSTEM_PROMPT } from "./base-system.prompt";
import { describeJob } from "./job-posting";

export function jsonReplyInstruction(schema: z.ZodType) {
  return [
    "Reply with exactly one JSON object and nothing else: no prose, no Markdown, no code fence.",
    "The object must match this JSON Schema:",
    JSON.stringify(z.toJSONSchema(schema, { target: "draft-7", io: "output" })),
  ].join("\n");
}

export function buildRelayAnalysisPrompt(input: ApplicationIntelligenceInput) {
  const previousPass = formatPreviousOptimization(input.previousPass);
  const system = [
    BASE_SYSTEM_PROMPT,
    "",
    createApplicationIntelligencePrompt(input.priorCorrections, { refinement: previousPass !== null }),
    "",
    jsonReplyInstruction(applicationIntelligenceSchema),
  ].join("\n");
  const prompt = [
    ["<resume_text>", input.resume.text ?? "", "</resume_text>"].join("\n"),
    input.sourceEvidence ?? "",
    describeJob(input.job),
    previousPass ?? "",
  ]
    .filter(Boolean)
    .join("\n\n");

  return { system, prompt };
}
