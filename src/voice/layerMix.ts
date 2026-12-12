import {iterateRecordingChunks,beginRecording,appendRecording,endRecording,deleteRecording,checkStorage} from "./recordingStore";
import type {Recording} from "./recordingStore";
export type Layer={takeId:string;offset:number;volume:number;muted:boolean};
export type LayerProject={id:string;name:string;tracks:Layer[]};
export const MAX_LAYERS=6,MAX_LAYER_SECONDS=180;
const KEY="pianow-layers-v1";
export function readLayers():LayerProject[]{try{const raw=JSON.parse(localStorage.getItem(KEY)||"[]");return Array.isArray(raw)?raw.filter(p=>p&&typeof p.id==="string"&&typeof p.name==="string"&&Array.isArray(p.tracks)&&p.tracks.length>0&&p.tracks.length<=MAX_LAYERS&&p.tracks.every((t:Layer)=>t&&typeof t.takeId==="string"&&Number.isFinite(t.offset)&&Math.abs(t.offset)<=2&&Number.isFinite(t.volume)&&t.volume>=0&&t.volume<=1&&typeof t.muted==="boolean")):[];}catch{return [];}}
export function writeLayers(projects:LayerProject[]){localStorage.setItem(KEY,JSON.stringify(projects));}
export function newLayerProject(t:Recording):LayerProject{return {id:crypto.randomUUID(),name:t.name||"Superposition "+new Date(t.created).toLocaleDateString("fr-FR"),tracks:[{takeId:t.id,offset:0,volume:.8,muted:false}]};}
export function layerDuration(p:LayerProject,takes:Recording[]){return Math.max(0,...p.tracks.map(l=>{const t=takes.find(t=>t.id===l.takeId);if(!t)throw Error("Une piste est introuvable.");return t.frames/t.rate+l.offset;}));}
export async function buildLayerMix(ctx:BaseAudioContext,p:LayerProject,takes:Recording[],onProgress?:(n:number)=>void){
 const duration=layerDuration(p,takes),rate=ctx.sampleRate;
 if(!duration||duration>MAX_LAYER_SECONDS+.001)throw Error("Superposition limitée à 3 minutes.");
 const frames=Math.ceil(duration*rate),out=ctx.createBuffer(2,frames,rate),dest=[out.getChannelData(0),out.getChannelData(1)];
 const active=p.tracks.filter(l=>!l.muted&&l.volume>0);
 // Stream source chunks. Allocate one stereo mix, not one decoded buffer per track.
 for(let k=0;k<active.length;k++){
  const l=active[k],t=takes.find(t=>t.id===l.takeId)!;let base=0,previous:Float32Array[]|null=null;
  const add=(channels:Float32Array[],start:number,next?:Float32Array[])=>{
   const n=channels[0].length,ratio=t.rate/rate,shift=l.offset*rate,first=Math.max(0,Math.ceil(start/ratio+shift)),last=Math.min(frames,Math.ceil((start+n)/ratio+shift));
   for(let i=first;i<last;i++){const pos=Math.max(0,(i-shift)*ratio-start),j=Math.min(n-1,Math.floor(pos)),f=pos-j;for(let c=0;c<2;c++){const a=channels[c][j],b=j+1<n?channels[c][j+1]:next?.[c]?.[0]??a;dest[c][i]+=(a+(b-a)*f)*l.volume;}}
  };
  for await(const c of iterateRecordingChunks(t)){if(previous){add(previous,base,c);base+=previous[0].length;}previous=c;}
  if(previous)add(previous,base);
  onProgress?.((k+1)/Math.max(1,active.length));
 }
 // Uniform peak normalization preserves relative balance without clipping.
 let peak=0;for(let i=0;i<frames;i++)peak=Math.max(peak,Math.abs(dest[0][i]),Math.abs(dest[1][i]));
 const gain=peak>.89?.89/peak:1;if(gain<1)for(let c=0;c<2;c++)for(let i=0;i<frames;i++)dest[c][i]*=gain;
 return out;
}
export async function saveLayerMix(buffer:AudioBuffer,name:string){
 await checkStorage(buffer.sampleRate,buffer.duration);let take=await beginRecording(buffer.sampleRate,"Mix multipiste",{name:name+" · Mix"});
 try{for(let i=0;i<buffer.length;i+=8192){const n=Math.min(buffer.length,i+8192);take=await appendRecording(take,[buffer.getChannelData(0).slice(i,n),buffer.getChannelData(1).slice(i,n)]);}return await endRecording(take,false);}catch(e){await deleteRecording(take.id).catch(()=>{});throw e;}
}
