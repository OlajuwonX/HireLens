import { describe, expect, it, vi } from "vitest";

vi.mock("../src/shared/messages", () => ({ ask: vi.fn() }));

const { fileLabel } = await import("../src/popup/download");

describe("fileLabel", () => {
  it("builds a safe PDF name", () => {
    expect(fileLabel("Resume", "Acme & Co.", "Senior Engineer / Platform")).toBe("Resume-Acme-Co-Senior-Engineer-Platform.pdf");
  });

  it("keeps long names short", () => {
    expect(fileLabel("Resume", "A".repeat(200), "B").length).toBeLessThanOrEqual(124);
  });
});
