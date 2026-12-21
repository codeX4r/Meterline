import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("the layout fits each target width and mobile navigation is keyboard accessible", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Make every token count." }),
  ).toBeVisible();
  for (const width of [360, 390, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
      `horizontal overflow at ${width}px`,
    ).toBe(true);
    await expect(
      page.getByRole("link", { name: "Analyze my LLM costs" }),
    ).toBeVisible();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const menu = page.getByLabel("Navigation menu");
  await menu.press("Enter");
  const method = page
    .getByRole("navigation")
    .getByRole("link", { name: "How it works" });
  await expect(method).toBeVisible();
  await method.press("Escape");
  await expect(method).toBeHidden();
  await expect(menu).toBeFocused();
  await menu.press("Enter");
  await method.press("Enter");
  await expect(page).toHaveURL(/#method$/);
  await expect(method).toBeHidden();
  await page
    .getByText("What happens to my usage data?", { exact: true })
    .press("Enter");
  await expect(page.getByText(/calculator runs in your browser/)).toBeVisible();
});

test("the workload flow persists, validates and reconciles the savings report", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("link", { name: "Analyze my LLM costs" }).press("Enter");
  await expect(page).toHaveURL(/#analyzer$/);

  const first = page.getByRole("group", { name: "Workload 1", exact: true });
  const second = page.getByRole("group", { name: "Workload 2", exact: true });
  const requests = first.getByRole("spinbutton", {
    name: "Requests per month",
  });
  const calculate = page.getByRole("button", { name: "Calculate savings" });

  await requests.fill("0");
  await calculate.press("Enter");
  await expect(requests).toBeFocused();
  await expect(requests).toHaveAttribute("aria-invalid", "true");
  await requests.fill("1000000");
  await first
    .getByRole("spinbutton", { name: "Average input tokens per request" })
    .fill("2000");
  await first
    .getByRole("spinbutton", {
      name: "Average billable output tokens per request",
    })
    .fill("100");
  await first.getByRole("combobox", { name: "Task type" }).selectOption("code");
  await first.getByRole("radio", { name: /Compare against a specific model/ }).check();
  await first.getByRole("combobox", { name: "Comparison model" }).fill("GPT-5.4 Mini");
  await page.getByRole("option", { name: "GPT-5.4 mini", exact: true }).click();
  const assumptions = first.getByRole("tab", { name: "Pricing options" });
  await assumptions.press("Enter");
  await first
    .getByRole("spinbutton", { name: "Repeated input prefix (%)" })
    .fill("64");
  const hitShare = first.getByRole("spinbutton", {
    name: "Estimated cache-hit share of that prefix (%)",
  });
  await hitShare.fill("78.125");
  await first
    .getByRole("spinbutton", {
      name: "Requests that can wait up to 24 hours (%)",
    })
    .fill("50");

  await page.getByRole("button", { name: "Add workload" }).press("Enter");
  await expect(
    second.getByRole("spinbutton", { name: "Requests per month" }),
  ).toBeFocused();
  await page.getByRole("button", { name: "Remove workload 2" }).click();
  await expect(second).toHaveCount(0);
  await page.getByRole("button", { name: "Undo removal" }).press("Enter");
  await expect(second).toBeVisible();
  await page.getByRole("button", { name: "Remove workload 2" }).click();

  await page.reload();
  await expect(requests).toHaveValue("1000000");
  await assumptions.press("Enter");
  await expect(hitShare).toHaveValue("78.125");
  await calculate.press("Enter");

  await expect(
    page.getByRole("heading", { name: "Savings report" }),
  ).toBeFocused();
  const summary = page.getByRole("table", { name: "Total spend and savings" });
  for (const amount of ["$6,500.00", "$1,125.00", "$5,375.00", "$64,500.00"]) {
    await expect(summary.getByText(amount, { exact: true })).toBeVisible();
  }

  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  const audit = await new AxeBuilder({ page }).analyze();
  expect(audit.violations).toEqual([]);
  expect(errors).toEqual([]);
});
