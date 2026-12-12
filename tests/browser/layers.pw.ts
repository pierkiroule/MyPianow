import {test,expect} from "@playwright/test";
import {installUsbFixture} from "./usbFixture";
test("record a second independent layer over the first and create a final mix",async({page})=>{
 await installUsbFixture(page);page.on("dialog",d=>void d.accept());await page.goto("/?native=1");
 await page.getByRole("button",{name:"Connecter le piano",exact:true}).click();
 await expect(page.getByLabel("Mode d’écoute")).toHaveValue("wet");
 await page.getByRole("button",{name:"Enregistrer",exact:false}).click();await expect(page.getByRole("button",{name:"Arrêter",exact:false})).toBeVisible();await page.waitForTimeout(1000);await page.getByRole("button",{name:"Arrêter",exact:false}).click();
 await expect(page.getByText("Prise sauvegardée avec les FX.",{exact:true})).toBeVisible({timeout:15000});
 await page.getByRole("navigation",{name:"Navigation principale"}).getByRole("button",{name:"Créations",exact:true}).click();
 await page.locator(".rec-takes article").first().getByRole("button",{name:"Superposer",exact:true}).click();
 await expect(page.getByRole("region",{name:"Studio multipiste"})).toBeVisible();
 await page.getByRole("button",{name:"Enregistrer une piste",exact:false}).click();
 await expect(page.getByText("Superposition en cours · joue sur les pistes.",{exact:true})).toBeVisible({timeout:15000});
 await page.waitForTimeout(1400);await page.getByRole("button",{name:"Arrêter",exact:false}).click();
 await expect(page.locator(".layer-tracks article")).toHaveCount(2,{timeout:15000});
 await page.getByRole("slider",{name:"Volume piste 2",exact:true}).fill(".5");await page.getByRole("button",{name:"Créer le mix final",exact:true}).click();
 await expect(page.locator(".rec-takes article")).toHaveCount(3,{timeout:15000});
 await page.reload();await page.getByRole("navigation",{name:"Navigation principale"}).getByRole("button",{name:"Créations",exact:true}).click();await page.getByRole("button",{name:/ · 2 pistes$/}).click();await expect(page.locator(".layer-tracks article")).toHaveCount(2);
});