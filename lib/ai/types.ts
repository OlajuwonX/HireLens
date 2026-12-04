export type AIProviderName = "gemini" | "claude" | "mock";

export type AIProviderResult = {
  provider: AIProviderName;
  model: string;
  rawResponse: unknown;
  durationMs: number;
};

export type ResumeDocumentInput = {
  pdfBytes: Uint8Array;
  filename: string;
  text: string | null;
};

export type JobPostingInput = {
  title: string;
  company: string;
  location: string | null;
  workArrangement: string;
  employmentType: string;
  deadline: string | null;
  source: string | null;
  sourceUrl: string | null;
  description: string;
  requirements: string | null;
};

export type PreviousOptimizationInput = {
  improvedResume: string;
  professionalSummary: string;
  unresolvedRequirements: string[];
  unresolvedKeywords: string[];
};

export type ApplicationIntelligenceInput = {
  resume: ResumeDocumentInput;
  job: JobPostingInput;
  priorCorrections: {
    requirement: string;
    markedIncorrect: boolean;
    evidence: string | null;
    notes: string | null;
  }[];
  previousPass?: PreviousOptimizationInput | null;
  sourceEvidence?: string | null;
};

export type InterviewPoolInput = {
  roleFamily: string;
  seniorityBand: string;
  coreSkills: string[];
  secondarySkills: string[];
  topics: string[];
  responsibilities: string[];
  targetRequirements: string[];
};

export interface ApplicationIntelligenceProvider {
  analyzeApplication(
    input: ApplicationIntelligenceInput,
  ): Promise<AIProviderResult>;
  extractJobPosting(input: { content: string }): Promise<AIProviderResult>;
  generateInterviewPool(
    input: InterviewPoolInput,
  ): Promise<AIProviderResult>;
  reviewResume(input: { content: string }): Promise<AIProviderResult>;
  matchJobs(input: { content: string }): Promise<AIProviderResult>;
  prepareInterview(input: { content: string }): Promise<AIProviderResult>;
  answerForm(input: { content: string }): Promise<AIProviderResult>;
}
