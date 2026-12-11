// SPDX-License-Identifier: LGPL-3.0-only
/// <reference lib="webworker" />
import {Mp3Encoder} from "@breezystack/lamejs";
let encoder:Mp3Encoder|undefined,parts:Uint8Array<ArrayBuffer>[]=[],left=new Int16Array(1152),right=new Int16Array(1152),fill=0;
function emit(){if(!encoder||!fill)return;const out=encoder.encodeBuffer(left.subarray(0,fill),right.subarray(0,fill));if(out.length)parts.push(new Uint8Array(out));fill=0;}
self.onmessage=(event:MessageEvent<{type:string;rate?:number;channels?:Float32Array[]}>)=>{
 try{const m=event.data;if(m.type==="init"){if(![32000,44100,48000].includes(m.rate||0))throw Error("MP3 disponible à 32, 44,1 et 48 kHz. Utilise WAV pour les autres fréquences.");encoder=new Mp3Encoder(2,m.rate!,320);parts=[];fill=0;self.postMessage({ack:true});}
 else if(m.type==="block"){if(!encoder||m.channels?.length!==2||m.channels[0].length!==m.channels[1].length)throw Error("Bloc MP3 invalide.");for(let i=0;i<m.channels[0].length;i++){left[fill]=Math.round(Math.max(-1,Math.min(1,m.channels[0][i]))*32767);right[fill]=Math.round(Math.max(-1,Math.min(1,m.channels[1][i]))*32767);if(++fill===1152)emit();}self.postMessage({ack:true});}
 else if(m.type==="end"){if(!encoder)throw Error("Encodeur non initialisé.");emit();const tail=encoder.flush();if(tail.length)parts.push(new Uint8Array(tail));self.postMessage({blob:new Blob(parts,{type:"audio/mpeg"})});encoder=undefined;parts=[];}}
 catch(e){self.postMessage({error:e instanceof Error?e.message:String(e)});}
};
