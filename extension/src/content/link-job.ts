import { isFormOnly } from "../../../features/extension/form-page";
import { ask } from "../shared/messages";
import type { FillData, ImportReply, PageJob } from "../shared/types";
import { reloadData } from "./fill-data";
import { hasJobText, readPageText } from "./page-text";

export type Progress = (text: string) => void;

export type Linked = { fill: FillData; notes: string[] };

const PAGE_LIMIT = 60_000;

function pageJob(fieldCount: number): PageJob | null {
  const text = readPageText(PAGE_LIMIT);

  return hasJobText(text) || fieldCount > 0
    ? { url: location.href, title: document.title, text: text || document.title, formOnly: isFormOnly(text, fieldCount) }
    : null;
}

export async function linkPageJob(fill: FillData, progress: Progress, fieldCount: number): Promise<Linked> {
  if (fill.application) {
    return { fill, notes: [] };
  }

  const page = pageJob(fieldCount);

  if (!page) {
    return { fill, notes: [] };
  }

  progress("Saving this job to HireLens...");

  const reply = await ask<ImportReply>({ type: "import", page });
  const result: ImportReply = reply.ok ? reply.value : { ok: false, message: reply.message };

  if (!result.ok) {
    return { fill, notes: [result.message] };
  }

  return { fill: await reloadData(), notes: [] };
}
