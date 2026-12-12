import {test,expect} from "@playwright/test";
function matterWav(){
 const rate=24000,n=rate,bytes=Buffer.alloc(44+n*2);
 bytes.write("RIFF",0);bytes.writeUInt32LE(bytes.length-8,4);bytes.write("WAVEfmt ",8);bytes.writeUInt32LE(16,16);bytes.writeUInt16LE(1,20);bytes.writeUInt16LE(1,22);bytes.writeUInt32LE(rate,24);bytes.writeUInt32LE(rate*2,28);bytes.writeUInt16LE(2,32);bytes.writeUInt16LE(16,34);bytes.write("data",36);bytes.writeUInt32LE(n*2,40);
 for(let i=0;i<n;i++)bytes.writeInt16LE(i>1000&&i<19000?Math.round(10000*Math.sin(i*.19)):0,44+i*2);
 return bytes;
}
test("harvest audio locally, retain it after reload and select it for fusion",async({page})=>{
 await page.goto("/");
 await expect(page.getByRole("heading",{name:/PianoMorphoz/})).toBeVisible();
 await page.getByRole("button",{name:"Scanner un MP3/WAV"}).click();
 await page.getByLabel("Fichier audio",{exact:true}).setInputFiles({name:"wood.wav",mimeType:"audio/wav",buffer:matterWav()});
 await expect(page.getByText("wood.wav",{exact:true}).first()).toBeVisible({timeout:15000});
 await expect(page.getByRole("button",{name:"Utiliser dans une fusion"})).toBeVisible();
 await page.reload();
 await page.getByRole("button",{name:"Scanner un MP3/WAV"}).click();
 await page.getByLabel("Mes récoltes").selectOption({label:"wood.wav"});
 await page.getByRole("button",{name:"Utiliser dans une fusion"}).click();
 await expect(page.getByRole("heading",{name:"Fusion · jusqu’à 3 couches"})).toBeVisible();
 await expect(page.getByLabel("Matière récoltée",{exact:true})).toHaveValue(/.+/);
 await expect(page.getByRole("button",{name:"Fabriquer le piano",exact:true})).toBeDisabled();
});
