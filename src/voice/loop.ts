import {PianoBus,Lookahead,validMidi,blankTrack} from "./engine";
import type {Track,Event} from "./engine";
export const MIN_LOOP=.6,MAX_LOOP=120,MAX_LAYERS=12;
export const LOOP_STORE="pianow-looper-v1";
export type LoopProject={duration:number;layers:Track[];bpm:number};
export const emptyLoop=():LoopProject=>({duration:0,layers:[],bpm:100});
export function validProject(p:LoopProject):boolean{
 return !!p&&Number.isFinite(p.duration)&&p.duration>=0&&p.duration<=MAX_LOOP&&Number.isFinite(p.bpm)&&p.bpm>=40&&p.bpm<=240&&Array.isArray(p.layers)&&p.layers.length<=MAX_LAYERS&&(p.layers.length?p.duration>=MIN_LOOP:p.duration===0)&&new Set(p.layers.map(t=>t?.id)).size===p.layers.length&&p.layers.every(t=>t&&typeof t.id==="string"&&typeof t.name==="string"&&t.duration===p.duration&&typeof t.muted==="boolean"&&Number.isFinite(t.volume)&&t.volume>=0&&t.volume<=1&&Array.isArray(t.events)&&t.events.length<=30000&&t.events.every(e=>e&&Number.isFinite(e.t)&&e.t>=0&&e.t<=p.duration&&("midi"in e?Array.isArray(e.midi)&&validMidi(e.midi):["reverb","delay","glitch"].includes(e.fx)&&Number.isFinite(e.value)&&e.value>=0&&e.value<=1)));
}
export function readLoop():LoopProject{try{const p=JSON.parse(localStorage.getItem(LOOP_STORE)||"null");if(validProject(p))return p;}catch{/* defaults */}return emptyLoop();}
export function makeLayer(events:Event[],duration:number,index:number):Track|null{
 const clean=events.filter(e=>Number.isFinite(e.t)&&e.t>=0&&e.t<duration);
 if(duration<MIN_LOOP||duration>MAX_LOOP||!clean.some(e=>"midi"in e&&(e.midi[0]&240)===144&&e.midi[2]>0))return null;
 return {...blankTrack("Couche "+index),duration,events:clean.sort((a,b)=>a.t-b.t)};
}
export function nextBoundary(origin:number,duration:number,now:number,lead=.08){return origin+Math.max(0,Math.ceil((now+lead-origin)/duration))*duration;}
export function phase(origin:number,duration:number,now:number){return Math.max(0,now-origin)%duration;}
// One independent voice/effect bus per cycle; audio-clock lookahead prevents timer drift.
// Keep tails briefly across the seam, and dispose all buses when stopped.
export class LoopPlayback{
 private cursor=0;private jobs:{bus:PianoBus;player:Lookahead;end:number;id:string}[]=[];private cycles=new Map<number,Set<string>>();
 constructor(private ctx:AudioContext,private out:AudioNode,private origin:number,private project:()=>LoopProject){}
 tick(){
  const now=this.ctx.currentTime,p=this.project(),d=p.duration;if(d<MIN_LOOP)return;
  const horizon=.09;
  if(this.origin+this.cursor*d<now-d)this.cursor=Math.max(this.cursor,Math.floor((now-this.origin)/d));
  while(this.origin+this.cursor*d<=now+horizon){
   const at=this.origin+this.cursor++*d;
   if(at+d>now)this.cycles.set(at,new Set());
  }
  for(const [at,ids] of this.cycles){
   if(now>at+.075){this.cycles.delete(at);continue;}
   for(const t of p.layers){
    if(ids.has(t.id))continue;ids.add(t.id);
    // Keep muted buses available for instant unmute within the cycle.
    const bus=new PianoBus(this.ctx,this.out,p.bpm,t.muted?0:t.volume);
    this.jobs.push({bus,player:new Lookahead(bus,t,at),end:at+d+1.25,id:t.id});
   }
  }
  for(const j of this.jobs){
   if(j.end<=now){j.bus.stop();continue;}
   j.player.tick(now,horizon);
  }
  this.jobs=this.jobs.filter(j=>j.end>now);
 }
 // Edits apply instantly to current cycles and are respected by future cycles.
 mix(id:string,volume:number){for(const j of this.jobs)if(j.id===id)j.bus.volume.gain.setTargetAtTime(volume,this.ctx.currentTime,.015);}
 stop(){for(const j of this.jobs)j.bus.stop();this.jobs=[];this.cycles.clear();}
}
