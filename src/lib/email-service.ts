function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character] ?? character);
}

export async function sendReportEmail(to: string, reportUrl: string, idempotencyKey: string) {
  const apiKey = process.env.METERLINE_RESEND_API_KEY?.trim();
  const from = process.env.METERLINE_EMAIL_FROM?.trim();
  if (!apiKey || !from) throw new Error("Transactional email is not configured.");

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "User-Agent": "meterline-optimizer/0.1",
      "Idempotency-Key": `meterline-report-${idempotencyKey}`,
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject: "Your Meterline LLM savings report",
      html: `<p>Your Meterline report is ready.</p><p><a href="${escapeHtml(reportUrl)}">Open your report</a></p>`,
    }),
  });
  if (!response.ok) throw new Error("Transactional email failed.");
}
