import {openDB} from "idb";
export type ScoreMeta={name:string;duration:number;volume:number;include:boolean};
export type ScoreAsset={blob:Blob;meta:ScoreMeta};
const LIMIT=30*1024*1024;
const db=()=>openDB("pianow-score-v1",1,{upgrade(d){d.createObjectStore("score");}});
export async function readScore():Promise<ScoreAsset|null>{const d=await db();try{return (await d.get("score","active"))||null;}finally{d.close();}}
export async function saveScore(asset:ScoreAsset|null){const d=await db();try{if(asset)await d.put("score",asset,"active");else await d.delete("score","active");}finally{d.close();}}
export async function decodeScore(ctx:BaseAudioContext,blob:Blob){if(!blob.size||blob.size>LIMIT)throw Error("Fichier audio limité à 30 Mo.");const buffer=await ctx.decodeAudioData(await blob.arrayBuffer());if(!Number.isFinite(buffer.duration)||buffer.duration<=0||buffer.duration>180)throw Error("Bande-son limitée à 3 minutes.");return buffer;}
export function scoreSource(ctx:BaseAudioContext,out:AudioNode,buffer:AudioBuffer,meta:ScoreMeta,start:number){const source=ctx.createBufferSource(),gain=ctx.createGain();source.buffer=buffer;gain.gain.value=meta.volume;source.connect(gain).connect(out);source.onended=()=>{source.disconnect();gain.disconnect();};source.start(start);return source;}
export function peaks(buffer:AudioBuffer,count=160){const data=buffer.getChannelData(0),out:number[]=[];for(let i=0;i<count;i++){const start=Math.floor(i*data.length/count),end=Math.floor((i+1)*data.length/count);let p=0;for(let j=start;j<end;j+=Math.max(1,Math.floor((end-start)/1000)))p=Math.max(p,Math.abs(data[j]));out.push(p);}return out;}
