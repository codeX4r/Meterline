import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";
import { z } from "zod";
import type { PublicReportSnapshot } from "./report-schema.ts";
import { publicReportSnapshotSchema } from "./report-schema.ts";
import type { AlertDetails } from "./price-alert-logic.ts";

type ReportEmailOptions = {
  to: string | string[];
  reportUrl: string;
  idempotencyKey: string;
  snapshot: PublicReportSnapshot;
};

const recipientSchema = z.union([
  z.string().trim().email().max(254),
  z.array(z.string().trim().email().max(254)).min(1),
]);

const reportEmailOptionsSchema = z.object({
  to: recipientSchema,
  reportUrl: z.string().url().refine((value) => ["http:", "https:"].includes(new URL(value).protocol)),
  idempotencyKey: z.string().regex(/^[A-Za-z0-9_-]{16,128}$/),
  snapshot: publicReportSnapshotSchema,
});

export type EmailConfigurationStatus = {
  provider: "ses" | "resend" | "unknown";
  configured: boolean;
  missing: string[];
};

export function getEmailConfigurationStatus(): EmailConfigurationStatus {
  const rawProvider = process.env.METERLINE_EMAIL_PROVIDER?.trim().toLowerCase() || "ses";
  if (rawProvider === "resend") {
    const missing = [
      !process.env.METERLINE_RESEND_API_KEY?.trim() ? "METERLINE_RESEND_API_KEY" : undefined,
      !(process.env.METERLINE_RESEND_FROM_EMAIL?.trim() || process.env.METERLINE_EMAIL_FROM?.trim())
        ? "METERLINE_RESEND_FROM_EMAIL or METERLINE_EMAIL_FROM"
        : undefined,
    ].filter((name): name is string => Boolean(name));
    return { provider: "resend", configured: missing.length === 0, missing };
  }
  if (rawProvider === "ses") {
    const missing = !process.env.METERLINE_SES_FROM_EMAIL?.trim()
      ? ["METERLINE_SES_FROM_EMAIL"]
      : [];
    return { provider: "ses", configured: missing.length === 0, missing };
  }
  return { provider: "unknown", configured: false, missing: ["METERLINE_EMAIL_PROVIDER"] };
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character] ?? character);
}

const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const compactCurrency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 });
const headlineMoney = (value: number) => value >= 1_000_000 ? compactCurrency.format(value) : currency.format(value);

function reportOutcome(snapshot: PublicReportSnapshot) {
  const { currentMonthly, monthlySavings } = snapshot.report;
  const equivalent = currentMonthly > 0
    ? Math.abs(monthlySavings) / currentMonthly < 0.01
    : monthlySavings === 0;
  const increase = monthlySavings < 0 && !equivalent;
  const percent = currentMonthly > 0 ? Math.abs(monthlySavings) / currentMonthly * 100 : 0;
  return {
    label: equivalent ? "Approximately equivalent monthly spend" : increase ? "Estimated monthly cost increase" : "Estimated monthly savings",
    detail: equivalent ? "The modeled costs are within 1% of each other." : `${percent.toFixed(1)}% ${increase ? "higher" : "lower"} monthly spend`,
    color: equivalent ? "#d9c783" : increase ? "#e49370" : "#b9e68b",
    pdfColor: equivalent ? "0.85 0.78 0.51" : increase ? "0.89 0.58 0.44" : "0.73 0.90 0.55",
  };
}

