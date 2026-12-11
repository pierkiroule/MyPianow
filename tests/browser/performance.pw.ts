import {test,expect} from "@playwright/test";
import {installUsbFixture} from "./usbFixture";
test("mobile navigation, CC66 pedal and non-destructive MIDI correction",async({page})=>{
 await installUsbFixture(page);page.on("dialog",d=>void d.accept());await page.goto("/");
 await page.evaluate(()=>{
  const w=window as unknown as {__qaMidi:EventTarget&{id:string;onmidimessage?:(e:{data:Uint8Array})=>void};__qaSent:number[][]};
  w.__qaSent=[];
  const output={id:"qa-out",name:"QA Yamaha output",state:"connected",connection:"open",type:"output",open:async()=>output,clear:()=>{},send:(data:number[])=>w.__qaSent.push(Array.from(data))};
  Object.defineProperty(navigator,"requestMIDIAccess",{configurable:true,value:async()=>({inputs:new Map([[w.__qaMidi.id,w.__qaMidi]]),outputs:new Map([[output.id,output]]),onstatechange:null})});
 });
 await page.getByRole("button",{name:"Connecter le piano",exact:true}).click();
 await expect(page.getByRole("button",{name:"Enregistrer",exact:false})).toBeEnabled();await page.getByRole("button",{name:"Configuration USB",exact:true}).click();
 await expect(page.getByLabel("Sortie MIDI",{exact:true})).toHaveValue("qa-out");
 await page.getByRole("button",{name:"Réserver la pédale centrale · Yamaha automatique",exact:true}).click();await page.getByRole("button",{name:"Fermer",exact:true}).click();

 const send=async(data:number[])=>page.evaluate(d=>{const w=window as unknown as {__qaMidi:{onmidimessage:(e:{data:Uint8Array})=>void}};w.__qaMidi.onmidimessage({data:new Uint8Array(d)});},data);
 // The central controller is reserved. Short taps do not change scene.
 await send([176,66,127]);await page.waitForTimeout(100);await send([176,66,0]);
 await expect(page.locator(".morpho-mode")).toHaveText("Mode Piano");
 await send([176,66,127]);await expect(page.locator(".morpho-mode")).toHaveText("Défilement…");
 await expect(page.locator(".morpho-bubble.focus")).toContainText("Intime");
 await send([176,66,0]);await expect(page.locator(".morpho-bubble.focus")).toContainText("En cours");
 await expect(page.locator(".morpho-mode")).toHaveText("Mode Piano");
 await send([176,64,127]);await send([176,64,0]);await send([176,67,127]);await send([176,67,0]);
 await page.getByRole("button",{name:"Enregistrer",exact:false}).click();await expect(page.getByRole("button",{name:"Arrêter",exact:false})).toBeVisible();
 await send([144,60,90]);await page.waitForTimeout(350);await send([128,60,64]);await page.waitForTimeout(200);
 await page.getByRole("button",{name:"Arrêter",exact:false}).click();
 await expect(page.getByText("Prise sauvegardée avec les FX.",{exact:true})).toBeVisible({timeout:15000});
 const nav=page.getByRole("navigation",{name:"Navigation principale"});await nav.getByRole("button",{name:"Créations",exact:true}).click();
 await page.locator(".rec-takes article").getByRole("button",{name:"Retoucher",exact:true}).click();
 await page.getByRole("button",{name:/^Do 4 à/}).click();
 await page.locator(".editor-note>div").filter({hasText:"Hauteur"}).getByRole("button",{name:"+",exact:true}).click();
 await expect(page.locator(".editor-note strong")).toHaveText("Do♯ 4");
 await page.getByRole("button",{name:"Revenir à l’original",exact:true}).click();
 await expect(page.locator(".editor-note strong")).toHaveText("Do 4");
 const sent=await page.evaluate(()=>(window as unknown as {__qaSent:number[][]}).__qaSent);
 expect(sent.some(d=>d[0]===144&&d[1]===60)).toBe(true);
 expect(sent.filter(d=>d[0]===176&&d[1]===66&&d[2]===127)).toHaveLength(0);expect(sent.some(d=>d[0]===176&&d[1]===122&&d[2]===0)).toBe(true);expect(sent.some(d=>d[0]===176&&d[1]===64&&d[2]===127)).toBe(true);expect(sent.some(d=>d[0]===176&&d[1]===67&&d[2]===127)).toBe(true);await nav.getByRole("button",{name:"Jouer",exact:true}).click();await page.getByRole("button",{name:"Configuration USB",exact:true}).click();await page.getByLabel("Retour MIDI · pédale centrale").uncheck();expect(await page.evaluate(()=>(window as unknown as {__qaSent:number[][]}).__qaSent.some(d=>d[0]===176&&d[1]===122&&d[2]===127))).toBe(true);
});
