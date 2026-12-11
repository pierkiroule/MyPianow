import {openDB,type DBSchema} from "idb";
export type DrumTrack={name:string;steps:boolean[];volume:number;muted:boolean};
export type DrumPattern={tracks:DrumTrack[];bpm:number;swing:number};
export type DrumSample={slot:number;name:string;rate:number;channels:Float32Array[]};
const names=["Kick","Snare","Hi-hat","Clap","Tom","Rim","Shaker","Perc"];
export const freshPattern=():DrumPattern=>({bpm:92,swing:0,tracks:names.map(name=>({name,steps:Array(16).fill(false),volume:.75,muted:false}))});
export const stepTime=(step:number,bpm:number,swing:number)=>step*60/bpm/4+(step%2)*60/bpm/4*swing*.5;
export function quantizedStep(elapsed:number,bpm:number,swing:number){const n=Math.round(elapsed/(60/bpm/4));let best=n,d=Infinity;for(let i=Math.max(0,n-1);i<=n+1;i++){const e=Math.abs(stepTime(i,bpm,swing)-elapsed);if(e<d){best=i;d=e;}}return ((best%16)+16)%16;}
export function cleanPattern(p:unknown):DrumPattern{
 const value=p as DrumPattern,base=freshPattern();
 if(!value||!Array.isArray(value.tracks)||value.tracks.length!==8)return base;
 return {bpm:Number.isFinite(value.bpm)?Math.max(40,Math.min(220,value.bpm)):92,swing:Number.isFinite(value.swing)?Math.max(0,Math.min(.6,value.swing)):0,tracks:base.tracks.map((t,i)=>{const a=value.tracks[i];return a?{name:typeof a.name==="string"?a.name.slice(0,36):t.name,steps:Array.from({length:16},(_,j)=>a.steps?.[j]===true),volume:Number.isFinite(a.volume)?Math.max(0,Math.min(1,a.volume)):.75,muted:a.muted===true}:t;})};
}
interface Schema extends DBSchema {samples:{key:number;value:DrumSample};patterns:{key:string;value:DrumPattern}}
let db:ReturnType<typeof openDB<Schema>>|undefined;
const database=()=>db??=openDB<Schema>("pianow-drums-v1",1,{upgrade(d){d.createObjectStore("samples",{keyPath:"slot"});d.createObjectStore("patterns");}});
export async function restoreDrums(){const d=await database();return {pattern:cleanPattern(await d.get("patterns","active")),samples:(await d.getAll("samples")).filter(validSample)};}
export async function savePattern(p:DrumPattern){await (await database()).put("patterns",p,"active");}
export async function saveSample(s:DrumSample){if(!validSample(s))throw Error("Sample audio invalide.");await (await database()).put("samples",s);}
export async function resetSample(slot:number){await (await database()).delete("samples",slot);}
export async function storePattern(id:string,p:DrumPattern){await (await database()).put("patterns",p,id);}
export async function savedPatterns(){const d=await database();return (await d.getAllKeys("patterns")).filter(k=>k!=="active");}
export async function recallPattern(id:string){return cleanPattern(await (await database()).get("patterns",id));}
function validSample(s:DrumSample){return Number.isInteger(s?.slot)&&s.slot>=0&&s.slot<8&&typeof s.name==="string"&&Number.isFinite(s.rate)&&s.rate>=8000&&s.rate<=192000&&Array.isArray(s.channels)&&s.channels.length>=1&&s.channels.length<=2&&s.channels.every(c=>c instanceof Float32Array&&c.length===s.channels[0].length&&c.length>0&&c.length<=s.rate*8);}
export function sampleFromBuffer(slot:number,name:string,b:AudioBuffer):DrumSample{
 if(b.duration>8.01)throw Error("Sample limité à 8 secondes.");
 return {slot,name:name.slice(0,36),rate:b.sampleRate,channels:Array.from({length:Math.min(2,b.numberOfChannels)},(_,i)=>new Float32Array(b.getChannelData(i)))};
}
// Original synthesized percussion sounds; no external sample packs or network.
export function makeDrum(ctx:BaseAudioContext,slot:number){
 const durations=[.36,.19,.075,.22,.3,.085,.14,.12],n=Math.ceil(ctx.sampleRate*durations[slot]),b=ctx.createBuffer(1,n,ctx.sampleRate),a=b.getChannelData(0);let seed=123456+slot*557,phase=0,previous=0;
 for(let i=0;i<n;i++){const t=i/ctx.sampleRate;seed=(Math.imul(seed,1664525)+1013904223)|0;const noise=(seed>>>0)/2147483648-1,high=noise-previous;previous=noise;let v=0;
  if(slot===0){phase+=2*Math.PI*(48+105*Math.exp(-t*48))/ctx.sampleRate;v=Math.sin(phase)*Math.exp(-t*12)*.85;}
  if(slot===1)v=(noise*.65+Math.sin(2*Math.PI*180*t)*.35*Math.exp(-t*25))*Math.exp(-t*25);
  if(slot===2)v=high*.42*Math.exp(-t*60);
  if(slot===3)v=high*.35*(Math.exp(-t*55)+.6*Math.exp(-Math.max(0,t-.025)*45)*(t>.025?1:0));
  if(slot===4){phase+=2*Math.PI*(95+80*Math.exp(-t*28))/ctx.sampleRate;v=Math.sin(phase)*.7*Math.exp(-t*15);}
  if(slot===5)v=(Math.sin(2*Math.PI*780*t)*.55+noise*.2)*Math.exp(-t*65);
  if(slot===6)v=high*.28*Math.exp(-t*26)*(0.6+.4*Math.sin(t*180));
  if(slot===7)v=(Math.sin(2*Math.PI*320*t)*.65+Math.sin(2*Math.PI*530*t)*.2)*Math.exp(-t*38);
  a[i]=v*Math.min(1,i/Math.max(1,ctx.sampleRate*.001))*Math.min(1,(n-i)/Math.max(1,ctx.sampleRate*.004));
 }return b;
}
export class DrumEngine{
 private buffers:AudioBuffer[];private voices=new Set<AudioBufferSourceNode>();private pendingHits=new Map<AudioBufferSourceNode,{at:number;slot:number;volume:number}>();private clockBpm=92;private clockSwing=0;private timer:ReturnType<typeof setInterval>|undefined;private next=0;private origin=0;private playing=false;private scheduled:{step:number;at:number}[]=[];private shown=-1;
 onStep?:(step:number)=>void;onStop?:()=>void;onHit?:(slot:number,at:number,volume:number)=>void;
 constructor(private ctx:AudioContext,private output:AudioNode,private pattern:()=>DrumPattern){this.buffers=Array.from({length:8},(_,i)=>makeDrum(ctx,i));}
 setSample(s:DrumSample){const b=this.ctx.createBuffer(s.channels.length,s.channels[0].length,s.rate);s.channels.forEach((c,i)=>b.getChannelData(i).set(c));this.buffers[s.slot]=b;}
 reset(slot:number){this.buffers[slot]=makeDrum(this.ctx,slot);}
 hit(slot:number,at=this.ctx.currentTime,volume?:number){const t=this.pattern().tracks[slot];if(!t||(volume===undefined&&t.muted)||this.ctx.state!=="running")return;
  if(this.voices.size>=48)return;
  const source=this.ctx.createBufferSource(),g=this.ctx.createGain();source.buffer=this.buffers[slot];const level=volume??t.volume;g.gain.value=level*.32;source.connect(g).connect(this.output);this.voices.add(source);source.onended=()=>{this.flushHits();this.pendingHits.delete(source);this.voices.delete(source);source.disconnect();g.disconnect();};const when=Math.max(at,this.ctx.currentTime);source.start(when);if(this.onHit){if(when<=this.ctx.currentTime)this.onHit(slot,when,level);else this.pendingHits.set(source,{at:when,slot,volume:level});}
 }
 start(){this.stop(false);const p=this.pattern();this.clockBpm=p.bpm;this.clockSwing=p.swing;this.playing=true;this.origin=this.ctx.currentTime+.10;this.next=0;this.schedule();this.timer=setInterval(()=>this.schedule(),20);}
 private flushHits(){const now=this.ctx.currentTime;for(const [source,h] of this.pendingHits)if(h.at<=now){this.pendingHits.delete(source);this.onHit?.(h.slot,h.at,h.volume);}}
 private schedule(){if(!this.playing)return;if(this.ctx.state!=="running"){this.stop();return;}const now=this.ctx.currentTime,p=this.pattern();this.flushHits();const time=(n:number)=>this.origin+stepTime(n,this.clockBpm,this.clockSwing);
  // Skip missed beats after a scheduling stall rather than replaying them late or changing tempo.
  if(time(this.next)<now-.02){this.next=Math.max(this.next,Math.floor((now-this.origin)*this.clockBpm/15)-1);while(time(this.next)<now-.005)this.next++;}
  while(time(this.next)<now+.20){const at=time(this.next),step=this.next++%16;p.tracks.forEach((t,i)=>{if(t.steps[step])this.hit(i,at);});this.scheduled.push({step,at});}
  while(this.scheduled.length&&this.scheduled[0].at<=now){const s=this.scheduled.shift()!;if(this.shown!==s.step){this.shown=s.step;this.onStep?.(s.step);}}
 }
 quantize(){return quantizedStep(Math.max(0,this.ctx.currentTime-this.origin),this.clockBpm,this.clockSwing);}
 stop(notify=true){this.playing=false;clearInterval(this.timer);this.scheduled=[];this.shown=-1;this.flushHits();this.pendingHits.clear();for(const s of this.voices){try{s.stop();}catch{}}this.voices.clear();this.onStep?.(-1);if(notify)this.onStop?.();}
 dispose(){this.stop();this.onStep=undefined;this.onStop=undefined;}
}
