import {openDB,type DBSchema} from "idb";

export type SeedNote={note:number;velocity:number;at:number};
export type Learning={notes:number[];transitions:number[];rhythm:number[];velocity:number;observations:number;pedals:number;silences:number;likes:number;dislikes:number;rewards?:number[];motifs:SeedNote[][];frozen:boolean};
export type Version={id:string;date:number;reason:string;memory:Learning};
export type Life={id:string;memory:Learning;versions:Version[];parent?:string};
interface LifeDB extends DBSchema { lives:{key:string;value:Life} }
const db=()=>openDB<LifeDB>("ekopiano-life-v1",1,{upgrade(d){d.createObjectStore("lives");}});
let promise:ReturnType<typeof db>|undefined;
const store=()=>promise??=db();
const limit=(n:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,n));
const pc=(n:number)=>(n%12+12)%12;
export const emptyLearning=():Learning=>({notes:Array(12).fill(0),transitions:Array(144).fill(0),rhythm:Array(6).fill(0),velocity:64,observations:0,pedals:0,silences:0,likes:0,dislikes:0,rewards:Array(12).fill(0),motifs:[],frozen:false});
export const newLife=(id:string,parent?:string):Life=>({id,memory:emptyLearning(),versions:[],parent});
export async function readLives(){return (await store()).getAll("lives");}
export async function writeLife(life:Life){await (await store()).put("lives",structuredClone(life),life.id);}
export function version(life:Life,reason:string):Life{return {...life,memory:structuredClone(life.memory),versions:[{id:crypto.randomUUID(),date:Date.now(),reason,memory:structuredClone(life.memory)},...life.versions].slice(0,12)};}
export function restoreVersion(life:Life,id:string):Life{const previous=life.versions.find(v=>v.id===id);if(!previous)return life;return {...version(life,"Avant restauration"),memory:structuredClone(previous.memory)};}
export function forget(life:Life,part:"motifs"|"preferences"|"all"):Life{const m=structuredClone(life.memory);if(part==="all")return {id:life.id,parent:life.parent,memory:emptyLearning(),versions:[]};if(part==="motifs"){m.motifs=[];m.transitions=Array(144).fill(0);}else{m.notes=Array(12).fill(0);m.rhythm=Array(6).fill(0);m.velocity=64;m.likes=0;m.dislikes=0;m.rewards=Array(12).fill(0);m.observations=0;m.pedals=0;m.silences=0;}return {...life,memory:m,versions:[]};}
export function observe(m:Learning,n:SeedNote,previous?:SeedNote,pedal=false){if(m.frozen)return;const cls=pc(n.note);m.notes[cls]=Math.min(1e6,m.notes[cls]+1);m.observations=Math.min(1e6,m.observations+1);m.velocity+=(n.velocity-m.velocity)/Math.min(128,m.observations);if(pedal)m.pedals=Math.min(1e6,m.pedals+1);if(previous){const dt=n.at-previous.at;if(dt>=35&&dt<=3000){const k=pc(previous.note)*12+cls;m.transitions[k]=Math.min(1e6,m.transitions[k]+1);const bucket=[120,240,480,800,1400].filter(x=>dt>=x).length;m.rhythm[bucket]=Math.min(1e6,m.rhythm[bucket]+1);}else if(dt>3000)m.silences=Math.min(1e6,m.silences+1);}}
export function captureMotif(m:Learning,notes:SeedNote[]){if(m.frozen||notes.length<3)return;const tail=notes.slice(-8),start=tail[0].at;m.motifs.push(tail.map(n=>({...n,at:limit(n.at-start,0,12000)})));m.motifs=m.motifs.slice(-24);}
export function feedback(m:Learning,liked:boolean,note?:number){if(m.frozen)return;if(liked)m.likes=Math.min(1e6,m.likes+1);else m.dislikes=Math.min(1e6,m.dislikes+1);if(note!==undefined&&Number.isFinite(note)){const r=m.rewards??=Array(12).fill(0),i=pc(note);r[i]=limit(r[i]+(liked?2:-2),-50,50);}}
export function rhythmDelay(m:Learning,fallback:number){const total=m.rhythm.reduce((a,b)=>a+b,0);if(total<8)return fallback;const avg=m.rhythm.reduce((a,b,i)=>a+b*[85,180,360,640,1100,1800][i],0)/total;return limit(fallback*.65+avg*.35,100,1500);}
export function affinityPitch(candidate:number,held:number[],recent:SeedNote[],m:Learning,previous:number|undefined,surprise:number,lo=21,hi=108,random=Math.random){const proposal=limit(Math.round(candidate),lo,hi);const classes=held.length?held.map(pc):recent.slice(-8).map(x=>pc(x.note));const prev=previous===undefined?undefined:pc(previous), row=prev===undefined?[]:m.transitions.slice(prev*12,prev*12+12),maxMark=Math.max(1,...row),maxNotes=Math.max(1,...m.notes);const openness=limit(surprise/100,0,1);const options:number[]=[];const weights:number[]=[];for(let n=Math.max(lo,proposal-3);n<=Math.min(hi,proposal+3);n++){const p=pc(n),intervals=classes.map(c=>pc(p-c));const consonance=intervals.length?intervals.reduce((sum,i)=>sum+([0,3,4,5,7,8,9].includes(i)?1:[1,6,11].includes(i)?-.7:0),0)/intervals.length:0;const closeness=1/(1+Math.abs(n-proposal));const mark=(row[p]||0)/maxMark;const learned=m.notes[p]/maxNotes,reward=(m.rewards?.[p]||0)/50;const weight=Math.max(.02,closeness*(1.2+consonance*(1-openness)*.8+learned*.5+mark*.8+reward*.65));options.push(n);weights.push(weight);}
 if(random()<.5+openness*.35)return proposal;let r=random()*weights.reduce((a,b)=>a+b,0);for(let i=0;i<options.length;i++){r-=weights[i];if(r<=0)return options[i];}return proposal;}
