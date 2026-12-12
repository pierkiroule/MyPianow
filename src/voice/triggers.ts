import type {Mapping} from "./voiceLab";
import {isTransport} from "./voiceLab";
import {validMidi} from "./engine";
export type Condition =
 | {kind:"note";note:number}
 | {kind:"chord";notes:number[]}
 | {kind:"pedal";cc:number}
 | {kind:"velocity";min:number}
 | {kind:"density";min:number}
 | {kind:"silence";ms:number}
 | {kind:"marker";at:number};
export type Rule={id:string;name:string;enabled:boolean;condition:Condition;mapping:Mapping[]};
export type TriggerEvent={id:string;name:string;mapping:Mapping[];source:"midi"|"sense"|"score"};
const KEY="pianow-triggers-v1";
export const sourceOf=(c:Condition):TriggerEvent["source"]=>c.kind==="marker"?"score":c.kind==="velocity"||c.kind==="density"||c.kind==="silence"?"sense":"midi";
const int=(x:unknown,a:number,b:number)=>typeof x==="number"&&Number.isInteger(x)&&x>=a&&x<=b;
export function validCondition(c:Condition):boolean{
 if(!c||typeof c!=="object")return false;
 switch(c.kind){
  case "note":return int(c.note,0,127);
  case "chord":return Array.isArray(c.notes)&&c.notes.length>=2&&c.notes.length<=8&&new Set(c.notes).size===c.notes.length&&c.notes.every(n=>int(n,0,127));
  case "pedal":return int(c.cc,0,127);
  case "velocity":return int(c.min,1,127);
  case "density":return int(c.min,2,30);
  case "silence":return int(c.ms,200,10000);
  case "marker":return Number.isFinite(c.at)&&c.at>=0&&c.at<=180;
  default:return false;
 }
}
export function validAction(m:Mapping):boolean{
 if(!m||typeof m!=="object")return false;
 if(isTransport(m.fx))return m.value===null;
 if(m.fx==="all")return m.value===0;
 return ["reverb","delay","glitch"].includes(m.fx)&&(m.value===null||typeof m.value==="number"&&Number.isFinite(m.value)&&m.value>=0&&m.value<=1);
}
export function readRules():Rule[]{
 try{const p=JSON.parse(localStorage.getItem(KEY)||"[]");if(!Array.isArray(p))return [];
 const ids=new Set<string>();return p.slice(0,100).filter((r:Rule)=>r&&typeof r.id==="string"&&!ids.has(r.id)&&!!ids.add(r.id)&&typeof r.name==="string"&&typeof r.enabled==="boolean"&&validCondition(r.condition)&&Array.isArray(r.mapping)&&r.mapping.length>0&&r.mapping.length<=8&&r.mapping.every(m=>validAction(m)&&(r.condition.kind!=="marker"||!isTransport(m.fx))));
 }catch{return [];}
}
export function saveRules(r:Rule[]){localStorage.setItem(KEY,JSON.stringify(r));}
function event(r:Rule):TriggerEvent{return {id:r.id,name:r.name,mapping:r.mapping,source:sourceOf(r.condition)};}
export class TriggerEngine{
 private held=new Set<string>();private pedals=new Set<string>();private last=new Map<string,number>();private edges=new Set<string>();private attacks:number[]=[];private latest=-Infinity;
 constructor(private rules:()=>Rule[]){}
 reset(){this.held.clear();this.pedals.clear();this.last.clear();this.edges.clear();this.attacks=[];this.latest=-Infinity;}
 private fire(r:Rule,now:number,out:TriggerEvent[]){if(now-(this.last.get(r.id)??-Infinity)<450)return;this.last.set(r.id,now);out.push(event(r));}
 midi(data:number[],now:number):TriggerEvent[]{
  if(!validMidi(data))return [];
  const [s,n,v]=data,k=s&240,ch=s&15,key=ch+":"+n,on=k===144&&v>0,off=k===128||(k===144&&!v);
  const pedalKey=ch+":"+n,pedalDown=k===176&&v>=64&&!this.pedals.has(pedalKey);
  if(on){this.held.add(key);this.latest=now;this.attacks.push(now);this.attacks=this.attacks.filter(t=>now-t<=1000).slice(-64);}
  if(off)this.held.delete(key);
  if(k===176){if(n===120||n===123){for(const x of this.held)if(x.startsWith(ch+":"))this.held.delete(x);for(const x of this.pedals)if(x.startsWith(ch+":"))this.pedals.delete(x);}else if(v>=64)this.pedals.add(pedalKey);else this.pedals.delete(pedalKey);}
  const notes=new Set([...this.held].map(x=>Number(x.split(":")[1]))),out:TriggerEvent[]=[];
  for(const r of this.rules()){
   if(!r.enabled)continue;const c=r.condition;
   if(c.kind==="note"&&on&&n===c.note)this.fire(r,now,out);
   if(c.kind==="pedal"&&pedalDown&&n===c.cc)this.fire(r,now,out);
   if(c.kind==="velocity"&&on&&v>=c.min)this.fire(r,now,out);
   if(c.kind==="chord"){const match=notes.size===c.notes.length&&c.notes.every(x=>notes.has(x));if(match&&on&&!this.edges.has(r.id)){this.edges.add(r.id);this.fire(r,now,out);}else if(!match)this.edges.delete(r.id);}
   if(c.kind==="silence"&&on)this.edges.delete(r.id);
  }
  return out.concat(this.tick(now));
 }
 tick(now:number):TriggerEvent[]{
  this.attacks=this.attacks.filter(t=>now-t<=1000);
  const out:TriggerEvent[]=[];
  for(const r of this.rules()){
   if(!r.enabled)continue;const c=r.condition;
   const match=c.kind==="density"?this.attacks.length>=c.min:c.kind==="silence"?Number.isFinite(this.latest)&&!this.held.size&&now-this.latest>=c.ms:false;
   if(c.kind!=="density"&&c.kind!=="silence")continue;
   if(match&&!this.edges.has(r.id)){this.edges.add(r.id);this.fire(r,now,out);}else if(!match)this.edges.delete(r.id);
  }return out;
 }
}
export class MarkerClock{
 private cursor=0;private markers:Rule[];
 constructor(rules:Rule[]){this.markers=rules.filter(r=>r.enabled&&r.condition.kind==="marker").sort((a,b)=>(a.condition as {at:number}).at-(b.condition as {at:number}).at);}
 due(seconds:number):TriggerEvent[]{const out:TriggerEvent[]=[];while(this.cursor<this.markers.length&&(this.markers[this.cursor].condition as {at:number}).at<=seconds){out.push(event(this.markers[this.cursor++]));}return out;}
}
export function noteName(n:number){return ["Do","Do♯","Ré","Ré♯","Mi","Fa","Fa♯","Sol","Sol♯","La","La♯","Si"][n%12]+(Math.floor(n/12)-1);}
