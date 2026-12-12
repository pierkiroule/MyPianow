import {test,expect} from "@playwright/test";
import {installUsbFixture} from "./usbFixture";
test("one-button connection with no delayed dry piano in wet monitoring",async({page})=>{
 await installUsbFixture(page);page.on("dialog",d=>void d.accept());await page.goto("/?native=1");
 await page.getByRole("button",{name:"Connecter le piano",exact:true}).click();
 await expect(page.getByLabel("Mode d’écoute")).toHaveValue("wet");
 const peak=()=>page.evaluate(()=>{const n=(window as unknown as {__qaContext:{__qaOutput:AnalyserNode}}).__qaContext.__qaOutput,a=new Float32Array(n.fftSize);n.getFloatTimeDomainData(a);return Math.max(...a.map(Math.abs));});
 await page.waitForTimeout(300);expect(await peak()).toBeLessThan(.001);
 // The dry branch is absent, but a selected wet scene MUST reach the output.
 await page.getByRole("button",{name:"Sélectionner Rêverie",exact:true}).click();await page.getByRole("button",{name:"Déclencher Rêverie",exact:true}).click();
 await page.waitForTimeout(4600);expect(await peak()).toBeGreaterThan(.005);
 await page.getByRole("slider",{name:"Volume des effets",exact:true}).fill("150");await page.waitForTimeout(150);expect(await peak()).toBeGreaterThan(.005);
 await page.getByLabel("Mode d’écoute").selectOption("full");await page.waitForTimeout(300);expect(await peak()).toBeGreaterThan(.005);
 await page.getByLabel("Mode d’écoute").selectOption("off");await page.waitForTimeout(100);expect(await peak()).toBeLessThan(.001);
});
test("detect simulated USB feedback and leave output muted",async({page})=>{
 await installUsbFixture(page);page.on("dialog",d=>void d.accept());await page.goto("/?native=1");
 await page.evaluate(()=>{(window as unknown as {__qaLoopback:boolean}).__qaLoopback=true;});
 await page.getByRole("button",{name:"Connecter le piano",exact:true}).click();
 await expect(page.getByText("Retour USB détecté : désactive Audio Loopback (C6), puis réessaie.",{exact:true}).first()).toBeVisible();
 await expect(page.getByRole("button",{name:"Activer les effets",exact:true})).toBeVisible();
 await expect(page.getByLabel("Mode d’écoute")).toHaveValue("off");
 await expect(page.getByRole("button",{name:"Enregistrer",exact:false})).toBeEnabled();
});
test("remember a verified connection and reconnect with one tap without repeated setup prompts",async({page})=>{
 await installUsbFixture(page);let prompts=0;page.on("dialog",d=>{prompts++;void d.accept();});await page.goto("/?native=1");
 await page.getByRole("button",{name:"Connecter le piano",exact:true}).click();
 await expect(page.getByLabel("Mode d’écoute")).toHaveValue("wet");expect(prompts).toBe(1);
 await page.reload();await page.getByRole("button",{name:"Connecter le piano",exact:true}).click();await expect(page.getByLabel("Mode d’écoute")).toHaveValue("wet");expect(prompts).toBe(1);
 await expect(page.getByText("Audio + MIDI connectés",{exact:true})).toBeVisible();
});
test("test tone goes through the actual effects output and confirm piano speakers",async({page})=>{
 await installUsbFixture(page);page.on("dialog",d=>void d.accept());await page.goto("/?native=1");
 await page.getByRole("button",{name:"Connecter le piano",exact:true}).click();
 await expect(page.getByLabel("Mode d’écoute")).toHaveValue("wet");
 await page.getByRole("button",{name:"Tester les enceintes",exact:true}).click();
 const peak=()=>page.evaluate(()=>{const n=(window as unknown as {__qaContext:{__qaOutput:AnalyserNode}}).__qaContext.__qaOutput,a=new Float32Array(n.fftSize);n.getFloatTimeDomainData(a);return Math.max(...a.map(Math.abs));});
 await expect.poll(peak,{intervals:[30,30,30,30,30,30],timeout:800}).toBeGreaterThan(.01);
 await page.getByRole("button",{name:"Oui, le piano",exact:true}).click();await expect(page.getByText("Enceintes confirmées",{exact:true})).toBeVisible();
});