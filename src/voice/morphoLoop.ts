import {iterateRecordingChunks,beginRecording,appendRecording,endRecording,deleteRecording,checkStorage} from "./recordingStore";
import type {Recording} from "./recordingStore";
import {makeDrum,stepTime,restoreDrums} from "./drumEngine";
export type LoopLayer={takeId:string;name:string;volume:number};
export type LoopSet={id:string;name:string;bpm:number;bars:1|2;layers:LoopLayer[]};
export type LoopChoice={id:string;levels:number[]};
export const MAX_LOOP_LAYERS=3;
const KEY="morpho-loop-bank-v1";
export const newLoop=():LoopSet=>({id:crypto.randomUUID(),name:"Nouvelle boucle",bpm:92,bars:1,layers:[]});
export function baseSeconds(p:LoopSet){return p.bars*4*60/p.bpm;}
export function layerFrames(p:LoopSet,index:number,rate:number){return Math.round(baseSeconds(p)*rate)*2**index;}
export function loadLoops():LoopSet[]{try{const v=JSON.parse(localStorage.getItem(KEY)||"[]");return Array.isArray(v)?v.filter(p=>p&&typeof p.id==="string"&&typeof p.name==="string"&&Number.isFinite(p.bpm)&&p.bpm>=40&&p.bpm<=220&&[1,2].includes(p.bars)&&Array.isArray(p.layers)&&p.layers.length<=3&&p.layers.every((l:LoopLayer)=>l&&typeof l.takeId==="string"&&typeof l.name==="string"&&Number.isFinite(l.volume)&&l.volume>=0&&l.volume<=1)):[];}catch{return [];}}
export function saveLoops(p:LoopSet[]){localStorage.setItem(KEY,JSON.stringify(p));}
export async function makeLoopBuffers(ctx:BaseAudioContext,p:LoopSet,takes:Recording[]):Promise<AudioBuffer[]>{
 const rate=ctx.sampleRate;
 return Promise.all(p.layers.map(async(l,i)=>{
  const t=takes.find(t=>t.id===l.takeId);if(!t||t.status==="recording")throw Error("Source de boucle introuvable : "+l.name);
  const frames=layerFrames(p,i,rate),buffer=ctx.createBuffer(2,frames,rate),dst=[buffer.getChannelData(0),buffer.getChannelData(1)],ratio=t.rate/rate;
  let start=0,previous:Float32Array[]|null=null;
  const copy=(c:Float32Array[],next?:Float32Array[])=>{const first=Math.max(0,Math.ceil(start/ratio)),last=Math.min(frames,Math.ceil((start+c[0].length)/ratio));for(let n=first;n<last;n++){const pos=n*ratio-start,j=Math.min(c[0].length-1,Math.floor(pos)),f=pos-j;for(let ch=0;ch<2;ch++)dst[ch][n]=c[ch][j]+((c[ch][j+1]??next?.[ch]?.[0]??c[ch][j])-c[ch][j])*f;}start+=c[0].length;};
  for await(const c of iterateRecordingChunks(t)){if(previous)copy(previous,c);previous=c;if(start/ratio>=frames)break;}
  if(previous&&start/ratio<frames)copy(previous);
  // Tiny edge fades avoid clicks at the wrap point without altering the period.
  const edge=Math.min(Math.round(rate*.003),Math.floor(frames/2));for(const c of dst)for(let n=0;n<edge;n++){const g=n/Math.max(1,edge);c[n]*=g;c[frames-1-n]*=g;}
  return buffer;
 }));
}
export async function storeLoopAudio(buffer:AudioBuffer,name:string){
 await checkStorage(buffer.sampleRate,buffer.duration);let t=await beginRecording(buffer.sampleRate,"Couche Morpho Loop",{name});
 try{for(let i=0;i<buffer.length;i+=8192){t=await appendRecording(t,[buffer.getChannelData(0).slice(i,i+8192),buffer.getChannelData(1).slice(i,i+8192)]);}return await endRecording(t,false);}catch(e){await deleteRecording(t.id).catch(()=>{});throw e;}
}
export async function renderLoopDrums(p:LoopSet,index:number,rate:number){
 const kit=await restoreDrums(),frames=layerFrames(p,index,rate),ctx=new OfflineAudioContext(2,frames,rate),steps=p.bars*16*2**index;
 if(!kit.pattern.tracks.some(t=>!t.muted&&t.steps.some(Boolean)))throw Error("Programme d'abord un rythme dans les pads.");
 const samples=Array.from({length:8},(_,slot)=>{const a=kit.samples.find(x=>x.slot===slot);if(!a)return makeDrum(ctx,slot);const b=ctx.createBuffer(a.channels.length,a.channels[0].length,a.rate);a.channels.forEach((c,i)=>b.getChannelData(i).set(c));return b;});
 for(let n=0;n<steps;n++)kit.pattern.tracks.forEach((t,i)=>{if(t.muted||!t.steps[n%16])return;const s=ctx.createBufferSource(),g=ctx.createGain();s.buffer=samples[i];g.gain.value=t.volume*.32;s.connect(g).connect(ctx.destination);s.start(stepTime(n,p.bpm,kit.pattern.swing));});
 return ctx.startRendering();
}
export class LoopTransport{
 private groups=new Map<string,{origin:number;nodes:{source:AudioBufferSourceNode;gain:GainNode;from:number;to:number;at:number;end:number}[];timer?:ReturnType<typeof setTimeout>}>();
 constructor(private ctx:AudioContext,private bus:AudioNode){}
 private stopGroup(id:string){const g=this.groups.get(id);if(!g)return;clearTimeout(g.timer);for(const n of g.nodes){try{n.source.stop();}catch{}n.source.disconnect();n.gain.disconnect();}this.groups.delete(id);}
 stop(){for(const id of [...this.groups.keys()])this.stopGroup(id);}
 private fade(n:{gain:GainNode;from:number;to:number;at:number;end:number},to:number,now:number,seconds:number){const p=n.end<=n.at?1:Math.max(0,Math.min(1,(now-n.at)/(n.end-n.at))),from=n.from+(n.to-n.from)*p;n.gain.gain.cancelScheduledValues(now);n.gain.gain.setValueAtTime(from,now);n.gain.gain.linearRampToValueAtTime(to,now+seconds);Object.assign(n,{from,to,at:now,end:now+seconds});}
 apply(id:string|null,buffers:AudioBuffer[],levels:number[],fade:number,at?:number){
  const now=this.ctx.currentTime,start=Math.max(now+.025,at??0),seconds=Math.max(.025,fade);
  for(const [key,g] of this.groups){clearTimeout(g.timer);if(key===id)continue;for(const n of g.nodes)this.fade(n,0,now,seconds);g.timer=setTimeout(()=>this.stopGroup(key),(seconds+.12)*1000);}
  if(!id||!buffers.length)return;
  let g=this.groups.get(id);
  if(g&&g.nodes.length!==buffers.length){this.stopGroup(id);g=undefined;}
  if(!g){const nodes=buffers.map(b=>{const source=this.ctx.createBufferSource(),gain=this.ctx.createGain();source.buffer=b;source.loop=true;source.loopEnd=b.duration;gain.gain.value=0;source.connect(gain).connect(this.bus);source.start(start);return {source,gain,from:0,to:0,at:start,end:start};});g={origin:start,nodes};this.groups.set(id,g);}
  // Same loop set retains phase across changes; gains are independent.
  g.nodes.forEach((n,i)=>this.fade(n,Math.max(0,Math.min(1,levels[i]??0))*.65,Math.max(now,g!.origin),seconds));
  return g.origin;
 }
}
