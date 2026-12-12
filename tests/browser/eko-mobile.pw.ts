import {test,expect} from "@playwright/test";
test.use({viewport:{width:393,height:873},isMobile:true,hasTouch:true});
test.beforeEach(async({page})=>{
 await page.addInitScript(()=>{
  localStorage.setItem("ekopiano-welcome-v1","1");
  const calls:number[][]=[];
  const input=Object.assign(new EventTarget(),{id:"in",name:"CLP-825",manufacturer:"Yamaha",state:"connected",connection:"open",type:"input",onmidimessage:null as ((e:unknown)=>void)|null,open:async()=>input,close:async()=>input});
  const output=Object.assign(new EventTarget(),{id:"out",name:"CLP-825",manufacturer:"Yamaha",state:"connected",connection:"open",type:"output",send:(data:number[])=>calls.push(Array.from(data)),clear:()=>{},open:async()=>output,close:async()=>output});
  const access={inputs:new Map([["in",input]]),outputs:new Map([["out",output]]),onstatechange:null,sysexEnabled:false};
  Object.defineProperty(navigator,"requestMIDIAccess",{configurable:true,value:async()=>access});
  Object.assign(window,{ekoMidiCalls:calls,ekoPlay:(data:number[])=>input.onmidimessage?.({data:new Uint8Array(data)}),ekoUnplug:()=>{output.state="disconnected";if(typeof access.onstatechange==="function")(access.onstatechange as ()=>void)();}});
  Math.random=()=>.03;
 });
 await page.goto("/");
});
async function start(page:import("@playwright/test").Page){
 await page.getByRole("button",{name:"Relier mon piano",exact:true}).click();
 await page.getByRole("button",{name:"Relier mon piano",exact:true}).click();
 await expect(page.getByText("Entrée et sortie MIDI reconnues")).toBeVisible();
 await page.evaluate(()=>{const w=window as unknown as {ekoPlay:(d:number[])=>void};w.ekoPlay([144,60,80]);w.ekoPlay([128,60,64]);});
 await page.getByRole("button",{name:"Envoyer deux notes de sondage"}).click();
 await page.getByLabel("J’ai entendu Do puis Sol").check();
 await page.getByRole("button",{name:"Rencontrer les Ekos"}).click();
 await expect(page.getByText("En résonance",{exact:true})).toBeVisible();
}
test("mobile clearing: settings hidden, sheets accessible, selection persists",async({page})=>{
 await expect(page.getByRole("heading",{name:"Ondo•°"})).toBeVisible();
 await expect(page.getByRole("slider")).toHaveCount(0);
 await page.getByRole("button",{name:/^Volume/}).click();
 await expect(page.getByRole("dialog",{name:"Volume des Ékos"})).toBeVisible();
 const volume=page.getByRole("slider",{name:"Volume des Ékos"});await volume.press("End");for(let i=0;i<3;i++)await volume.press("ArrowLeft");
 await page.getByRole("button",{name:"Fermer",exact:true}).click();
 await expect(page.getByRole("dialog")).toHaveCount(0);
 await page.getByRole("button",{name:"Éko suivant"}).click();
 await expect(page.getByRole("heading",{name:"Miro•°"})).toBeVisible();
 await page.reload();
 await expect(page.getByRole("heading",{name:"Miro•°"})).toBeVisible();
 await expect(page.getByRole("button",{name:/Volume.*135/})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 expect(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+10)).toBe(true);
});
test("mock piano: play, add a companion, sleep, adjust relation, disconnect safely",async({page})=>{
 await start(page);
 await page.waitForTimeout(500);
 for(let i=0;i<8;i++){await page.evaluate(n=>{const w=window as unknown as {ekoPlay:(d:number[])=>void};w.ekoPlay([144,n,85]);},60+i);await page.waitForTimeout(130);await page.evaluate(n=>(window as unknown as {ekoPlay:(d:number[])=>void}).ekoPlay([128,n,64]),60+i);}
 await expect.poll(()=>page.evaluate(()=>((window as unknown as {ekoMidiCalls:number[][]}).ekoMidiCalls).filter(d=>d[0]===145&&d[2]>0).length)).toBeGreaterThan(1);
 await expect(page.getByRole("slider")).toHaveCount(0);
 await page.getByRole("button",{name:/^Ékos/}).click();
 await page.getByRole("button",{name:/Nébo•°.*Accueillir/}).click();
 await expect(page.getByRole("button",{name:"Nébo•° · endormir"})).toBeVisible();
 await page.getByRole("button",{name:"Nébo•° · endormir"}).click();
 await expect(page.getByRole("button",{name:"Nébo•° · éveiller"})).toBeVisible();
 await page.getByRole("button",{name:/^Relation/}).click();
 const relationSlider=page.getByRole("slider",{name:"Style de relation musicale"});await relationSlider.press("End");for(let i=0;i<20;i++)await relationSlider.press("ArrowLeft");
 await page.getByRole("button",{name:"Fermer",exact:true}).click();
 await expect(page.getByRole("button",{name:/Relation.*Alternance/})).toBeVisible();
 await page.evaluate(()=>{const w=window as unknown as {ekoPlay:(d:number[])=>void};w.ekoPlay([176,66,127]);});
 await page.waitForTimeout(1000);
 await page.evaluate(()=>{const w=window as unknown as {ekoPlay:(d:number[])=>void};w.ekoPlay([176,66,0]);});
 const relation=await page.evaluate(()=>Number(localStorage.getItem("ekopiano-relation-v1")));
 expect(relation).not.toBe(80);
 await page.evaluate(()=>(window as unknown as {ekoUnplug:()=>void}).ekoUnplug());
 await expect(page.getByRole("heading",{name:"Une trace de cette rencontre"})).toBeVisible();
});
