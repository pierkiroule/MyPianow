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
test("MorphoPiano mobile navigation and collection",async({page})=>{
 await expect(page.getByRole("heading",{name:"MorphoPiano•°"})).toBeVisible();
 await page.getByRole("button",{name:"Collection",exact:true}).click();
 await expect(page.getByRole("heading",{name:"Collection",exact:true})).toBeVisible();
 await page.getByRole("button",{name:"Marée",exact:true}).click();
 await expect(page.getByRole("heading",{name:"Marée",exact:true})).toBeVisible();
 await page.getByRole("button",{name:"Studio",exact:true}).click();
 await page.getByRole("button",{name:"Dupliquer",exact:true}).click();
 await expect(page.getByRole("heading",{name:"Marée — copie",exact:true})).toBeVisible();
 await page.reload();
 await page.getByRole("button",{name:"Collection",exact:true}).click();
 await expect(page.getByRole("button",{name:"Marée — copie",exact:true})).toBeVisible();
 await page.getByRole("button",{name:"Sessions",exact:true}).click();
 await expect(page.getByRole("heading",{name:"Recording Studio"})).toBeVisible();
 await expect(page.getByRole("button",{name:"Enregistrer",exact:true})).toBeDisabled();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
test("MIDI activation, morphing pedal, FX and safe restoration",async({page})=>{
 await page.getByRole("button",{name:"Relier mon piano",exact:true}).click();
 await page.getByRole("button",{name:"Reprendre le morphing"}).click();
 const calls=()=>page.evaluate(()=>(window as unknown as {ekoMidiCalls:number[][]}).ekoMidiCalls);
 expect((await calls()).some(d=>d[0]===176&&d[1]===122&&d[2]===0)).toBe(true);
 await page.evaluate(()=>{const w=window as unknown as {ekoPlay:(d:number[])=>void};w.ekoPlay([144,60,80]);w.ekoPlay([128,60,0]);w.ekoPlay([176,66,127]);});
 await expect.poll(async()=> (await calls()).some(d=>d[0]===145&&d[1]===60&&d[2]>0)).toBe(true);
 await page.waitForTimeout(500);
 await page.evaluate(()=>(window as unknown as {ekoPlay:(d:number[])=>void}).ekoPlay([176,66,0]));
 const value=await page.getByRole("slider",{name:"Morphing Original Morphose"}).inputValue();
 expect(Number(value)).not.toBe(50);
 await page.getByRole("button",{name:"Restaurer le piano autonome"}).click();
 expect((await calls()).some(d=>d[0]===176&&d[1]===122&&d[2]===127)).toBe(true);
 await page.evaluate(()=>(window as unknown as {ekoUnplug:()=>void}).ekoUnplug());
 await expect(page.getByText("Piano déconnecté.",{exact:true})).toBeVisible();
});