const num=(v:unknown,lo:number,hi:number)=>typeof v==="number"&&Number.isFinite(v)?limit(v,lo,hi):0;
export function validateLearning(raw:unknown):Learning{const x=raw&&typeof raw==="object"?raw as Record<string,unknown>:{};const arr=(v:unknown,n:number)=>Array.isArray(v)&&v.length===n?v.map(y=>num(y,0,1e6)):Array(n).fill(0);const motifs=Array.isArray(x.motifs)?x.motifs.slice(-24).filter(a=>Array.isArray(a)&&a.length>=3&&a.length<=8).map(a=>(a as unknown[]).map(b=>{const n=b&&typeof b==="object"?b as Record<string,unknown>:{};return {note:Math.round(num(n.note,21,108)||60),velocity:Math.round(num(n.velocity,1,127)||64),at:num(n.at,0,12000)};}).sort((a,b)=>a.at-b.at)):[];
return {notes:arr(x.notes,12),transitions:arr(x.transitions,144),rhythm:arr(x.rhythm,6),velocity:num(x.velocity,1,127)||64,observations:num(x.observations,0,1e6),pedals:num(x.pedals,0,1e6),silences:num(x.silences,0,1e6),likes:num(x.likes,0,1e6),dislikes:num(x.dislikes,0,1e6),rewards:Array.isArray(x.rewards)&&x.rewards.length===12?x.rewards.map(y=>num(y,-50,50)):Array(12).fill(0),motifs,frozen:x.frozen===true};}

// Keep musical velocity, character, and the gain envelope separate.
// Expression-capable instruments use CC11 for the envelope, never twice.
export function ekoVelocity(velocity:number,presence:number,level:number,volume:number,residents:number,expression:boolean){
 if(presence<=0||level<=0||volume<=0)return 0;
 const character=Math.sqrt(limit(presence,0,100)/50);
 const balance=1/(1+.10*Math.max(0,residents-1));
 const dynamic=22+.95*limit(velocity,1,127);
 const gain=limit(volume,0,150)/100;
 const envelope=expression?Math.max(1,gain):Math.sqrt(limit(level,0,1))*gain;
 return Math.round(limit(dynamic*character*balance*envelope,0,127));
}
export function ekoExpression(level:number,volume:number){
 return Math.round(127*Math.sqrt(limit(level,0,1))*Math.min(1,limit(volume,0,150)/100));
}

// Relationship is a continuous blend, independent of voice, gain and character.
export function relationMix(distance:number,presence:number){
 const d=limit(distance,0,100)/100,p=limit(presence,0,100)/100;
 return {overlap:Math.pow(1-d,1.15)*p,reply:Math.pow(d,1.5)*p,latency:Math.round(12+90*d),rest:Math.round(300+400*d),density:p,tail:1.2-.5*d};
}
export function relationName(distance:number){
 return distance<20?"Fusion":distance<40?"Entrelacs":distance<60?"Résonance":distance<80?"Conversation":"Alternance";
}
export function sweepRelation(value:number,direction:number,seconds:number){
 let next=limit(value,0,100)+direction*Math.max(0,seconds)*22,dir=direction;
 if(next>=100){next=100;dir=-1;}else if(next<=0){next=0;dir=1;}
 return {value:next,direction:dir};
}
