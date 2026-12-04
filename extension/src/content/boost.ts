import { ask } from "../shared/messages";
import { readSettings } from "../shared/settings";
import type { BoostReply, Reply } from "../shared/types";

export type BoostOutcome = { result: BoostReply; note: string | null };

const toBoost = (reply: Reply<BoostReply>): BoostReply => (reply.ok ? reply.value : { ok: false, limited: false, message: reply.message });

export async function requestBoost(applicationPublicId: string): Promise<BoostOutcome> {
  const { writer } = await readSettings();

  if (writer !== "claude") {
    return { result: toBoost(await ask<BoostReply>({ type: "boost", applicationPublicId })), note: null };
  }

  const claude = toBoost(await ask<BoostReply>({ type: "claude-boost", applicationPublicId }));

  if (claude.ok) {
    return { result: claude, note: null };
  }

  const gemini = toBoost(await ask<BoostReply>({ type: "boost", applicationPublicId }));

  return { result: gemini, note: `Claude could not improve the resume (${claude.message}), so Gemini was used.` };
}