function reportEmailContent(snapshot: PublicReportSnapshot, reportUrl: string) {
  const outcome = reportOutcome(snapshot);
  const { currentMonthly, optimizedMonthly, monthlySavings } = snapshot.report;
  const max = Math.max(currentMonthly, optimizedMonthly, 1);
  const bar = (value: number, color: string) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;background:#214238;border-radius:5px"><tr><td width="${Math.max(1, Math.round(value / max * 100))}%" height="10" style="background:${color};border-radius:5px;font-size:1px">&nbsp;</td><td style="font-size:1px">&nbsp;</td></tr></table>`;
  const amount = headlineMoney(Math.abs(monthlySavings));
  const url = escapeHtml(reportUrl);
  const text = [
    "Meterline | LLM cost forecast",
    "Hello,",
    "Thank you for using Meterline. We appreciate the opportunity to support your cost-planning work.",
    "Your report preview is ready.",
    `${outcome.label}: ${amount} per month. ${outcome.detail}`,
    `Current monthly spend: ${currency.format(currentMonthly)}`,
    `Scenario monthly spend: ${currency.format(optimizedMonthly)}`,
    `Pricing checked: ${snapshot.catalogChecked}`,
    "View workload details, assumptions, and pricing sources in the full report:",
    reportUrl,
  ].join("\n\n");
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Meterline report preview</title></head><body style="margin:0;padding:0;background:#f1f4ed;font-family:Arial,Helvetica,sans-serif;color:#102f26"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;background:#f1f4ed"><tr><td align="center" style="padding:28px 14px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;border-collapse:collapse;background:#ffffff;border:1px solid #dce6da"><tr><td style="padding:28px 34px;background:#071d18;color:#f3f8ef"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="font-size:26px;font-weight:700;letter-spacing:-1px"><span style="display:inline-block;padding:6px 9px;margin-right:10px;border-radius:8px;background:#b9e68b;color:#0a3025;font-size:20px;letter-spacing:-4px">//&nbsp;</span>Meterline</td><td align="right" style="color:#b9e68b;font-size:10px;letter-spacing:2px">LLM COST FORECAST</td></tr></table><div style="height:1px;background:#2d4d42;margin:26px 0"></div><p style="margin:0 0 8px;color:#9fb9ad;font-size:11px;letter-spacing:1.7px;text-transform:uppercase">${outcome.label}</p><p style="margin:0;color:${outcome.color};font-size:58px;line-height:1.1;font-weight:700;letter-spacing:-3px">${amount}</p><p style="margin:8px 0 24px;color:${outcome.color};font-size:17px">${outcome.detail}</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="color:#f3f8ef;font-size:14px"><tr><td style="padding:0 0 7px">Current monthly spend</td><td align="right" style="padding:0 0 7px">${currency.format(currentMonthly)}</td></tr><tr><td colspan="2" style="padding:0 0 18px">${bar(currentMonthly, "#83b0a0")}</td></tr><tr><td style="padding:0 0 7px">Scenario monthly spend</td><td align="right" style="padding:0 0 7px;color:${outcome.color}">${currency.format(optimizedMonthly)}</td></tr><tr><td colspan="2">${bar(optimizedMonthly, outcome.color)}</td></tr></table></td></tr><tr><td style="padding:28px 34px 32px"><p style="margin:0 0 10px;color:#526b5e;font-size:14px;line-height:1.6">Hello,</p><p style="margin:0 0 18px;color:#526b5e;font-size:14px;line-height:1.6">Thank you for using Meterline. We appreciate the opportunity to support your cost-planning work.</p><h1 style="margin:0 0 10px;font-size:22px;line-height:1.3">Your report preview is ready.</h1><p style="margin:0 0 22px;color:#526b5e;font-size:14px;line-height:1.6">The attached one-page PDF summarizes the forecast. Explore each workload, assumptions, and pricing sources in the full report.</p><a href="${url}" style="display:inline-block;padding:14px 20px;background:#145f47;color:#ffffff;text-decoration:none;border-radius:8px;font-size:14px;font-weight:700">View full report &rarr;</a><p style="margin:18px 0 0;color:#526b5e;font-size:12px;line-height:1.5">Button not working? <a href="${url}" style="color:#145f47;word-break:break-all">Open the report directly</a>.</p></td></tr><tr><td style="padding:16px 34px;border-top:1px solid #e2e9df;color:#6d8174;font-size:11px">Pricing checked ${escapeHtml(snapshot.catalogChecked)} &nbsp;&middot;&nbsp; Estimates depend on the workloads and pricing assumptions in the full report.</td></tr></table></td></tr></table></body></html>`;
  return { html, text };
}

function escapePdf(value: string) {
  return value.replace(/([^\x20-\x7E])/g, "?").replace(/([\\()])/g, "\\$1");
}

