import type { StoredApplicationIntelligence } from "@/lib/ai/schemas/application-intelligence.schema";

const GAP_LIMIT = 5;
const REASON_LIMIT = 3;
const PRIORITY = { HIGH: 0, MEDIUM: 1, LOW: 2 } as const;

export type ImproveReason = { problem: string; action: string };

export function requiredGaps(intelligence: Pick<StoredApplicationIntelligence, "requirementMatches"> | null) {
  return (intelligence?.requirementMatches ?? [])
    .filter((match) => match.status === "MISSING" && match.importance === "REQUIRED")
    .map((match) => match.requirement)
    .slice(0, GAP_LIMIT);
}

export function topReasons(intelligence: Pick<StoredApplicationIntelligence, "recommendations"> | null): ImproveReason[] {
  return [...(intelligence?.recommendations ?? [])]
    .sort((a, b) => PRIORITY[a.priority] - PRIORITY[b.priority])
    .slice(0, REASON_LIMIT)
    .map((item) => ({ problem: item.problem, action: item.recommendedAction }));
}
