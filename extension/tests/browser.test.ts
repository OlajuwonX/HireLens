import { readFileSync } from "node:fs";
import { chromium, type Browser, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { APPLY_URL, applicationForm, fillData, modernForm, resumeBase64 } from "./fixtures";

const contentScript = readFileSync("dist/content.js", "utf8");
const connectScript = readFileSync("dist/connect.js", "utf8");

type Summary = {
  filled: number;
  written: number;
  missing: string[];
  resumeAttached: boolean;
  coverLetterAttached: boolean;
  tailored: boolean;
  notes: string[];
};
type Sent = { type: string; [key: string]: unknown };

async function openBrowser() {
  for (const channel of ["msedge", "chrome"]) {
    try {
      return await chromium.launch({ channel, headless: true });
    } catch {
      continue;
    }
  }

  return null;
}

const browser: Browser | null = await openBrowser();

afterAll(async () => {
  await browser?.close();
});

function chromeStub(replies: Record<string, unknown>, settings?: Record<string, unknown>) {
  return `window.hirelensRequests = [];
  const replies = ${JSON.stringify(replies)};
  const next = (type) => {
    const queue = replies[type];
    if (!Array.isArray(queue)) return queue;
    return queue.length > 1 ? queue.shift() : queue[0];
  };
  window.chrome = {
    runtime: {
      id: "hirelens-test",
      sendMessage: async (request) => {
        window.hirelensRequests.push(request);
        return next(request.type) ?? { ok: false, message: "unexpected" };
      },
      onMessage: { addListener: (listener) => { window.hirelensListener = listener; } },
    },
    storage: { local: { get: async () => (${JSON.stringify(settings ? { settings } : {})}) } },
  };`;
}

const answer = (answers: { id: string; answer: string }[]) => ({ ok: true, value: { ok: true, answers } });
const data = (overrides: Record<string, unknown> = {}) => ({ ok: true, value: { ...fillData, ...overrides } });
const baseReplies = {
  "fill-data": data(),
  pdf: { ok: true, value: resumeBase64 },
  answers: answer([{ id: "#color", answer: "Teal" }]),
};

async function openPage(html: string, replies: Record<string, unknown>, settings?: Record<string, unknown>, url = APPLY_URL) {
  const page = await browser!.newPage();

  await page.route(`${new URL(url).origin}/**`, (route) => route.fulfill({ contentType: "text/html", body: html }));
  await page.addInitScript(chromeStub(replies, settings));
  await page.goto(url);
  await page.addScriptTag({ content: contentScript });

  return page;
}

const fill = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<unknown>((resolve) =>
        (window as unknown as { hirelensListener: (request: unknown, sender: unknown, respond: (value: unknown) => void) => void })
          .hirelensListener({ type: "fill" }, {}, resolve),
      ),
  ) as Promise<{ ok: boolean; value: Summary }>;

const sent = (page: Page, type: string) =>
  page.evaluate(
    (kind) => (window as unknown as { hirelensRequests: Sent[] }).hirelensRequests.filter((request) => request.type === kind),
    type,
  );

describe.skipIf(!browser)("the extension on a real application form", () => {
  let page: Page;

  beforeAll(async () => {
    page = await openPage(applicationForm, baseReplies);
  });

  it("fills profile fields, saved answers and choices", async () => {
    const reply = await fill(page);

    expect(reply.ok).toBe(true);
    expect(await page.inputValue("#first")).toBe("Ada");
    expect(await page.inputValue("#last")).toBe("Lovelace");
    expect(await page.inputValue("#phone")).toBe("+44 7700 900123");
    expect(await page.inputValue("#linkedin")).toBe("https://linkedin.com/in/ada");
    expect(await page.inputValue("#sponsor")).toBe("n");
    expect(await page.isChecked("#rel-yes")).toBe(true);
    expect(await page.inputValue("#why")).toBe("I want to build tools engineers love.");
  });

  it("types the way a person does so React forms register the value", async () => {
    expect(await page.evaluate(() => (window as unknown as { reactSeen: string[] }).reactSeen)).toContain("Ada");
  });

  it("never overwrites what is already in a field", async () => {
    expect(await page.inputValue("#email")).toBe("kept@example.com");
  });

  it("attaches the tailored resume and the cover letter as PDFs", async () => {
    const reply = await fill(page);
    const files = await page.evaluate(() =>
      ["#resume", "#letter"].map((selector) => {
        const file = document.querySelector<HTMLInputElement>(selector)!.files?.[0];

        return { name: file?.name, type: file?.type };
      }),
    );

    expect(files).toEqual([
      { name: "Ada-Lovelace-Resume.pdf", type: "application/pdf" },
      { name: "Ada-Lovelace-Cover-Letter.pdf", type: "application/pdf" },
    ]);
    expect(reply.value.tailored).toBe(true);
  });

  it("asks the AI only about required questions with no saved answer and marks its answers for review", async () => {
    const [request] = await sent(page, "answers");
    const ids = (request.body as { questions: { id: string }[] }).questions.map((question) => question.id);

    expect(ids).toEqual(["#color"]);
    expect(await page.inputValue("#color")).toBe("Teal");
    expect(await page.getAttribute("#color", "data-hirelens-ai")).toBe("true");
    expect(await page.inputValue("#project")).toBe("");
  });

  it("does not spend the AI allowance twice on the same questions", async () => {
    await fill(page);

    expect(await sent(page, "answers")).toHaveLength(1);
  });

  it("never improves the resume or writes a cover letter while filling", async () => {
    expect(await sent(page, "boost")).toHaveLength(0);
    expect(await sent(page, "import")).toHaveLength(0);
  });

  it("leaves sensitive questions blank", async () => {
    expect(await page.inputValue("#gender")).toBe("");
  });

  it("fills the next page by itself after the user selects Next", async () => {
    await page.click("#next");

    await expect.poll(() => page.inputValue("#city"), { timeout: 5_000 }).toBe("London");
    await expect.poll(() => page.inputValue("#notice").catch(() => ""), { timeout: 5_000 }).toBe("4 weeks");
  });
});

