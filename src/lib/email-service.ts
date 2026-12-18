import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";
import { z } from "zod";
import type { PublicReportSnapshot } from "./report-schema.ts";
import { publicReportSnapshotSchema } from "./report-schema.ts";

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

function escapePdf(value: string) {
  return value.replace(/([\\()])/g, "\\$1").replace(/[^\x20-\x7E]/g, "?");
}

function createReportPdf(snapshot: PublicReportSnapshot, reportUrl: string) {
  const lines = [
    "MeterLine LLM savings report",
    `Report: ${snapshot.reportId}`,
    `Calculated: ${snapshot.calculatedAt}`,
    `Current monthly cost: $${snapshot.report.currentMonthly.toFixed(2)}`,
    `Optimized monthly cost: $${snapshot.report.optimizedMonthly.toFixed(2)}`,
    `Monthly savings: $${snapshot.report.monthlySavings.toFixed(2)}`,
    `Annual savings: $${snapshot.report.annualSavings.toFixed(2)}`,
    "",
    ...snapshot.workloads.flatMap((workload, index) => [
      `${index + 1}. ${workload.currentModel} / ${workload.task}`,
      `   ${workload.requests.toLocaleString()} requests/month; ${workload.inputTokens.toLocaleString()} input and ${workload.outputTokens.toLocaleString()} output tokens/request`,
    ]),
    "",
    `Open the full report: ${reportUrl}`,
  ].slice(0, 45);
  const stream = [
    "BT",
    "/F1 10 Tf",
    "72 760 Td",
    ...lines.map((line, index) => `${index === 0 ? "" : "0 -16 Td "}(${escapePdf(line)}) Tj`),
    "ET",
  ].join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(stream, "ascii")} >>\nstream\n${stream}\nendstream`,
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

async function sendWithSes({ to, reportUrl, snapshot }: ReportEmailOptions) {
  const from = process.env.METERLINE_SES_FROM_EMAIL?.trim();
  if (!from) throw new Error("SES sender is not configured.");
  const client = new SESv2Client({ region: process.env.METERLINE_SES_REGION?.trim() || process.env.AWS_REGION || "ap-south-1" });
  await client.send(new SendEmailCommand({
    FromEmailAddress: from,
    Destination: { ToAddresses: Array.isArray(to) ? to : [to] },
    Content: {
      Simple: {
        Subject: { Data: "Your Meterline LLM savings report", Charset: "UTF-8" },
        Body: {
          Text: { Data: `Your Meterline report is ready: ${reportUrl}`, Charset: "UTF-8" },
          Html: { Data: `<p>Your Meterline report is ready.</p><p><a href="${escapeHtml(reportUrl)}">Open your report</a></p>`, Charset: "UTF-8" },
        },
        Attachments: [{
          RawContent: createReportPdf(snapshot, reportUrl),
          FileName: `meterline-report-${snapshot.reportId}.pdf`,
          ContentDisposition: "ATTACHMENT",
          ContentTransferEncoding: "BASE64",
          ContentType: "application/pdf",
        }],
      },
    },
  }));
}

async function sendWithResend({ to, reportUrl, idempotencyKey }: ReportEmailOptions) {
  const apiKey = process.env.METERLINE_RESEND_API_KEY?.trim();
  const from = process.env.METERLINE_RESEND_FROM_EMAIL?.trim() || process.env.METERLINE_EMAIL_FROM?.trim();
  if (!apiKey || !from) throw new Error("Resend fallback is not configured.");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "User-Agent": "meterline-optimizer/0.1",
      "Idempotency-Key": `meterline-report-${idempotencyKey}`,
    },
    signal: AbortSignal.timeout(8_000),
    body: JSON.stringify({
      from,
      to: Array.isArray(to) ? to : [to],
      subject: "Your Meterline LLM savings report",
      html: `<p>Your Meterline report is ready.</p><p><a href="${escapeHtml(reportUrl)}">Open your report</a></p>`,
    }),
  });
  if (!response.ok) throw new Error("Transactional email failed.");
}

export async function sendReportEmail(options: ReportEmailOptions) {
  const validated = reportEmailOptionsSchema.parse(options);
  const provider = process.env.METERLINE_EMAIL_PROVIDER?.trim().toLowerCase() || "ses";
  if (provider === "resend") return sendWithResend(validated);
  if (provider === "ses") return sendWithSes(validated);
  throw new Error("Unsupported email provider.");
}
