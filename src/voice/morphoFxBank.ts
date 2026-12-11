import {morphoFx,MORPHO_KEYS} from "./morpho";
import type {MorphoFx,MorphoKey} from "./morpho";
export type FxLayer={name:string;level:number;fx:MorphoFx};
export type FxSet={id:string;name:string;layers:FxLayer[]};
const KEY="morpho-fx-bank-v1";
export const newFxLayer=():FxLayer=>({name:"Couleur",level:1,fx:morphoFx()});
export const newFxSet=():FxSet=>({id:crypto.randomUUID(),name:"Nouveau FX",layers:[newFxLayer()]});
export function defaultFxSets():FxSet[]{return [
 {id:"fx-intimate",name:"Intime",layers:[{name:"Feutré",level:1,fx:morphoFx({felt:65,treble:-2})},{name:"Espace",level:1,fx:morphoFx({reverb:22})}]},
 {id:"fx-dream",name:"Rêverie",layers:[{name:"Feutré",level:1,fx:morphoFx({felt:35})},{name:"Espace",level:1,fx:morphoFx({reverb:80,width:125})},{name:"Écho",level:1,fx:morphoFx({delay:35})}]},
 {id:"fx-escape",name:"Évasion",layers:[{name:"Espace",level:1,fx:morphoFx({reverb:48,width:145})},{name:"Écho",level:1,fx:morphoFx({delay:55})}]}
];}
export function normalizeFxSets(v:unknown):FxSet[]{if(!Array.isArray(v))return defaultFxSets();return v.filter(p=>p&&typeof p.id==="string"&&typeof p.name==="string"&&Array.isArray(p.layers)).map(p=>({id:p.id,name:p.name.slice(0,30),layers:p.layers.slice(0,3).filter((l:FxLayer)=>l&&typeof l.name==="string").map((l:FxLayer)=>({name:l.name.slice(0,24),level:Number.isFinite(l.level)?Math.max(0,Math.min(1,l.level)):1,fx:morphoFx(l.fx)}))}));}
export function loadFxSets(){try{return normalizeFxSets(JSON.parse(localStorage.getItem(KEY)||"null"));}catch{return defaultFxSets();}}
export function saveFxSets(v:FxSet[]){localStorage.setItem(KEY,JSON.stringify(normalizeFxSets(v)));}
export function combinedFx(set:FxSet):MorphoFx{const neutral=morphoFx(),result={...neutral};for(const l of set.layers.slice(0,3))for(const k of MORPHO_KEYS)result[k as MorphoKey]+=(l.fx[k]-neutral[k])*Math.max(0,Math.min(1,l.level));return morphoFx(result);}