export function createReportPdf(snapshot: PublicReportSnapshot, reportUrl: string) {
  const outcome = reportOutcome(snapshot);
  const { currentMonthly, optimizedMonthly, monthlySavings } = snapshot.report;
  const max = Math.max(currentMonthly, optimizedMonthly, 1);
  const text = (x: number, y: number, size: number, value: string, color = "0.94 0.97 0.93") =>
    `${color} rg BT /F1 ${size} Tf ${x} ${y} Td (${escapePdf(value)}) Tj ET`;
  const rect = (x: number, y: number, width: number, height: number, color: string) =>
    `${color} rg ${x} ${y} ${width} ${height} re f`;
  const stream = [
    rect(0, 0, 612, 792, "0.027 0.114 0.094"),
    rect(44, 713, 35, 35, "0.73 0.90 0.55"),
    text(52, 724, 21, "//", "0.04 0.19 0.15"),
    text(89, 722, 22, "Meterline"),
    text(402, 730, 9, "LLM COST FORECAST", "0.73 0.90 0.55"),
    rect(44, 687, 524, 1, "0.16 0.30 0.25"),
    text(44, 636, 12, outcome.label.toUpperCase(), "0.65 0.77 0.69"),
    text(44, 550, 66, headlineMoney(Math.abs(monthlySavings)), outcome.pdfColor),
    text(44, 512, 18, outcome.detail, outcome.pdfColor),
    rect(44, 471, 524, 1, "0.16 0.30 0.25"),
    text(44, 439, 11, "MONTHLY SPEND", "0.65 0.77 0.69"),
    text(44, 398, 15, "Current"),
    text(460, 398, 15, headlineMoney(currentMonthly)),
    rect(44, 377, 524, 11, "0.10 0.24 0.20"),
    rect(44, 377, Math.max(0, 524 * currentMonthly / max), 11, "0.51 0.69 0.63"),
    text(44, 338, 15, "Scenario"),
    text(460, 338, 15, headlineMoney(optimizedMonthly), outcome.pdfColor),
    rect(44, 317, 524, 11, "0.10 0.24 0.20"),
    rect(44, 317, Math.max(0, 524 * optimizedMonthly / max), 11, outcome.pdfColor),
    rect(44, 241, 524, 1, "0.16 0.30 0.25"),
    text(44, 212, 13, "See what drives the forecast"),
    text(44, 188, 11, "Workload details, pricing sources, and assumptions are on the website.", "0.65 0.77 0.69"),
    rect(44, 117, 222, 45, "0.73 0.90 0.55"),
    text(61, 133, 14, "VIEW FULL REPORT  >", "0.04 0.19 0.15"),
    text(44, 85, 9, `Report ${snapshot.reportId}  |  Pricing checked ${snapshot.catalogChecked}`, "0.65 0.77 0.69"),
    text(44, 68, 9, "Preview only. Annual projections, methods, and recommendations are online.", "0.65 0.77 0.69"),
  ].join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R /Annots [6 0 R] >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(stream, "ascii")} >>\nstream\n${stream}\nendstream`,
    `<< /Type /Annot /Subtype /Link /Rect [44 117 266 162] /Border [0 0 0] /A << /S /URI /URI (${escapePdf(reportUrl)}) >> >>`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (let index = 0; index < objects.length; index += 1) {
    offsets.push(Buffer.byteLength(pdf, "ascii"));
    pdf += `${index + 1} 0 obj\n${objects[index]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf, "ascii");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.slice(1).map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return new TextEncoder().encode(pdf);
}

type EmailMessage = { subject: string; text: string; html: string };
type Attachment = { filename: string; bytes: Uint8Array };

class EmailResponseError extends Error {
  readonly status: number;

  constructor(status: number) {
    super("Transactional email failed.");
    this.status = status;
  }
}

export function isEmailThrottled(error: unknown) {
  if (error instanceof EmailResponseError) return error.status === 429;
  return (error as { $metadata?: { httpStatusCode?: number } } | null)?.$metadata?.httpStatusCode === 429;
}

