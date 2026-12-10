import { expect, test } from "@playwright/test";

test("birth to mobile multitrack to WAV and reload", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/pianow/index.html");
  await expect(
    page.getByRole("heading", { name: "Choisis son âme" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Config" })).toBeHidden();
  await page.getByRole("button", { name: /^Curieuse/ }).click();
  await page.getByRole("button", { name: "Continuer" }).click();
  await expect(
    page.getByRole("heading", { name: "Choisis sa peau" }),
  ).toBeVisible();
  await page.getByRole("button", { name: /^Branches/ }).click();
  await page.getByRole("button", { name: "Continuer" }).click();
  await page
    .getByLabel("Son nom", { exact: true })
    .filter({ visible: true })
    .fill("Frêne");
  await page.getByRole("button", { name: "Faire naître mon piano" }).click();
  await expect(page.getByRole("heading", { name: "Frêne" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Multipiste" })).toBeVisible();
  await page.getByRole("button", { name: "Config" }).click();
  await expect(
    page.getByRole("dialog", { name: "Brancher le Yamaha" }),
  ).toBeVisible();
  await expect(page.getByLabel("Entrée MIDI")).toBeHidden();
  await page.getByRole("button", { name: "Fermer", exact: true }).click();
  await page.getByRole("button", { name: "Âme Curieuse" }).click();
  await page.getByLabel("Son âme").selectOption("discret");
  await page.getByRole("button", { name: "Fermer", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Âme Discrète" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Peau Branches" }).click();
  await expect(
    page.getByRole("combobox", { name: "Peau", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "Peau", exact: true })
    .selectOption("danse");
  await expect(page.getByLabel("Donner une vidéo muette")).toBeVisible();
  await page
    .getByRole("combobox", { name: "Peau", exact: true })
    .selectOption("branches");
  await page.getByRole("button", { name: "Fermer", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Autoriser le MIDI" }),
  ).toBeHidden();
  for (const note of ["Do", "Mi"]) {
    await page
      .getByRole("button", { name: note, exact: true })
      .first()
      .click({ delay: 80 });
    await page.getByRole("button", { name: "Garder le passage" }).click();
  }
  await expect(page.locator("#count")).toHaveText("2 pistes");
  const tracks = page.locator("#clips .track-start");
  await expect(tracks.nth(1)).toHaveText("0 s · Branches");
  await page.getByRole("button", { name: "Couper la piste 2" }).click();
  await expect(
    page.getByRole("button", { name: "Réactiver la piste 2" }),
  ).toBeVisible();
  await page.locator("#clips > li").nth(1).locator("summary").click();
  await page
    .getByRole("button", { name: "Placer après la précédente la piste 2" })
    .click();
  await expect(tracks.nth(1)).not.toHaveText("0 s · Branches");
  await page.getByRole("button", { name: "Retirer la piste 2" }).click();
  await page.getByRole("button", { name: "Annuler le retrait" }).click();
  await expect(page.locator("#count")).toHaveText("2 pistes");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exporter le WAV" }).click();
  expect((await download).suggestedFilename()).toBe("Frêne-demo.wav");
  await page.getByRole("button", { name: "Donner ce morceau à Frêne" }).click();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Frêne" })).toBeVisible();
  await expect(page.locator("#count")).toHaveText("2 pistes");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
});

test("existing piano opens directly in its multipiste", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "pianow-family-1",
      JSON.stringify({
        active: "lichen",
        pianos: [
          {
            id: "lichen",
            name: "Chêne",
            temperament: "patient",
            selected: "branches",
            skins: [
              {
                id: "branches",
                name: "Branches",
                source: "demo",
                mapping: "top",
              },
            ],
            meals: [],
            trait: 0,
            clips: [],
          },
        ],
      }),
    );
  });
  await page.goto("/pianow/index.html");
  await expect(page.getByRole("heading", { name: "Chêne" })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Choisis son âme" }),
  ).toBeHidden();
});
