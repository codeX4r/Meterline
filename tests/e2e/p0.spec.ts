import { expect, test } from "@playwright/test";
import { inferredFieldNames } from "../../src/lib/intake-schema";

const extracted = {
  currentModel: "gpt-5.4", comparisonModel: "auto", requests: 1000,
  inputTokens: 2000, outputTokens: 100, task: "chat", quality: "balanced",
  prefixPercent: 0, cacheHitPercent: 0, batchPercent: 0, routingPercent: 0,
  committed: false,
};

test("P0 inferred markers follow field metadata through edits, removal, undo and reload", async ({ page }) => {
  await page.route("**/api/intake", (route) => route.fulfill({ json: { data: { workloads: [
    { ...extracted, inferredFields: [...inferredFieldNames] },
    { ...extracted, requests: 2000, inferredFields: ["requests"] },
  ] } } }));
  await page.goto("/");
  await page.getByRole("link", { name: "Analyze my LLM costs" }).click();
  await expect(page.getByText("AI inferred", { exact: true })).toHaveCount(0);
  await page.locator("textarea").fill("Two chat workloads, 1000 and 2000 monthly requests.");
  await page.getByRole("button", { name: "Extract workloads" }).click();
  const first = page.getByRole("group", { name: "Workload 1", exact: true });
  const second = page.getByRole("group", { name: "Workload 2", exact: true });
  await expect(first.getByText("AI inferred", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Confirm reviewed values" }).click();
  // The previous manual row remains mounted briefly during its exit animation.
  await expect(first).toHaveCount(1);
  for (const field of inferredFieldNames) {
    if (field === "comparisonModel") {
      await expect(first.locator('label:has(input[value="auto"])').getByText("AI inferred", { exact: true })).toBeVisible();
      continue;
    }
    if (field === "prefixPercent") await first.getByRole("tab", { name: "Pricing options" }).click();
    const label = first.locator(`label[for$="-${field}"], label:has([name="${field}"])`);
    await expect(label.getByText("AI inferred", { exact: true })).toBeVisible();
  }
  await expect(second.getByText("AI inferred", { exact: true })).toHaveCount(1);
  await expect(second.locator('label:has([name="currentModel"])')).not.toContainText("AI inferred");
  await first.locator('[name="requests"]').fill("1500");
  await page.getByRole("button", { name: "Add workload" }).click();
  const manual = page.getByRole("group", { name: "Workload 3", exact: true });
  await expect(manual.getByText("AI inferred", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Remove workload 1", exact: true }).click();
  await expect(first).toHaveCount(1);
  await expect(first.locator('[name="requests"]')).toHaveValue("2000");
  await expect(first.getByText("AI inferred", { exact: true })).toHaveCount(1);
  await page.getByRole("button", { name: "Undo removal" }).click();
  await expect(first).toHaveCount(1);
  await expect(first.locator('[name="requests"]')).toHaveValue("1500");
  await page.reload();
  await expect(first.getByText("AI inferred", { exact: true })).toHaveCount(0);
  await expect(second.getByText("AI inferred", { exact: true })).toHaveCount(0);
  await expect(manual.getByText("AI inferred", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Confirm reviewed values" })).toHaveCount(0);
});

test("P0 saving requires valid email and leaves other lead fields optional", async ({ page }) => {
  let saves = 0;
  await page.route("**/api/reports", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    saves++;
    expect(route.request().postDataJSON().lead).toEqual({ email: "person@example.com" });
    await route.fulfill({ status: 201, json: { data: { url: "/reports/AAAAAAAAAAAAAAAAAAAAAAAA", emailDelivery: "failed" } } });
  });
  await page.goto("/");
  await page.getByRole("link", { name: "Analyze my LLM costs" }).click();
  const row = page.getByRole("group", { name: "Workload 1", exact: true });
  for (const field of ["requests", "inputTokens", "outputTokens"]) {
    await row.locator(`[name="${field}"]`).fill("1000");
  }
  await page.getByRole("button", { name: "Calculate savings" }).click();
  const email = page.getByRole("textbox", { name: "Work email" });
  const save = page.getByRole("button", { name: "Save and share report", exact: true });
  await expect(email).toHaveAttribute("required", "");
  for (const value of ["", "   ", "invalid", "person@example"]) {
    await email.fill(value);
    await save.click();
    expect(saves).toBe(0);
  }
  await email.fill("person@example.com");
  await save.click();
  await expect(page.getByRole("link", { name: "Open public report" })).toBeVisible();
  await expect(page.getByText(/couldn’t confirm email delivery/)).toBeVisible();
  expect(saves).toBe(1);
});
