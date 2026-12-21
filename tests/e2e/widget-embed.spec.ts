import { expect, test } from "@playwright/test";
import { createServer } from "node:http";
import { once } from "node:events";

test("a narrow external widget grows for results and shrinks when results are cleared", async ({ page, baseURL }) => {
  const server = createServer((_request, response) => {
    response.writeHead(200, { "Content-Type": "text/html" });
    response.end(`<!doctype html><div style="width:360px"><script src="${baseURL}/widget.js" data-meterline-widget></script></div>`);
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing test host address");
  try {
    await page.goto(`http://127.0.0.1:${address.port}/`);
    const iframe = page.getByTitle("Meterline savings estimator");
    const widget = page.frameLocator('iframe[title="Meterline savings estimator"]');
    const estimate = widget.getByRole("button", { name: "Estimate savings" });
    await expect(estimate).toBeVisible();
    const height = () => iframe.evaluate((element) => element.getBoundingClientRect().height);
    await expect.poll(height).not.toBe(620);
    const initial = await height();
    await estimate.click();
    await expect.poll(height).toBeGreaterThan(initial);
    await widget.getByRole("spinbutton", { name: /Requests/ }).fill("120000");
    await expect.poll(height).toBe(initial);
  } finally {
    server.close();
  }
});
