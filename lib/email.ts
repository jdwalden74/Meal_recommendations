// Email through Resend's API with plain fetch, no SDK. Off until RESEND_API_KEY is set; EMAIL_FROM is
// the verified sender, e.g. "Meal Planner <basket@mail.example.com>". See docs/setup/resend.md.

const RESEND_EMAILS_URL = "https://api.resend.com/emails";
const RESEND_TIMEOUT_MS = 10_000;

export interface Email {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export function emailEnabled(): boolean {
  return Boolean(process.env.RESEND_API_KEY);
}

/** Sends one email; throws when email is off, no sender is set, or Resend refuses it. */
export async function sendEmail({ to, subject, html, text }: Email): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error("RESEND_API_KEY is not set.");
  const from = process.env.EMAIL_FROM;
  if (!from) throw new Error("EMAIL_FROM is not set.");

  const res = await fetch(RESEND_EMAILS_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [to], subject, html, text }),
    signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Resend returned ${res.status}: ${await res.text()}`);
}

const HTML_ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Text made safe to put in an email's HTML, e.g. an ingredient name someone typed. */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}
