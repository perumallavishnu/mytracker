import "server-only";

export type Mail = { to: string; subject: string; heading: string; lines: string[]; cta?: { label: string; href: string } };

export function emailProvider(): "resend" | "smtp" | null {
  if (process.env.RESEND_API_KEY) return "resend";
  if (process.env.SMTP_HOST && process.env.SMTP_USER) return "smtp";
  return null;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function render(m: Mail) {
  const base = process.env.APP_URL ?? "";
  const cta = m.cta
    ? `<p style="margin:28px 0 0"><a href="${esc(base + m.cta.href)}" style="background:#2f6bff;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600;display:inline-block">${esc(m.cta.label)}</a></p>`
    : "";
  const html = `<!doctype html><html><body style="margin:0;background:#0b1020;padding:32px 16px;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
  <table role="presentation" width="100%" style="max-width:520px;margin:0 auto;background:#121a2f;border:1px solid #243055;border-radius:16px">
  <tr><td style="padding:28px 28px 8px;color:#8ea3d1;font-size:13px;letter-spacing:.02em">Lifeboard</td></tr>
  <tr><td style="padding:0 28px;color:#f3f6ff;font-size:22px;font-weight:700;line-height:1.3">${esc(m.heading)}</td></tr>
  <tr><td style="padding:16px 28px 28px;color:#c9d4f0;font-size:15px;line-height:1.6">${m.lines.map((l) => `<p style="margin:0 0 8px">${esc(l)}</p>`).join("")}${cta}</td></tr>
  </table><p style="text-align:center;color:#5d6b92;font-size:12px;margin-top:16px">Sent by your Lifeboard. Change reminders in Settings.</p></body></html>`;
  return { html, text: [m.heading, "", ...m.lines, m.cta ? `\n${m.cta.label}: ${base}${m.cta.href}` : ""].join("\n") };
}

/** Sends an email through Resend (HTTP) or SMTP (Gmail, Brevo, …). Returns false when no provider is configured. */
export async function sendMail(m: Mail): Promise<boolean> {
  const provider = emailProvider();
  if (!provider || !m.to) return false;
  const { html, text } = render(m);
  const from = process.env.MAIL_FROM || (provider === "resend" ? "Lifeboard <onboarding@resend.dev>" : process.env.SMTP_USER!);
  if (provider === "resend") {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [m.to], subject: m.subject, html, text }),
    });
    if (!res.ok) throw new Error(`Resend refused the email: ${res.status} ${await res.text()}`);
    return true;
  }
  const nodemailer = await import("nodemailer");
  const port = Number(process.env.SMTP_PORT || 465);
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  await transport.sendMail({ from, to: m.to, subject: m.subject, html, text });
  return true;
}
