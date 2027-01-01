import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emailEnabled, escapeHtml, sendEmail } from "@/lib/email";

// Resend is never called for real: `fetch` is stubbed.

const KEY = "re_test";
const FROM = "Meal Planner <basket@mail.example.com>";
const email = { to: "user@example.com", subject: "Hi", html: "<p>Hi</p>", text: "Hi" };

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("RESEND_API_KEY", KEY);
  vi.stubEnv("EMAIL_FROM", FROM);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("emailEnabled", () => {
  it.each([
    ["set", KEY, true],
    ["empty", "", false],
  ])("is %s → %s with RESEND_API_KEY", (_case, key, enabled) => {
    vi.stubEnv("RESEND_API_KEY", key);
    expect(emailEnabled()).toBe(enabled);
  });
});

describe("sendEmail", () => {
  it("posts the email to Resend from EMAIL_FROM with the key", async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ id: "email-1" })));

    await sendEmail(email);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" });
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(init.body)).toEqual({ from: FROM, to: ["user@example.com"], subject: "Hi", html: "<p>Hi</p>", text: "Hi" });
  });

  it.each([
    ["RESEND_API_KEY", "RESEND_API_KEY is not set."],
    ["EMAIL_FROM", "EMAIL_FROM is not set."],
  ])("refuses to send without %s", async (name, error) => {
    vi.stubEnv(name, "");
    await expect(sendEmail(email)).rejects.toThrow(error);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("throws with Resend's status when it refuses", async () => {
    fetchMock.mockResolvedValueOnce(new Response("domain not verified", { status: 403 }));
    await expect(sendEmail(email)).rejects.toThrow("Resend returned 403: domain not verified");
  });
});

describe("escapeHtml", () => {
  it("escapes every character that means something in HTML", () => {
    expect(escapeHtml(`<b>"Tom" & 'Jerry'</b>`)).toBe("&lt;b&gt;&quot;Tom&quot; &amp; &#39;Jerry&#39;&lt;/b&gt;");
  });
});