async function sendWithSes(to: string | string[], content: EmailMessage, attachment?: Attachment) {
  const from = process.env.METERLINE_SES_FROM_EMAIL?.trim();
  if (!from) throw new Error("SES sender is not configured.");
  const client = new SESv2Client({
    region: process.env.METERLINE_SES_REGION?.trim() || process.env.AWS_REGION || "ap-south-1",
    ...(!attachment ? { maxAttempts: 1 } : {}),
  });
  await client.send(new SendEmailCommand({
    FromEmailAddress: from,
    Destination: { ToAddresses: Array.isArray(to) ? to : [to] },
    Content: {
      Simple: {
        Subject: { Data: content.subject, Charset: "UTF-8" },
        Body: {
          Text: { Data: content.text, Charset: "UTF-8" },
          Html: { Data: content.html, Charset: "UTF-8" },
        },
        ...(attachment ? { Attachments: [{
          RawContent: attachment.bytes,
          FileName: attachment.filename,
          ContentDisposition: "ATTACHMENT",
          ContentTransferEncoding: "BASE64",
          ContentType: "application/pdf",
        }] } : {}),
      },
    },
  }), attachment ? undefined : { abortSignal: AbortSignal.timeout(8_000) });
}

async function sendWithResend(to: string | string[], content: EmailMessage, idempotencyKey: string, attachment?: Attachment) {
  const apiKey = process.env.METERLINE_RESEND_API_KEY?.trim();
  const from = process.env.METERLINE_RESEND_FROM_EMAIL?.trim() || process.env.METERLINE_EMAIL_FROM?.trim();
  if (!apiKey || !from) throw new Error("Resend fallback is not configured.");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "User-Agent": "meterline-optimizer/0.1",
      "Idempotency-Key": idempotencyKey,
    },
    signal: AbortSignal.timeout(8_000),
    body: JSON.stringify({
      from,
      to: Array.isArray(to) ? to : [to],
      ...content,
      ...(attachment ? { attachments: [{ filename: attachment.filename, content: Buffer.from(attachment.bytes).toString("base64"), content_type: "application/pdf" }] } : {}),
    }),
  });
  if (!response.ok) throw new EmailResponseError(response.status);
}

export async function sendReportEmail(options: ReportEmailOptions) {
  const { to, reportUrl, snapshot, idempotencyKey } = reportEmailOptionsSchema.parse(options);
  const provider = getEmailConfigurationStatus().provider;
  const content = { subject: "Your Meterline LLM savings report", ...reportEmailContent(snapshot, reportUrl) };
  const attachment = { filename: `meterline-report-${snapshot.reportId}.pdf`, bytes: createReportPdf(snapshot, reportUrl) };
  if (provider === "resend") return sendWithResend(to, content, `meterline-report-${idempotencyKey}`, attachment);
  if (provider === "ses") return sendWithSes(to, content, attachment);
  throw new Error("Unsupported email provider.");
}

export function priceAlertOrigin() {
  try {
    const configured = process.env.METERLINE_PUBLIC_ORIGIN?.trim();
    const productionHost = process.env.VERCEL_PROJECT_PRODUCTION_URL;
    if (!configured && !productionHost) return null;
    const url = new URL(configured || `https://${productionHost}`);
    const localDevelopment = process.env.NODE_ENV === "development" && url.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    return (url.protocol === "https:" || localDevelopment) && !url.username && !url.password ? url.origin : null;
  } catch {
    return null;
  }
}

export async function sendPriceAlertEmail(provider: "ses" | "resend", to: string, origin: string,
  reportId: string, pricingVersion: number, details: AlertDetails) {
  const recipient = recipientSchema.parse(to);
  if (!/^[A-Za-z0-9_-]{24}$/.test(reportId)) throw new Error("Invalid report ID.");
  const reportUrl = new URL(`/reports/${reportId}`, origin).toString();
  const subject = details.recommendations.length ? "Your Meterline recommendation changed" : "Your Meterline savings changed";
  const lines = [
    "Official pricing changed for a model relevant to your saved workload.",
    `Previous monthly savings: ${currency.format(details.previousSavings)}`,
    `Updated monthly savings: ${currency.format(details.newSavings)}`,
    ...details.recommendations.slice(0, 5).map(({ workload, previous, next }) => `Workload ${workload}: ${previous} → ${next}`),
  ];
  const content = {
    subject,
    text: [...lines, "View your updated report: " + reportUrl].join("\n\n"),
    html: lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("") + `<p><a href="${escapeHtml(reportUrl)}">View your updated report</a></p>`,
  };
  if (provider === "resend") return sendWithResend(recipient, content, `meterline-price-${reportId}-${pricingVersion}`);
  return sendWithSes(recipient, content);
}
