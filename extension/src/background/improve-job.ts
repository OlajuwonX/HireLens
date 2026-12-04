import { MAX_BOOST_STEPS, needsBoost } from "../../../features/extension/match";
import { saveImprove } from "../shared/improve-state";
import { readSettings } from "../shared/settings";
import type { BoostReply, Connection, PageJob } from "../shared/types";
import { boostResume, fetchReport, importJob } from "./api";
import { boostWithClaude } from "./claude";

const KEEP_ALIVE_MS = 20_000;
const LIMIT_NOTE = "Your Gemini allowance for today is used up, so the resume was not improved further.";

const messageOf = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong.");

function keepAlive() {
  const timer = setInterval(() => void chrome.runtime.getPlatformInfo(), KEEP_ALIVE_MS);

  return () => clearInterval(timer);
}

async function boostOnce(connection: Connection, publicId: string, useClaude: boolean): Promise<{ result: BoostReply; note: string | null }> {
  if (!useClaude) {
    return { result: await boostResume(connection, publicId), note: null };
  }

  let reason: string;

  try {
    const claude = await boostWithClaude(connection, publicId);

    if (claude.ok) return { result: claude, note: null };
    reason = claude.message;
  } catch (error) {
    reason = messageOf(error);
  }

  return { result: await boostResume(connection, publicId), note: `Claude could not improve the resume (${reason}), so Gemini was used.` };
}

function stepText(analyzed: boolean, score: number | null, useClaude: boolean) {
  const by = useClaude ? " with Claude" : "";

  return analyzed ? `Your resume matches ${score}%. Improving it${by}...` : `Analyzing your resume against this job${by}...`;
}

async function improve(connection: Connection, page: PageJob, progress: (step: string) => Promise<void>) {
  await progress("Saving this job to HireLens...");

  const imported = await importJob(connection, page);

  if (!imported.ok) throw new Error(imported.message);

  const publicId = imported.applicationPublicId;
  const first = await fetchReport(connection, publicId);

  if (!first.ok) throw new Error(first.message);

  const useClaude = (await readSettings()).writer === "claude";
  const notes: string[] = [];
  let analyzed = first.report.analyzed;
  let before = first.report.score;
  let score = before;

  for (let step = 0; step < MAX_BOOST_STEPS && (!analyzed || needsBoost(score)); step++) {
    await progress(stepText(analyzed, score, useClaude));

    const { result, note } = await boostOnce(connection, publicId, useClaude);

    if (note && !notes.includes(note)) notes.push(note);

    if (!result.ok) {
      notes.push(result.limited ? LIMIT_NOTE : result.message);
      break;
    }

    if (!analyzed) before = result.previousScore ?? result.score;
    analyzed = true;
    score = result.score;

    if (result.finished) break;
  }

  const final = await fetchReport(connection, publicId);

  if (!final.ok) throw new Error(final.message);

  return { report: final.report, before, notes };
}

export async function runImprove(connection: Connection, page: PageJob) {
  const startedAt = Date.now();
  const stop = keepAlive();
  const progress = (step: string) => saveImprove({ status: "running", step, startedAt });

  try {
    const result = await improve(connection, page, progress);

    await saveImprove({ status: "done", ...result, pageUrl: page.url, finishedAt: Date.now() });
  } catch (error) {
    await saveImprove({ status: "failed", message: messageOf(error), finishedAt: Date.now() });
  } finally {
    stop();
  }
}
