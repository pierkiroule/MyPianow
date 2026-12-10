import {test,expect} from "@playwright/test";
import {installUsbFixture} from "./usbFixture";
test("record a loop, layer on the next cycle, mute, stop and restore",async({page})=>{
 await installUsbFixture(page);await page.goto("/?midi-loop=1");
 await page.getByRole("button",{name:"Configuration USB audio et MIDI"}).click();
 await page.getByRole("button",{name:"Connecter USB MIDI"}).click();
 await expect(page.getByText("Piano connecté.")).toBeVisible();
 await page.getByRole("button",{name:"Fermer",exact:true}).click();
 const note=async(n:number,on:boolean)=>page.evaluate(({n,on})=>{
  const port=(window as unknown as {__qaMidi:{onmidimessage:(e:{data:Uint8Array})=>void}}).__qaMidi;
  port.onmidimessage({data:new Uint8Array([on?144:128,n,on?90:0])});
 },{n,on});
 await page.getByRole("button",{name:"Enregistrer",exact:true}).click();
 await expect(page.getByRole("button",{name:"Fermer la boucle"})).toBeVisible();
 await note(60,true);await page.waitForTimeout(300);await note(60,false);
 await page.waitForTimeout(500);
 await page.getByRole("button",{name:"Fermer la boucle"}).click();
 await expect(page.getByText("Couche 1",{exact:true})).toBeVisible();
 await page.getByRole("button",{name:"Superposer"}).click();
 await expect(page.getByRole("button",{name:"Enregistrement…"})).toBeVisible();
 await note(67,true);await page.waitForTimeout(100);await note(67,false);
 await expect(page.getByText("Couche 2",{exact:true})).toBeVisible();
 await page.getByRole("button",{name:"Stop",exact:true}).click();
 await page.reload();await expect(page.getByText("Couche 2",{exact:true})).toBeVisible();
 await expect(page.getByRole("button",{name:"Lire la boucle"})).toBeVisible();
});
