import { parseClaudeAnswers } from "../shared/claude-answers";
import { NATIVE_HOST } from "../shared/native-host";
import type { AnswersBody, BoostReply, Connection } from "../shared/types";
import { fetchAnswersPrompt, fetchRelayPrompt, submitRelay } from "./api";

export type HelperStatus = { installed: boolean; claude: boolean };

type HostReply = { ok: true; text?: string; claude?: boolean } | { ok: false; message: string };

async function sendToHelper(message: object): Promise<HostReply> {
  return (await chrome.runtime.sendNativeMessage(NATIVE_HOST, message)) as unknown as HostReply;
}

export async function helperStatus(): Promise<HelperStatus> {
  try {
    const reply = await sendToHelper({ type: "ping" });

    return { installed: true, claude: reply.ok && Boolean(reply.claude) };
  } catch {
    return { installed: false, claude: false };
  }
}

async function completeWithClaude(system: string, prompt: string) {
  let reply: HostReply;

  try {
    reply = await sendToHelper({ type: "complete", system, prompt });
  } catch {
    throw new Error("The Claude helper is not installed on this computer.");
  }

  if (!reply.ok) {
    throw new Error(reply.message);
  }

  return reply.text ?? "";
}

export async function boostWithClaude(connection: Connection, applicationPublicId: string): Promise<BoostReply> {
  const prompt = await fetchRelayPrompt(connection, applicationPublicId);

  if (!prompt.ok) {
    return { ok: false, limited: false, message: prompt.message };
  }

  if (prompt.step === "done") {
    return { ok: true, score: prompt.score, previousScore: prompt.score, finished: true, gaps: [] };
  }

  const text = await completeWithClaude(prompt.system, prompt.prompt);

  return submitRelay(connection, { applicationPublicId, step: prompt.step, text });
}

export async function answerWithClaude(connection: Connection, body: AnswersBody) {
  const prompt = await fetchAnswersPrompt(connection, body);

  if (!prompt.ok) {
    throw new Error(prompt.message);
  }

  const text = await completeWithClaude(prompt.system, prompt.prompt);

  return { ok: true as const, answers: parseClaudeAnswers(text, body.questions) };
}
