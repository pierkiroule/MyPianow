import {openDB,type DBSchema} from "idb";
import {cleanFx,neutral} from "./liveRack";
import type {LiveFx} from "./liveRack";
import type {DrumSample} from "./drumEngine";
export type Note={id:string;at:number;duration:number;pitch:number;velocity:number;channel:number};
export type MidiEvent={at:number;data:number[]};
export type FxPoint={at:number;value:number};
export type DrumHit={id:string;at:number;slot:number;volume:number};
export type Score={duration:number;notes:Note[];controls:MidiEvent[];fx:Record<keyof LiveFx,FxPoint[]>;drums:DrumHit[];samples:DrumSample[];midiComplete:boolean;voice?: "native"|"cfx"|"bosendorfer"|"pop";inputLabel?:string;latencyMs?:number;drumCaptureMs?:number};
export const FX_KEYS=Object.keys(neutral()) as (keyof LiveFx)[];
export function createScore(initial:LiveFx,samples:DrumSample[],midiComplete:boolean):Score{return {duration:0,notes:[],controls:[],fx:Object.fromEntries(FX_KEYS.map(k=>[k,[{at:0,value:initial[k]}]])) as Score["fx"],drums:[],samples,midiComplete};}
export function notesFromMidi(events:MidiEvent[],duration:number){
 const notes:Note[]=[],controls:MidiEvent[]=[],held=new Map<string,Note[]>();
 for(const e of events){const [s,p,v]=e.data,ch=s&15,type=s&240,at=Math.max(0,Math.min(duration,e.at));if(type===144&&v>0){const n={id:crypto.randomUUID(),at,duration:.05,pitch:p,velocity:v,channel:ch};notes.push(n);const key=ch+":"+p;held.set(key,[...(held.get(key)||[]),n]);}else if(type===128||type===144){const q=held.get(ch+":"+p),n=q?.shift();if(n)n.duration=Math.max(.015,at-n.at);}else if(type===176||type===192||type===224){controls.push({at,data:e.data.slice()});}}
 for(const q of held.values())for(const n of q)n.duration=Math.max(.015,duration-n.at);return {notes,controls};
}
export function midiTimeline(s:Score){const events:MidiEvent[]=[...s.controls];for(const n of s.notes){events.push({at:n.at,data:[144+n.channel,n.pitch,n.velocity]},{at:Math.min(s.duration,n.at+n.duration),data:[128+n.channel,n.pitch,64]});}return events.sort((a,b)=>a.at-b.at||((a.data[0]&240)===128?-1:0)-((b.data[0]&240)===128?-1:0));}
export function fxAt(s:Score,at:number):LiveFx{const initial=neutral();for(const k of FX_KEYS){const points=s.fx[k]||[];if(!points.length)continue;let prev=points[0],next=prev;for(const p of points){next=p;if(p.at>=at)break;prev=p;}initial[k]=next.at>prev.at?prev.value+(next.value-prev.value)*Math.max(0,Math.min(1,(at-prev.at)/(next.at-prev.at))):prev.value;}return cleanFx(initial);}
export function point(s:Score,k:keyof LiveFx,at:number,value:number):Score{const t=Math.max(0,Math.min(s.duration||180,at)),v=cleanFx({[k]:value})[k];return {...s,fx:{...s.fx,[k]:[...s.fx[k].filter(p=>Math.abs(p.at-t)>.025),{at:t,value:v}].sort((a,b)=>a.at-b.at)}};}
type Checkpoint={duration:number;events:MidiEvent[];fx:Score["fx"];drums:DrumHit[]};
interface Schema extends DBSchema {scores:{key:string;value:{original:Score;draft:Score}};checkpoints:{key:string;value:Checkpoint}}
let connection:ReturnType<typeof openDB<Schema>>|undefined;
const db=()=>connection??=openDB<Schema>("pianow-scores-v1",2,{upgrade(d,old){if(old<1)d.createObjectStore("scores");if(old<2)d.createObjectStore("checkpoints");}});
export async function saveScore(id:string,score:Score){const tx=(await db()).transaction(["scores","checkpoints"],"readwrite");await Promise.all([tx.objectStore("scores").put({original:score,draft:score},id),tx.objectStore("checkpoints").delete(id),tx.done]);}
export async function readScore(id:string){const d=await db(),tx=d.transaction(["scores","checkpoints"]),v=await tx.objectStore("scores").get(id),cp=await tx.objectStore("checkpoints").get(id);await tx.done;if(!v)return undefined;if(cp){const score=scoreSnapshot({...v.original,fx:cp.fx,drums:cp.drums},cp.events,cp.duration,false);return {original:score,draft:score};}return v;}
export async function checkpointScore(id:string,s:Score,events:MidiEvent[],duration:number){await (await db()).put("checkpoints",{duration,events,fx:s.fx,drums:s.drums},id);}
export async function finalizeCheckpoint(id:string){const d=await db();if(!await d.get("checkpoints",id))return;const v=await readScore(id);if(v&&v.original.duration>0)await saveScore(id,v.original);}
export async function saveDraft(id:string,score:Score){await finalizeCheckpoint(id);const d=await db(),tx=d.transaction("scores","readwrite"),old=await tx.store.get(id);if(!old)throw Error("Partition originale absente.");await tx.store.put({...old,draft:score},id);await tx.done;}
export async function deleteScore(id:string){const tx=(await db()).transaction(["scores","checkpoints"],"readwrite");await Promise.all([tx.objectStore("scores").delete(id),tx.objectStore("checkpoints").delete(id),tx.done]);}
export class PedalControl{
 private down=false;private timer:ReturnType<typeof setTimeout>|undefined;private fired=false;
 constructor(private next:()=>void,private toggle:()=>void){}
 handle(value:number){if(value>=64&&!this.down){this.down=true;this.fired=false;this.timer=setTimeout(()=>{if(this.down){this.fired=true;this.toggle();}},450);}else if(value<64&&this.down){clearTimeout(this.timer);this.down=false;if(!this.fired)this.next();}}
 reset(){clearTimeout(this.timer);this.down=false;this.fired=false;}
}
export function pianoPanic(out:MIDIOutput|null){if(!out)return;try{(out as MIDIOutput&{clear?:()=>void}).clear?.();for(let c=0;c<16;c++){out.send([176+c,64,0]);out.send([176+c,66,0]);out.send([176+c,67,0]);out.send([176+c,123,0]);out.send([176+c,120,0]);}}catch{/* disconnected */}}

export async function restoreScore(id:string,original:Score,draft:Score){const tx=(await db()).transaction(["scores","checkpoints"],"readwrite");await Promise.all([tx.objectStore("scores").put({original,draft},id),tx.objectStore("checkpoints").delete(id),tx.done]);}
export function scoreSnapshot(s:Score,events:MidiEvent[],duration:number,complete:boolean):Score{
 const parsed=notesFromMidi(events,duration),end=fxAt(s,duration),fx=Object.fromEntries(FX_KEYS.map(k=>{const points=s.fx[k].filter(p=>p.at<=duration);if(s.fx[k].some(p=>p.at>duration))points.push({at:duration,value:end[k]});return [k,points];})) as Score["fx"];
 return {...s,...parsed,fx,duration,drums:s.drums.filter(h=>h.at>=0&&h.at<duration).sort((a,b)=>a.at-b.at),midiComplete:complete};
}
