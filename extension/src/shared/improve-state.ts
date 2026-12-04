import type { ImproveState } from "./types";

const KEY = "improve";

export const STALE_RUN_MS = 6 * 60_000;

export async function readImprove(): Promise<ImproveState | null> {
  try {
    return ((await chrome.storage.session.get(KEY))[KEY] as ImproveState | undefined) ?? null;
  } catch {
    return null;
  }
}

export async function saveImprove(state: ImproveState) {
  await chrome.storage.session.set({ [KEY]: state });
}

export function isRunning(state: ImproveState | null, now = Date.now()) {
  return state?.status === "running" && now - state.startedAt < STALE_RUN_MS;
}
