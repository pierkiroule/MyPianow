import {useRef} from "react";
import type {CSSProperties} from "react";
import {describeMorpho} from "./morpho";
import type {Morpho} from "./morpho";

const tone=(color:string)=>({"--bubble":color} as CSSProperties);
export function MorphoCarousel({items,selected,active,armed,scanning,disabled,foot,transition,labDisabled,fxCounts,onSelect,onApply,onLab}:{items:Morpho[];selected:string;active:string;armed:boolean;scanning:boolean;disabled:boolean;foot:boolean;transition:number;labDisabled:boolean;fxCounts?:Record<string,number>;onSelect:(id:string)=>void;onApply:()=>void;onLab:()=>void}){
 const i=Math.max(0,items.findIndex(m=>m.id===selected)),m=items[i],n=items.length;
 const touch=useRef<number|null>(null);
 return <section className={"morpho-carousel "+(armed?"armed":"")} aria-label="Carrousel de Morphos">
 <div className="morpho-section-top"><span className="morpho-mode">{armed?(scanning?"Défilement…":"Mode Morpho"):"Mode Impro"}</span><button className="morpho-text-button" disabled={disabled||labDisabled} onClick={onLab}>Mon labo ↗</button></div>
 <div className="bubble-stage" onTouchStart={e=>{touch.current=e.touches[0]?.clientX??null;}} onTouchEnd={e=>{if(disabled||touch.current===null)return;const d=(e.changedTouches[0]?.clientX??touch.current)-touch.current;touch.current=null;if(Math.abs(d)>45)onSelect(items[(i+(d<0?1:n-1))%n].id);}}>
 {n>1?<button className="morpho-bubble side previous" style={tone(items[(i+n-1)%n].color)} disabled={disabled} aria-label="Morpho précédent" onClick={()=>onSelect(items[(i+n-1)%n].id)}><span>{items[(i+n-1)%n].name}</span></button>:<span/>}
 <button className={"morpho-bubble focus "+(active===m.id?"is-active":"")} style={{...tone(m.color),"--morpho-fade":m.fade+"s"} as CSSProperties} disabled={disabled} aria-label={"Déclencher "+m.name} onClick={onApply}><span className="bubble-glint"/><svg className="bubble-composition" viewBox="0 0 100 100" aria-hidden="true">{[0,1,2].map(j=><g key={j}><path d={"M 50 "+(50-15-j*12)+" A "+(15+j*12)+" "+(15+j*12)+" 0 0 0 50 "+(50+15+j*12)} fill="none" stroke="#90d5bb" strokeWidth="5" opacity={(m.loop?.levels[j]??0)>0?.8:.09}/><path d={"M 50 "+(50-15-j*12)+" A "+(15+j*12)+" "+(15+j*12)+" 0 0 1 50 "+(50+15+j*12)} fill="none" stroke="#d3c3ef" strokeWidth="5" opacity={j<(fxCounts?.[m.id]??0)?.85:.09}/></g>)}</svg><span className="bubble-name">{m.name}</span><small>{active===m.id?"En cours":"Déclencher"}</small></button>
 {n>1?<button className="morpho-bubble side next" style={tone(items[(i+1)%n].color)} disabled={disabled} aria-label="Morpho suivant" onClick={()=>onSelect(items[(i+1)%n].id)}><span>{items[(i+1)%n].name}</span></button>:<span/>}
 </div>
 <div className="morpho-dots">{items.map(v=><button key={v.id} aria-label={"Sélectionner "+v.name} aria-pressed={v.id===m.id} disabled={disabled} style={tone(v.color)} onClick={()=>onSelect(v.id)}/>)}</div>
 <div className="morpho-scene-caption"><span>{describeMorpho(m)}</span><small>{m.fade.toLocaleString("fr-FR")} s · transition</small></div>
 {transition>0&&<div className="morpho-progress" role="progressbar" aria-label="Métamorphose" aria-valuenow={Math.round(transition*100)} aria-valuemin={0} aria-valuemax={100}><i style={{width:transition*100+"%"}}/></div>}
 <p className="morpho-hint">{foot?(armed?"Relâcher pour lancer la bulle":"Appuyer · maintenir pour défiler · relâcher pour lancer"):"Touchez une bulle pour la lancer."}</p>
 </section>;
}
