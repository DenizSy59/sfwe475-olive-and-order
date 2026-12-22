// Clumsy but ordinary things a user does: double clicks, two tabs, signing out half way.
import { expect, test, type Page } from "@playwright/test";
import { seed } from "../scripts/db.mjs";
import { testUrl } from "../tests/test-db";

test.beforeAll(() => seed(testUrl));
test.afterAll(() => seed(testUrl)); // leave clean data for the other test files

async function open(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
}

async function fill(page: Page, item: string, quantity: string) {
  await page.getByLabel(new RegExp(item)).fill(quantity);
  await page.getByLabel("Reason", { exact: true }).selectOption("damaged");
  await page.getByLabel("Tell us more").fill("It arrived cracked.");
}

test("double click, a stale second tab and signing out half way", async ({ page }) => {
  await open(page, "/");
  await page.getByLabel("Order number").fill("1901");
  await page.getByLabel("Lookup code").fill("  olive-1901  "); // spaces and small letters are fine
  await page.getByRole("button", { name: "Open my order" }).click();
  await expect(page.getByRole("heading", { name: "Order 1901" })).toBeVisible();
  const second = await page.context().newPage();
  await open(page, "/orders/1901");
  await open(second, "/orders/1901");

  await fill(page, "Olive wood spoon", "3");
  await page.getByRole("button", { name: "Start return" }).dblclick();
  await expect(page.getByText("Your request was saved")).toBeVisible();
  const order = await (await page.request.get("/api/orders/1901")).json();
  expect(order.data.returns).toHaveLength(1);

  // the second tab still shows the old quantities
  await fill(second, "Olive wood spoon", "3");
  await second.getByRole("button", { name: "Start return" }).click();
  await expect(second.locator("#lines-error")).toContainText("already in a return request");

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: "Open my order" })).toBeVisible();
  await fill(second, "Ceramic bowl", "1");
  await second.getByRole("button", { name: "Start return" }).click();
  await expect(second.locator(".error-box")).toContainText("Please log in");
});
