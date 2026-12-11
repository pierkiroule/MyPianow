import {test,expect} from "@playwright/test";
import {readFile} from "node:fs/promises";
import {installUsbFixture} from "./usbFixture";
test("creation backup restores an independent copy and exports streaming MP3",async({page})=>{
 await installUsbFixture(page);await page.goto("/");
 await page.getByRole("button",{name:"Connecter le piano",exact:true}).click();
 await page.getByRole("button",{name:"Connecter audio USB",exact:true}).click();
 await page.getByRole("button",{name:"Prêt à jouer",exact:true}).click();
 await page.getByRole("button",{name:"Enregistrer",exact:false}).click();await expect(page.getByRole("button",{name:"Arrêter",exact:false})).toBeVisible();
 await page.waitForTimeout(650);await page.getByRole("button",{name:"Arrêter",exact:false}).click();
 await expect(page.getByText("Prise sauvegardée avec les FX.",{exact:true})).toBeVisible({timeout:15000});
 await page.getByRole("navigation",{name:"Navigation principale"}).getByRole("button",{name:"Créations",exact:true}).click();
 const list=page.locator(".rec-takes article");await expect(list).toHaveCount(1);
 const pending=page.waitForEvent("download");await list.first().getByRole("button",{name:"Projet",exact:true}).click();
 const backup=await pending,backupPath=await backup.path();expect(backup.suggestedFilename()).toMatch(/\.pianow$/);expect(backupPath).toBeTruthy();
 const bytes=await readFile(backupPath!);expect(bytes.toString("utf8",0,8)).toBe("PIANOW1\n");
 await page.locator("input[accept='.pianow,application/octet-stream']").setInputFiles({name:"copy.pianow",mimeType:"application/octet-stream",buffer:bytes});
 await expect(list).toHaveCount(2,{timeout:15000});
 const pendingMp3=page.waitForEvent("download");await list.first().getByRole("button",{name:/^Exporter MP3 /}).click();const mp3=await pendingMp3;
 expect(mp3.suggestedFilename()).toMatch(/\.mp3$/);const file=await mp3.path(),audio=await readFile(file!);expect(audio.length).toBeGreaterThan(1000);
 // MPEG frame sync (or optional ID3 header).
 expect(audio[0]===255&&(audio[1]&224)===224||audio.toString("ascii",0,3)==="ID3").toBe(true);
});
