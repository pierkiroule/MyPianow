import {test,expect} from "@playwright/test";
import {installUsbFixture} from "./usbFixture";
function shortWav(){
 const rate=22050,n=rate,bytes=Buffer.alloc(44+n*2);
 bytes.write("RIFF");bytes.writeUInt32LE(bytes.length-8,4);bytes.write("WAVEfmt ",8);bytes.writeUInt32LE(16,16);bytes.writeUInt16LE(1,20);bytes.writeUInt16LE(1,22);bytes.writeUInt32LE(rate,24);bytes.writeUInt32LE(rate*2,28);bytes.writeUInt16LE(2,32);bytes.writeUInt16LE(16,34);bytes.write("data",36);bytes.writeUInt32LE(n*2,40);
 for(let i=0;i<n;i++)bytes.writeInt16LE(Math.round(1800*Math.sin(i*2*Math.PI*330/rate)),44+i*2);
 return bytes;
}
test("Pianow records score and hardware trigger automations, exports and restores local score",async({page})=>{
 const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));await installUsbFixture(page);
 await page.goto("/?advanced=1");
 const gear=page.getByRole("button",{name:"Configuration USB audio et MIDI"});
 await gear.click();await page.getByRole("button",{name:"Connecter USB MIDI"}).click();
 await page.getByText("Scénarios et déclencheurs avancés (facultatif)",{exact:true}).click();
 const workshop=page.getByRole("region",{name:"Déclencheurs intelligents"});
 await workshop.getByLabel("Importer une bande-son").setInputFiles({name:"poeme-test.wav",mimeType:"audio/wav",buffer:shortWav()});
 await expect(workshop.getByText("poeme-test.wav · 1.0 s")).toBeVisible();
 await workshop.getByRole("button",{name:"+ Déclencheur",exact:true}).click();
 await workshop.getByRole("button",{name:"03 · MIDI"}).click();
 await workshop.getByRole("button",{name:"+ Déclencheur",exact:true}).click();
 await workshop.getByLabel("Cible 1").selectOption("delay");
 await workshop.getByLabel("Activer MIDI, Sense et marqueurs").check();
 await gear.click();
 await page.getByRole("button",{name:/Enregistrer/}).click();
 await expect(page.locator(".voice-effects").getByRole("button",{name:"Reverb"})).toHaveClass("active");
 await page.evaluate(()=>{
  const port=(window as unknown as {__qaMidi:{onmidimessage:(e:{data:Uint8Array})=>void}}).__qaMidi;
  port.onmidimessage({data:new Uint8Array([144,108,90])});
 });
 await expect(page.locator(".voice-effects").getByRole("button",{name:"Delay"})).toHaveClass("active");
 await page.evaluate(()=>{
  const port=(window as unknown as {__qaMidi:{onmidimessage:(e:{data:Uint8Array})=>void}}).__qaMidi;
  port.onmidimessage({data:new Uint8Array([128,108,0])});
 });
 await page.getByRole("button",{name:/Stop/}).click();
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem("mypianow-voice-v1")||"null"));
 expect(saved.tracks[0].events.some((e:{fx?:string;value?:number})=>e.fx==="reverb"&&e.value===.6)).toBe(true);
 expect(saved.tracks[0].events.some((e:{fx?:string;value?:number})=>e.fx==="delay"&&e.value===.6)).toBe(true);
 const download=page.waitForEvent("download");await page.getByRole("button",{name:"WAV",exact:true}).click();expect((await download).suggestedFilename()).toBe("Pianow.wav");
 await page.reload();await gear.click();await page.getByText("Scénarios et déclencheurs avancés (facultatif)",{exact:true}).click();await expect(workshop.getByText("poeme-test.wav · 1.0 s")).toBeVisible();expect(errors).toEqual([]);
});
