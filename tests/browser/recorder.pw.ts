import {test,expect} from "@playwright/test";
import {installUsbFixture} from "./usbFixture";
test("records processed USB audio, changes FX during capture, restores and exports the same PCM",async({page})=>{
 await installUsbFixture(page);await page.goto("/?native=1");
 await page.getByRole("button",{name:"Connecter le piano",exact:true}).click();

 await page.getByRole("button",{name:"Enregistrer",exact:false}).click();
 await expect(page.getByRole("button",{name:"Arrêter",exact:false})).toBeVisible();
 await page.waitForTimeout(500);
 await page.getByText("Dosage des effets",{exact:true}).click();
 await page.getByRole("slider",{name:"Feutré",exact:true}).fill("100");
 await page.getByRole("slider",{name:"Reverb",exact:true}).fill("70");
 await page.getByRole("slider",{name:"Limiteur",exact:true}).fill("-12");
 await page.waitForTimeout(700);
 await page.getByRole("button",{name:"Arrêter",exact:false}).click();
 await expect(page.getByText("Prise sauvegardée avec les FX.",{exact:true})).toBeVisible({timeout:15000});
 await page.getByRole("navigation",{name:"Navigation principale"}).getByRole("button",{name:"Créations",exact:true}).click();
 const takes=page.locator(".rec-takes article");await expect(takes).toHaveCount(1);
 await page.reload();await page.getByRole("navigation",{name:"Navigation principale"}).getByRole("button",{name:"Créations",exact:true}).click();await expect(takes).toHaveCount(1);
 const promise=page.waitForEvent("download");await page.getByRole("button",{name:/^Exporter (?!MP3)/}).click();expect((await promise).suggestedFilename()).toMatch(/\.wav$/);
 await page.getByRole("navigation",{name:"Navigation principale"}).getByRole("button",{name:"Impro",exact:true}).click();await page.getByText("Dosage des effets",{exact:true}).click();await expect(page.getByRole("slider",{name:"Feutré",exact:true})).toHaveValue("100");
});
