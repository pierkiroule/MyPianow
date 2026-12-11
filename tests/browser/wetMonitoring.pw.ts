import {test,expect} from "@playwright/test";
import {installUsbFixture} from "./usbFixture";
test("one-button connection with no delayed dry piano in wet monitoring",async({page})=>{
 await installUsbFixture(page);page.on("dialog",d=>void d.accept());await page.goto("/");
 await page.getByRole("button",{name:"Connecter le piano",exact:true}).click();
 await expect(page.getByLabel("Mode d’écoute")).toHaveValue("wet");
 const peak=()=>page.evaluate(()=>{const n=(window as unknown as {__qaContext:{__qaOutput:AnalyserNode}}).__qaContext.__qaOutput,a=new Float32Array(n.fftSize);n.getFloatTimeDomainData(a);return Math.max(...a.map(Math.abs));});
 await page.waitForTimeout(300);expect(await peak()).toBeLessThan(.001);
 await page.getByLabel("Mode d’écoute").selectOption("full");await page.waitForTimeout(300);expect(await peak()).toBeGreaterThan(.005);
 await page.getByLabel("Mode d’écoute").selectOption("off");await page.waitForTimeout(100);expect(await peak()).toBeLessThan(.001);
});
test("detect simulated USB feedback and leave output muted",async({page})=>{
 await installUsbFixture(page);page.on("dialog",d=>void d.accept());await page.goto("/");
 await page.evaluate(()=>{(window as unknown as {__qaLoopback:boolean}).__qaLoopback=true;});
 await page.getByRole("button",{name:"Connecter le piano",exact:true}).click();
 await expect(page.getByText("Retour USB détecté : désactive Audio Loopback (C6), puis réessaie.",{exact:true})).toBeVisible();
 await expect(page.getByLabel("Mode d’écoute")).toHaveValue("off");
 await expect(page.getByRole("button",{name:"Enregistrer",exact:false})).toBeEnabled();
});