describe.skipIf(!browser)("choosing the resume to attach", () => {
  it("highlights required questions nobody could answer when AI is off", async () => {
    const page = await openPage(applicationForm, baseReplies, { writeAnswers: false });
    const reply = await fill(page);

    expect(reply.value.written).toBe(0);
    expect(await sent(page, "answers")).toHaveLength(0);
    expect(reply.value.missing).toContain("Favourite colour");
    expect(await page.getAttribute("#color", "data-hirelens-missing")).toBe("true");
  });

  it("says which improved resume it used when the job came from the last Improve run", async () => {
    const page = await openPage(applicationForm, { ...baseReplies, "fill-data": data({ linkedBy: "improve" }) });
    const reply = await fill(page);

    expect(reply.value.resumeAttached).toBe(true);
    expect(reply.value.notes[0]).toContain("Used the resume improved for");
  });

  it("attaches the current resume and says so when the job is not in HireLens", async () => {
    const page = await openPage(applicationForm, {
      ...baseReplies,
      "fill-data": data({ application: null, linkedBy: null, coverLetterPath: null, resume: { path: "/api/extension/resume", tailored: false } }),
    });
    const reply = await fill(page);
    const [request] = await sent(page, "fill-data");

    expect(reply.value.resumeAttached).toBe(true);
    expect(reply.value.tailored).toBe(false);
    expect(reply.value.notes[0]).toContain("not in HireLens");
    expect(request.text).toContain("Favourite colour");
  });
});

describe.skipIf(!browser)("a modern form with unlabelled fields and button choices", () => {
  let page: Page;
  let reply: { ok: boolean; value: Summary & { checklist: { label: string; status: string }[] } };

  beforeAll(async () => {
    page = await openPage(modernForm, { ...baseReplies, answers: answer([]) }, { writeAnswers: false });
    reply = (await fill(page)) as typeof reply;
  });

  it("fills inputs that have no id, name or label of their own", async () => {
    expect(await page.inputValue(".first-input")).toBe("Ada");
  });

  it("puts the resume in the real upload, not the autofill one", async () => {
    const names = await page.evaluate(() =>
      [".resume-input", ".autofill-input"].map((selector) => document.querySelector<HTMLInputElement>(selector)!.files?.[0]?.name ?? null),
    );

    expect(names).toEqual(["Ada-Lovelace-Resume.pdf", null]);
  });

  it("answers Yes and No button pairs", async () => {
    expect(await page.getAttribute(".choice:first-child", "aria-pressed")).toBe("true");
  });

  it("lists every field on an on-page checklist", async () => {
    const statuses = Object.fromEntries(reply.value.checklist.map((row) => [row.label, row.status]));

    expect(statuses).toMatchObject({
      "First name": "profile",
      Resume: "resume",
      "Are you willing to relocate?": "profile",
      Pronouns: "needs-you",
      Headline: "skipped",
    });
    expect(await page.evaluate(() => document.querySelector("#hirelens-checklist")?.shadowRoot?.textContent ?? "")).toContain(
      "need you",
    );
  });
});

describe.skipIf(!browser)("connecting from the HireLens settings page", () => {
  it("passes the token to the extension and tells the page it is connected", async () => {
    const page = await browser!.newPage();
    const settings = "https://hirelens.example.test/settings/extension?connect=1";

    await page.route("https://hirelens.example.test/**", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: "<script>window.events = []; addEventListener('message', (e) => e.data.source === 'hirelens-extension' && events.push(e.data.type));</script>",
      }),
    );
    await page.addInitScript(chromeStub({ "save-connection": { ok: true, value: true } }));
    await page.goto(settings);
    await page.addScriptTag({ content: connectScript });
    await page.evaluate(() =>
      window.postMessage({ source: "hirelens", type: "extension-token", token: "hlw_test", bypass: null }, location.origin),
    );

    await expect
      .poll(() => page.evaluate(() => (window as unknown as { events: string[] }).events))
      .toEqual(["ready", "connected"]);
  });
});

it.skipIf(Boolean(browser))("records that no browser was available for the extension tests", () => {
  expect(browser).toBeNull();
});

describe.skipIf(!browser)("writing answers with the Claude subscription", () => {
  const claudeSettings = { writeAnswers: true };

  it("uses Claude through the helper and never touches the Gemini allowance", async () => {
    const page = await openPage(
      applicationForm,
      { ...baseReplies, "claude-answers": answer([{ id: "#color", answer: "Written by Claude." }]) },
      { ...claudeSettings, writer: "claude" },
    );
    const reply = await fill(page);

    expect(await page.inputValue("#color")).toBe("Written by Claude.");
    expect(await sent(page, "answers")).toHaveLength(0);
    expect(reply.value.notes.some((note) => note.includes("Claude"))).toBe(false);
  });

  it("falls back to Gemini when the helper is not installed", async () => {
    const page = await openPage(
      applicationForm,
      { ...baseReplies, "claude-answers": { ok: false, message: "The Claude helper is not installed on this computer." } },
      { ...claudeSettings, writer: "claude" },
    );
    const reply = await fill(page);

    expect(await page.inputValue("#color")).toBe("Teal");
    expect(reply.value.notes).toContainEqual(expect.stringContaining("Claude was not available"));
  });
});
