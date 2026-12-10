import {distance} from "./localKeywords";
import type {Feature} from "./localKeywords";
import type {FX} from "./engine";

export type Transport="record"|"stop"|"play"|"addTrack"|"overdub";
export const TRANSPORT:Transport[]=["record","stop","play","addTrack","overdub"];
export type Mapping={fx:FX|"all"|Transport;value:number|null};
export function isTransport(fx:Mapping["fx"]):fx is Transport{return TRANSPORT.includes(fx as Transport);}
export type VoiceEntry={id:string;word:string;mapping:Mapping[];quiet:Feature[][];playing:Feature[][]};
export type VoiceProfile={entries:VoiceEntry[];background:Feature[][]};
export type Stage="quiet"|"playing"|"background";
export const counts={quiet:3,playing:5,background:5};
const KEY="mypianow-voice-lab-v2",BANDS=[180,260,370,520,730,1000,1400,1900,2600,3500,4700,6200];
const FX_KEYS=["reverb","delay","glitch","all"];
export function newEntry(word:string,mapping:Mapping[]):VoiceEntry{return {id:crypto.randomUUID(),word:word.trim().slice(0,40),mapping,quiet:[],playing:[]};}
export function defaultProfile():VoiceProfile{return {entries:[
 newEntry("Reverb",[{fx:"reverb",value:null}]),newEntry("Delay",[{fx:"delay",value:null}]),newEntry("Glitch",[{fx:"glitch",value:null}]),newEntry("Naturel",[{fx:"all",value:0}])
],background:[]};}
const validSample=(s:unknown):s is Feature[]=>Array.isArray(s)&&s.length>=9&&s.length<=85&&s.every(f=>Array.isArray(f)&&f.length===11&&f.every(x=>typeof x==="number"&&Number.isFinite(x)&&Math.abs(x)<=10));
export function readProfile():VoiceProfile{
 try{
  const p=JSON.parse(localStorage.getItem(KEY)||"null");
  if(!p||!Array.isArray(p.entries)||!Array.isArray(p.background))return defaultProfile();
  const ids=new Set<string>();
  const validMapping=(m:Mapping)=>m&&(isTransport(m.fx)?m.value===null:FX_KEYS.includes(m.fx)&&(m.value===null||typeof m.value==="number"&&Number.isFinite(m.value)&&m.value>=0&&m.value<=1)&&(m.fx!=="all"||m.value===0));
  const entries:VoiceEntry[]=[];
  for(const e of p.entries.slice(0,12)){
   if(!e||typeof e.id!=="string"||ids.has(e.id)||typeof e.word!=="string"||!e.word.trim()||!Array.isArray(e.quiet)||!Array.isArray(e.playing))continue;
   const mapping=(Array.isArray(e.mapping)?e.mapping:[e.mapping]).filter(validMapping).slice(0,8);
   if(!mapping.length)continue;
   ids.add(e.id);entries.push({...e,word:e.word.slice(0,40),mapping,quiet:e.quiet.filter(validSample).slice(0,3),playing:e.playing.filter(validSample).slice(0,5)});
  }
  return {entries,background:p.background.filter(validSample).slice(0,5)};
 }catch{return defaultProfile();}
}
export function saveProfile(p:VoiceProfile){localStorage.setItem(KEY,JSON.stringify(p));}
export function resolveMapping(mapping:Mapping[],initial:Record<FX,number>):Record<FX,number>{
 const next={...initial};
 for(const m of mapping){
  if(isTransport(m.fx))continue;
  if(m.fx==="all"){next.reverb=next.delay=next.glitch=0;continue;}
  next[m.fx]=m.value===null?(next[m.fx]>.01?0:.65):m.value;
 }
 return next;
}
export function trained(e:VoiceEntry){return e.quiet.length>=3&&e.playing.length>=5;}
export function addExample(p:VoiceProfile,id:string,stage:Stage,frames:Feature[]):VoiceProfile{
 if(!validSample(frames))return p;
 if(stage==="background")return {...p,background:[...p.background,frames].slice(0,5)};
 return {...p,entries:p.entries.map(e=>e.id===id?{...e,[stage]:[...e[stage],frames].slice(0,counts[stage])}:e)};
}
export function recognize(frames:Feature[],p:VoiceProfile):VoiceEntry|null{
 if(!validSample(frames))return null;
 const scores=p.entries.filter(trained).map(e=>{
  const ds=[...e.quiet,...e.playing].map(t=>distance(frames,t)).sort((a,b)=>a-b);
  return {e,score:(ds[0]+ds[1])/2};
 }).sort((a,b)=>a.score-b.score);
 const first=scores[0],second=scores[1];
 if(!first||!Number.isFinite(first.score)||first.score>.78)return null;
 if(second&&(second.score-first.score<.14||first.score>second.score*.84))return null;
 const noise=Math.min(Infinity,...p.background.map(t=>distance(frames,t)));
 if(noise-first.score<.12)return null;
 return first.e;
}
type Options={context:AudioContext;deviceId?:string;profile:()=>VoiceProfile;canListen:()=>boolean;onCommand:(entry:VoiceEntry)=>void;onError:(message:string)=>void};
type Capture={stage:Stage;from:number;until:number;frames:Feature[];energy:number[];done:(frames:Feature[]|null)=>void;cue:()=>void;announced:boolean;baseline:number[]};
export class VoiceLab{
 private stream?:MediaStream;private nodes:AudioNode[]=[];private timer?:number;private closed=false;private capture?:Capture;
 private segment:Feature[]=[];private floor=.004;private silence=0;private nextAt=0;private previous=0;private blocked=false;
 constructor(private o:Options){}
 async start(){
  const ctx=this.o.context;
  if(!navigator.mediaDevices?.getUserMedia)throw Error("Micro indisponible : ouvre le studio en HTTPS.");
  const stream=await navigator.mediaDevices.getUserMedia({video:false,audio:{...(this.o.deviceId?{deviceId:{exact:this.o.deviceId}}:{}),channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:false}});
  if(this.closed){stream.getTracks().forEach(t=>t.stop());return;}
  this.stream=stream;
  try{
   const src=ctx.createMediaStreamSource(stream),filter=ctx.createBiquadFilter(),analyser=ctx.createAnalyser();
   filter.type="highpass";filter.frequency.value=170;analyser.fftSize=2048;analyser.smoothingTimeConstant=0;
   src.connect(filter).connect(analyser);this.nodes=[src,filter,analyser];
   const wave=new Float32Array(analyser.fftSize),spec=new Float32Array(analyser.frequencyBinCount);
   const bins=BANDS.map(h=>Math.max(1,Math.min(spec.length-1,Math.round(h*analyser.fftSize/ctx.sampleRate))));
   this.nextAt=performance.now()+500;
   this.timer=window.setInterval(()=>{
    if(this.closed||ctx.state!=="running")return;
    const now=performance.now();analyser.getFloatTimeDomainData(wave);let sum=0;for(const x of wave)sum+=x*x;const rms=Math.sqrt(sum/wave.length);
    if(this.previous&&now-this.previous>120){this.segment=[];this.silence=0;this.blocked=false;if(this.capture){const c=this.capture;this.capture=undefined;c.done(null);}}this.previous=now;
    const features=()=>{analyser.getFloatFrequencyData(spec);const f:Feature=[];for(let k=0;k<bins.length-1;k++){let power=0;const end=Math.max(bins[k]+1,bins[k+1]);for(let j=bins[k];j<end;j++)power+=10**(Math.max(-110,spec[j])/10);f.push(10*Math.log10(Math.max(1e-11,power/(end-bins[k]))));}const mean=f.reduce((a,b)=>a+b,0)/f.length,scale=Math.max(7,Math.sqrt(f.reduce((a,b)=>a+(b-mean)**2,0)/f.length));return f.map(x=>(x-mean)/scale);};
    const c=this.capture;
    if(c){
     if(now<c.from){c.baseline.push(rms);return;}
     if(!c.announced){c.announced=true;c.cue();}
     if(now<c.until){c.frames.push(features());c.energy.push(rms);return;}
     this.capture=undefined;this.nextAt=now+350;
     c.done(extractCapture(c.frames,c.energy,c.baseline,c.stage));return;
    }
    const loud=rms>Math.max(.006,this.floor*2.7);
    if(!this.segment.length&&!loud)this.floor=Math.max(.001,Math.min(.03,.98*this.floor+.02*rms));
    if(now<this.nextAt)return;
    if(this.blocked){if(!loud)this.blocked=false;return;}
    if(!this.segment.length&&!loud)return;
    if(!this.segment.length&&!this.o.canListen()){this.blocked=true;return;}
    if(!loud){this.silence++;if(this.silence>=6){const f=this.segment.slice(0,Math.max(0,this.segment.length-this.silence+1));this.segment=[];this.silence=0;const e=recognize(f,this.o.profile());if(e){this.nextAt=now+350;this.o.onCommand(e);}return;}}else this.silence=0;
    this.segment.push(features());
    if(this.segment.length>85){this.segment=[];this.silence=0;this.blocked=true;}
   },20);
   stream.getAudioTracks().forEach(t=>t.addEventListener("ended",()=>{if(!this.closed){this.stop();this.o.onError("Micro déconnecté.");}},{once:true}));
  }catch(e){this.stop();throw e;}
 }
 train(stage:Stage,cue:()=>void,done:(frames:Feature[]|null)=>void){
  if(this.closed||!this.stream||this.capture)return false;
  this.segment=[];this.silence=0;this.blocked=false;const from=performance.now()+1100;
  this.capture={stage,from,until:from+1500,frames:[],energy:[],done,cue,announced:false,baseline:[]};return true;
 }
 stop(){this.closed=true;clearInterval(this.timer);this.capture=undefined;this.stream?.getTracks().forEach(t=>t.stop());this.nodes.forEach(n=>n.disconnect());this.nodes=[];this.segment=[];}
}
export function extractCapture(frames:Feature[],energy:number[],baseline:number[],stage:Stage):Feature[]|null{
 if(frames.length<20||frames.length!==energy.length)return null;
 if(stage==="background"){const f=frames.slice(0,Math.min(50,frames.length));return Math.max(...energy)>.006&&validSample(f)?f:null;}
 const sorted=[...baseline].sort((a,b)=>a-b),floor=sorted[Math.floor(sorted.length*.6)]||.002;
 const peak=Math.max(...energy),threshold=Math.max(.005,floor*(stage==="playing"?1.25:2.5),peak*.16);
 if(peak<threshold*1.12)return null;
 let first=energy.findIndex(e=>e>=threshold),last=energy.length-1;
 while(last>=first&&energy[last]<threshold)last--;
 if(first<0)return null;
 first=Math.max(0,first-2);last=Math.min(frames.length-1,last+2);
 const f=frames.slice(first,last+1);
 return validSample(f)&&f.length<=75?f:null;
}
