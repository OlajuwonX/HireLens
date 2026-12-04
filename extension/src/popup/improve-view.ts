import type { ImproveReport, ImproveState } from "../shared/types";
import { downloadPdf, fileLabel } from "./download";
import { bar, describeMatchLine, matchRows } from "./summary";

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = "") =>
  Object.assign(document.createElement(tag), { className, textContent: text });

function list(title: string, items: string[]) {
  if (items.length === 0) return [];

  const ul = make("ul", "plain");

  ul.append(...items.map((item) => make("li", "", item)));

  return [make("p", "panel-title", title), ul];
}

function downloadButton(label: string, path: string, name: string, status: HTMLElement) {
  const button = make("button", "secondary", label);

  button.type = "button";
  button.addEventListener("click", () => {
    button.disabled = true;
    downloadPdf(path, name)
      .catch((error: Error) => (status.textContent = error.message))
      .finally(() => (button.disabled = false));
  });

  return button;
}

function reportCard(report: ImproveReport, before: number | null, notes: string[], origin: string) {
  const card = make("div", "report");
  const panel = make("div", "panel");
  const match = { before, after: report.score, gaps: report.gaps };
  const status = make("p", "warning");
  const actions = make("div", "actions");
  const open = Object.assign(make("a", "", "Open the full analysis in HireLens"), {
    href: `${origin}${report.openPath}`,
    target: "_blank",
    rel: "noopener",
  });

  panel.append(make("p", "panel-title", `${report.title} · ${report.company}`), ...matchRows(match).map(bar));
  panel.append(make("p", "panel-note", describeMatchLine(match) ?? "Not scored yet."));
  actions.append(
    downloadButton(report.tailored ? "Download improved resume" : "Download resume", report.resumePath, fileLabel("Resume", report.company, report.title), status),
  );

  if (report.coverLetterPath) {
    actions.append(downloadButton("Download cover letter", report.coverLetterPath, fileLabel("Cover-Letter", report.company, report.title), status));
  }

  card.append(
    panel,
    ...list("Still missing", report.gaps),
    ...list("What to change", report.reasons.map((reason) => `${reason.problem} ${reason.action}`)),
    actions,
    open,
    status,
    ...list("Notes", notes),
  );

  return card;
}

export function renderImprove(slot: HTMLElement, state: ImproveState | null, origin: string) {
  slot.hidden = !state;

  if (!state) {
    slot.replaceChildren();
    return;
  }

  if (state.status === "running") {
    slot.replaceChildren(make("p", "", state.step), make("p", "muted", "You can close this popup. HireLens keeps working."));
  } else if (state.status === "failed") {
    slot.replaceChildren(make("p", "warning", state.message));
  } else {
    slot.replaceChildren(reportCard(state.report, state.before, state.notes, origin));
  }
}
