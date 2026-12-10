import { expect, test } from "@playwright/test";

test("living scene keeps, exports, and feeds a passage locally", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/pianow/index.html");
  await expect(page.getByRole("heading", { name: "Lichen" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Garder le passage" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Exporter le WAV" })).toBeHidden();
  await page.getByRole("button", { name: "Réglages" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("button", { name: "Autoriser le MIDI" })).toBeHidden();
  await page.getByRole("button", { name: "Fermer" }).click();
  for (const note of ["Do", "Mi", "Sol"]) {
    await page.getByRole("button", { name: note, exact: true }).first().click({
      delay: 90,
    });
  }
  await page.getByRole("button", { name: "Garder le passage" }).click();
  await expect(page.locator("#count")).toHaveText("1 passage");
  await page.locator("#score > summary").click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exporter le WAV" }).click();
  expect((await download).suggestedFilename()).toBe("Lichen-demo.wav");
  await page
    .getByRole("button", { name: "Donner ce morceau à Lichen" })
    .click();
  await expect(page.locator("#score-notice")).toContainText("Lichen");
  await page.reload();
  await expect(page.locator("#count")).toHaveText("1 passage");
  await expect(page.locator("#memory")).toContainText("1 morceau");
  expect(pageErrors).toEqual([]);
});
