import {cleanFx,neutral} from "./liveRack";
import type {LiveFx} from "./liveRack";
export const MORPHO_KEYS=["bass","mid","treble","felt","reverb","delay","width"] as const;
export type MorphoKey=typeof MORPHO_KEYS[number];
export type MorphoFx=Pick<LiveFx,MorphoKey>;
export type RhythmAction="keep"|"on"|"off";
export type Morpho={id:string;name:string;color:string;fx:MorphoFx;fade:number;rhythm:RhythmAction};
export const MORPHO_COLORS=["#829e99","#9b91d2","#83b6c4","#cfa18f","#a5bd87","#d3b77f","#c48da8"];
const KEY="pianow-morphos-v1",MAX=16;
export function morphoFx(input:Partial<LiveFx>={}):MorphoFx{const f=cleanFx(input);return Object.fromEntries(MORPHO_KEYS.map(k=>[k,f[k]])) as MorphoFx;}
export function defaults():Morpho[]{return [
 {id:"natural",name:"Naturel",color:MORPHO_COLORS[0],fx:morphoFx(),fade:1.5,rhythm:"off"},
 {id:"intimate",name:"Intime",color:MORPHO_COLORS[3],fx:morphoFx({felt:65,treble:-2,reverb:22}),fade:2,rhythm:"keep"},
 {id:"dream",name:"Rêverie",color:MORPHO_COLORS[1],fx:morphoFx({felt:35,reverb:80,delay:35,width:125}),fade:4,rhythm:"keep"},
 {id:"escape",name:"Évasion",color:MORPHO_COLORS[2],fx:morphoFx({delay:55,reverb:48,width:145}),fade:3,rhythm:"keep"}
];}
export function normalizeMorphos(value:unknown):Morpho[]{
 if(!Array.isArray(value))return defaults();const seen=new Set<string>(),out:Morpho[]=[];
 for(const raw of value.slice(0,MAX)){if(!raw||typeof raw!=="object"||typeof raw.id!=="string"||!raw.id||raw.id.length>100||seen.has(raw.id)||typeof raw.name!=="string"||!raw.name.trim())continue;seen.add(raw.id);out.push({id:raw.id,name:raw.name.trim().slice(0,24),color:MORPHO_COLORS.includes(raw.color)?raw.color:MORPHO_COLORS[0],fx:morphoFx(raw.fx),fade:typeof raw.fade==="number"&&Number.isFinite(raw.fade)?Math.max(.15,Math.min(12,raw.fade)):2,rhythm:["keep","on","off"].includes(raw.rhythm)?raw.rhythm:"keep"});}
 return out.length?out:defaults();
}
export function loadMorphos(){try{return normalizeMorphos(JSON.parse(localStorage.getItem(KEY)||"null"));}catch{return defaults();}}
export function saveMorphos(items:Morpho[]){localStorage.setItem(KEY,JSON.stringify(normalizeMorphos(items)));}
export function createMorpho(fx:LiveFx):Morpho{return {id:crypto.randomUUID(),name:"Nouveau Morpho",color:MORPHO_COLORS[1],fx:morphoFx(fx),fade:2,rhythm:"keep"};}
export function moveMorpho(items:Morpho[],id:string,delta:number){const i=items.findIndex(m=>m.id===id),j=i+delta;if(i<0||j<0||j>=items.length)return items;const next=[...items];[next[i],next[j]]=[next[j],next[i]];return next;}
export function targetFor(m:Morpho,current:LiveFx){return cleanFx({...current,...m.fx});}
export function morphoMatches(m:Morpho,current:LiveFx){return MORPHO_KEYS.every(k=>Math.abs(m.fx[k]-current[k])<.01);}
export function describeMorpho(m:Morpho){const n=neutral(),parts:string[]=[];if(m.fx.felt>0)parts.push("Feutré");if(m.fx.reverb>0)parts.push("Espace");if(m.fx.delay>0)parts.push("Écho");if(m.fx.width!==n.width)parts.push("Largeur");if(["bass","mid","treble"].some(k=>m.fx[k as MorphoKey]!==0))parts.push("Couleur");if(m.rhythm==="on")parts.push("Rythme");return parts.join(" · ")||"Piano naturel";}
