import {test,expect} from "@playwright/test";
import {installUsbFixture} from "./usbFixture";
test("USB PCM looper captures and restores audio without MIDI",async({page})=>{
 await installUsbFixture(page);await page.goto("/");
 await page.getByRole("button",{name:"Configuration USB audio et MIDI"}).click();
 await page.getByRole("button",{name:"Détecter le piano USB"}).click();
 await page.getByRole("button",{name:"Connecter audio USB"}).click();
 await expect(page.getByText("Audio USB connecté. Son original, sans synthèse.",{exact:true})).toBeVisible();
 await page.getByLabel("Audio Loopback désactivé sur le Yamaha").check();
 await page.getByRole("button",{name:"Fermer",exact:true}).click();
 await page.getByRole("button",{name:"Enregistrer",exact:true}).click();
 await expect(page.getByRole("button",{name:"Fermer la boucle"})).toBeVisible();
 await page.waitForTimeout(1000);
 await page.getByRole("button",{name:"Fermer la boucle"}).click();
 await expect(page.getByText("Couche 1",{exact:true})).toBeVisible();
 await page.getByRole("button",{name:"Stop",exact:true}).click();
 await expect(page.getByRole("button",{name:"Lire la boucle"})).toBeVisible();
 await page.reload();await expect(page.getByText("Couche 1",{exact:true})).toBeVisible();
});
