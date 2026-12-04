import { inspectDocument } from "../../../local-worker/src/browser/dom-inspect";
import { checkRow, type CheckStatus } from "../shared/checklist";
import { readSettings } from "../shared/settings";
import type { FillSummary } from "../shared/types";
import { writeOpenAnswers, type Progress } from "./answers";
import { hasValue, highlight } from "./dom-fill";
import { loadData, reloadData } from "./fill-data";
import { linkNote } from "./link-note";
import { fillKnownFields } from "./known-fields";

const seen = new Set<string>();
const RESUME_FAILED = "HireLens found the resume upload but could not attach the file. Please upload it yourself.";

function isShown(element: Element) {
  return element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden";
}

function visibleFields() {
  return inspectDocument().filter(
    (field) => field.kind === "file" || Array.from(document.querySelectorAll(field.selector)).some(isShown),
  );
}

export function countFields() {
  return visibleFields().length;
}

export function unseenFields() {
  return visibleFields().filter((field) => !seen.has(field.selector));
}

export async function fillPage(scope: "all" | "new" = "all", progress: Progress = () => undefined): Promise<FillSummary> {
  const fill = await (scope === "all" ? reloadData() : loadData());
  const settings = await readSettings();
  const fields = scope === "new" ? unseenFields() : visibleFields();
  const hadValue = new Set(fields.filter(hasValue).map((field) => field.selector));
  const empty = fields.filter((field) => !hadValue.has(field.selector));
  const known = await fillKnownFields(fill, empty);
  const open = empty.filter((field) => !known.filledBy.has(field.selector));
  const answers = settings.writeAnswers
    ? await writeOpenAnswers(fill, open, progress, settings.writer)
    : { written: 0, notes: [], selectors: [] };
  const filledBy = new Map<string, CheckStatus>([...known.filledBy, ...answers.selectors.map((selector) => [selector, "ai"] as const)]);
  const checklist = fields.map((field) =>
    checkRow({ field, filledBy: filledBy.get(field.selector) ?? null, hadValue: hadValue.has(field.selector), hasValue: hasValue(field) }),
  );
  const missing = fields.filter((field, index) => checklist[index].status === "needs-you");

  missing.forEach(highlight);
  fields.forEach((field) => seen.add(field.selector));

  return {
    fields: fields.length,
    filled: known.filledBy.size,
    written: answers.written,
    missing: missing.map((field) => field.label || "Unlabelled field"),
    resumeAttached: known.resumeAttached,
    coverLetterAttached: known.coverLetterAttached,
    application: fill.application,
    tailored: fill.resume.tailored,
    notes: [
      ...(scope === "all" && known.resumeWanted ? linkNote(fill) : []),
      ...(known.resumeWanted && !known.resumeAttached ? [RESUME_FAILED] : []),
      ...answers.notes,
    ],
    checklist,
  };
}
