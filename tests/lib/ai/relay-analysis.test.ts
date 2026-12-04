import { describe, expect, it } from "vitest";
import { normalizeJsonModelOutput } from "@/lib/ai/normalize";
import { buildRelayAnalysisPrompt } from "@/lib/ai/prompts/relay-analysis";
import { createRelayProvider } from "@/lib/ai/providers/relay-provider";
import { z } from "zod";

const input = {
  resume: { pdfBytes: new Uint8Array(), filename: "resume.pdf", text: "Ada Lovelace. Built React apps for 6 years." },
  sourceEvidence: "<source_evidence>React</source_evidence>",
  job: {
    title: "Senior Frontend Engineer",
    company: "Raydar",
    location: null,
    workArrangement: "REMOTE",
    employmentType: "FULL_TIME",
    deadline: null,
    source: null,
    sourceUrl: null,
    description: "Build the web app.",
    requirements: null,
  },
  priorCorrections: [],
  previousPass: null,
};

describe("buildRelayAnalysisPrompt", () => {
  it("sends the resume as text with the job, and asks for JSON in the app's shape", () => {
    const { system, prompt } = buildRelayAnalysisPrompt(input);

    expect(prompt).toContain("<resume_text>\nAda Lovelace.");
    expect(prompt).toContain("Company: Raydar");
    expect(prompt).toContain("<source_evidence>");
    expect(system).toContain("Reply with exactly one JSON object");
    expect(system).toContain('"scoring"');
  });

  it("includes the previous pass when refining", () => {
    const { prompt } = buildRelayAnalysisPrompt({
      ...input,
      previousPass: { improvedResume: "Better resume", professionalSummary: "", unresolvedRequirements: ["GraphQL"], unresolvedKeywords: [] },
    });

    expect(prompt).toContain("<previous_optimized_resume>");
    expect(prompt).toContain("- GraphQL");
  });
});

describe("createRelayProvider", () => {
  it("hands back Claude's reply as the analysis and refuses everything else", async () => {
    const provider = createRelayProvider('```json\n{"a":1}\n```');
    const result = await provider.analyzeApplication(input);

    expect(result.provider).toBe("claude");
    expect(normalizeJsonModelOutput(result.rawResponse, z.object({ a: z.number() }))).toEqual({ a: 1 });
    await expect(provider.answerForm({ content: "x" })).rejects.toThrow();
  });
});
