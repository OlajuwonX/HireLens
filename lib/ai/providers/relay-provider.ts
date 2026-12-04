import type { AIProviderResult, ApplicationIntelligenceProvider } from "../types";

const NOT_RELAYED = "Only the application analysis can be relayed from the Claude helper.";

export function createRelayProvider(rawResponse: string, model = "claude-code"): ApplicationIntelligenceProvider {
  const result: AIProviderResult = { provider: "claude", model, rawResponse, durationMs: 0 };
  const refuse = async (): Promise<AIProviderResult> => {
    throw new Error(NOT_RELAYED);
  };

  return {
    analyzeApplication: async () => result,
    extractJobPosting: refuse,
    generateInterviewPool: refuse,
    reviewResume: refuse,
    matchJobs: refuse,
    prepareInterview: refuse,
    answerForm: refuse,
  };
}
