import type { ImproveState } from "../shared/types";

const RECENT_MS = 3 * 60 * 60 * 1000;

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

const mentions = (text: string, company: string) => company.trim().length > 1 && text.toLowerCase().includes(company.trim().toLowerCase());

export function recentImproveFor(state: ImproveState | null, page: { url: string; text: string }, now = Date.now()) {
  if (state?.status !== "done" || now - state.finishedAt > RECENT_MS) return undefined;

  const sameSite = hostOf(state.pageUrl) !== "" && hostOf(state.pageUrl) === hostOf(page.url);

  return sameSite || mentions(page.text, state.report.company) ? state.report.applicationPublicId : undefined;
}
