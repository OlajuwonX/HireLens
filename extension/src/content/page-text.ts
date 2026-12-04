export function readPageText(limit: number) {
  const text = (document.body?.innerText ?? "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();

  return text.slice(0, limit);
}
