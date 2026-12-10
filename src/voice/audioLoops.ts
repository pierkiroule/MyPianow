import {openDB} from "idb";
export const MAX_SECONDS=30,MAX_LAYERS=6;
export type AudioLayer={id:string;channels:Float32Array[];muted:boolean};
export type AudioProject={rate:number;frames:number;layers:AudioLayer[]};
const db=()=>openDB("pianow-audio-loops-v1",1,{upgrade(d){d.createObjectStore("project");}});
export async function restoreAudio():Promise<AudioProject|null>{const d=await db();try{const p=await d.get("project","active") as AudioProject|undefined;if(!p)return null;if(!Number.isFinite(p.rate)||p.rate<8000||p.rate>192000||!Number.isInteger(p.frames)||p.frames<1||p.frames>p.rate*MAX_SECONDS||!Array.isArray(p.layers)||!p.layers.length||p.layers.length>MAX_LAYERS||!p.layers.every(l=>typeof l.id==="string"&&typeof l.muted==="boolean"&&l.channels.length===2&&l.channels.every(c=>c instanceof Float32Array&&c.length===p.frames)))throw Error("Boucle sauvegardée invalide.");return p;}finally{d.close();}}
export async function persistAudio(p:AudioProject|null){const d=await db();try{if(p)await d.put("project",p,"active");else await d.delete("project","active");}finally{d.close();}}
export function audioBuffer(ctx:BaseAudioContext,p:AudioProject,l:AudioLayer){
 const b=ctx.createBuffer(2,p.frames,p.rate);
 for(let c=0;c<2;c++){
  const data=b.getChannelData(c);data.set(l.channels[c]);
  // Very short seam fade suppresses clicks without changing the source pitch or tempo.
  const n=Math.min(Math.round(p.rate*.003),Math.floor(data.length/2));
  for(let i=0;i<n;i++){data[i]*=i/n;data[data.length-1-i]*=i/n;}
 }return b;
}
export function collect(parts:Float32Array[][],frames:number):Float32Array[]{
 const channels=[new Float32Array(frames),new Float32Array(frames)];let pos=0;
 for(const chunk of parts){const count=Math.min(chunk[0].length,frames-pos);if(count<=0)break;for(let c=0;c<2;c++)channels[c].set(chunk[c].subarray(0,count),pos);pos+=count;}
 if(pos!==frames)throw Error("Capture audio incomplète.");return channels;
}
