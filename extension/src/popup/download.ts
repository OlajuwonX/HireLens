import { ask } from "../shared/messages";

export function fileLabel(kind: string, company: string, title: string) {
  const words = [kind, company, title].join(" ").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

  return `${words.slice(0, 120)}.pdf`;
}

export async function downloadPdf(path: string, name: string) {
  const reply = await ask<string>({ type: "pdf", path });

  if (!reply.ok) {
    throw new Error(reply.message);
  }

  const bytes = Uint8Array.from(atob(reply.value), (character) => character.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: name });

  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
