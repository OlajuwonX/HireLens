import { isFormOnly } from "../../../features/extension/form-page";
import { pageDescription, readJobPosting } from "../shared/job-posting";
import type { PageJob } from "../shared/types";
import { countFields } from "./fill-page";
import { readPageText } from "./page-text";

const PAGE_LIMIT = 60_000;

export function captureDescription(): PageJob {
  const blocks = Array.from(document.querySelectorAll('script[type="application/ld+json"]'), (script) => script.textContent ?? "");
  const posting = readJobPosting(blocks);
  const pageText = readPageText(PAGE_LIMIT);
  const text = pageDescription(posting, pageText).slice(0, PAGE_LIMIT) || document.title;
  const formOnly = text === pageText && isFormOnly(pageText, countFields());

  return { url: location.href, title: posting?.title || document.title, text, formOnly };
}
