import { expect, test } from "@playwright/test";

test.use({ timezoneId: "Pacific/Honolulu" });

const workload = {
  currentModel: "gpt-5.4", comparisonMode: "auto", requests: 22_000,
  inputTokens: 4_000, outputTokens: 1_000, task: "extraction", quality: "economy",
  prefixPercent: 0, cacheHitPercent: 0, batchPercent: 0, routingPercent: 0, committed: false,
};

test("live report shows the same ranked extraction options before saving", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Analyze my LLM costs" }).click();
  const row = page.getByRole("group", { name: "Workload 1", exact: true });
  await row.locator('[name="requests"]').fill("22000");
  await row.locator('[name="inputTokens"]').fill("4000");
  await row.locator('[name="outputTokens"]').fill("1000");
  await row.locator('[name="task"]').selectOption("extraction");
  await row.locator('[name="quality"]').selectOption("economy");
  await page.getByRole("button", { name: "Calculate savings" }).click();
  const options = page.getByRole("heading", { name: "Evidence-backed options at standard rates" }).locator("xpath=following-sibling::ol[1]");
  await expect(options.locator("li")).toHaveCount(2);
  await expect(options.locator("li").first()).toContainText("Claude Haiku 5.5");
  await expect(options.locator("li").first()).toContainText("Recommended");
  await expect(options.locator("li").nth(1)).toContainText("GPT-6 Luna");
  for (const option of await options.locator("li").all()) {
    await expect(option).toContainText("$19.80/mo");
    await expect(option).toContainText("$530.20 savings/month");
    await expect(option).toContainText("Quality tier: Economy");
    await expect(option).toContainText("Trade-off:");
    await expect(option.getByRole("link", { name: /Task evidence/ })).toHaveAttribute("href", /^https:\/\//);
  }
});

test("saved public report shows ranked options, caveats, costs, quality and sources", async ({ page, request }) => {
  const hydrationErrors: string[] = [];
  page.on("pageerror", (error) => {
    if (/hydration|Minified React error #418/i.test(error.message)) hydrationErrors.push(error.message);
  });
  const response = await request.post("/api/reports", { headers: { "x-forwarded-for": `2001:db8::${crypto.randomUUID()}` }, data: {
    workloads: [workload], lead: { email: "private@example.com", company: "Private Co" },
    idempotencyKey: crypto.randomUUID().replaceAll("-", ""),
  } });
  expect(response.status()).toBe(201);
  const { data } = await response.json();
  const pageResponse = await page.goto(data.url);
  const html = await pageResponse?.text();
  expect(html).not.toContain("private@example.com");
  expect(html).not.toContain("Private Co");
  const ogImage = await page.locator('meta[property="og:image"]').getAttribute("content");
  expect(ogImage).toMatch(/^https?:\/\/.+\/opengraph-image/);
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute("content", "summary_large_image");
  const preview = await request.get(new URL(ogImage!).pathname);
  expect(preview.ok()).toBe(true);
  expect(preview.headers()["content-type"]).toContain("image/png");

  const options = page.getByRole("region", { name: "Evidence-backed model options" });
  await expect(options.locator("li")).toHaveCount(2);
  await expect(options.locator("li").first()).toContainText("Claude Haiku 5.5");
  await expect(options.locator("li").first()).toContainText("Recommended");
  await expect(options.locator("li").nth(1)).toContainText("GPT-6 Luna");
  for (const option of await options.locator("li").all()) {
    await expect(option).toContainText("$19.80/month");
    await expect(option).toContainText("$530.20 savings/month");
    await expect(option).toContainText("Quality tier: Economy");
    await expect(option).toContainText("Trade-off:");
    await expect(option.getByRole("link", { name: /Task evidence/ })).toHaveAttribute("href", /^https:\/\//);
    await expect(option.getByRole("link", { name: "Official pricing" })).toHaveAttribute("href", /^https:\/\//);
  }
  await expect(page.locator(".workload-card-header")).toContainText("GPT-5.4 → Claude Haiku 5.5");
  await expect(page.locator("body")).not.toContainText("private@example.com");
  await expect(page.locator("body")).not.toContainText("Private Co");
  expect(hydrationErrors).toEqual([]);
});

test("public report keeps the no-alternative message", async ({ page, request }) => {
  const response = await request.post("/api/reports", { headers: { "x-forwarded-for": `2001:db8::${crypto.randomUUID()}` }, data: {
    workloads: [{ ...workload, task: "chat" }], lead: { email: "private@example.com" },
    idempotencyKey: crypto.randomUUID().replaceAll("-", ""),
  } });
  expect(response.status()).toBe(201);
  const { data } = await response.json();
  await page.goto(data.url);
  const options = page.getByRole("region", { name: "Evidence-backed model options" });
  await expect(options.locator("li")).toHaveCount(0);
  await expect(options).toContainText("No catalog option qualifies for an evidence-backed comparison on this line.");
});
