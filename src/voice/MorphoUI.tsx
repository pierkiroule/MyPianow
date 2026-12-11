import {useState,useRef} from "react";
import type {CSSProperties} from "react";
import {createMorpho,describeMorpho,moveMorpho,MORPHO_COLORS,morphoFx} from "./morpho";
import type {Morpho,MorphoKey,RhythmAction} from "./morpho";
import {limits} from "./liveRack";
import type {LiveFx} from "./liveRack";
const fields: {key:MorphoKey;label:string;suffix:string}[]=[{key:"felt",label:"Feutré",suffix:"%"},{key:"reverb",label:"Espace",suffix:"%"},{key:"delay",label:"Écho",suffix:"%"},{key:"width",label:"Largeur",suffix:"%"},{key:"bass",label:"Graves",suffix:" dB"},{key:"mid",label:"Médiums",suffix:" dB"},{key:"treble",label:"Aigus",suffix:" dB"}];
const tone=(color:string)=>({"--bubble":color} as CSSProperties);
export function MorphoCarousel({items,selected,active,armed,scanning,disabled,foot,transition,labDisabled,onSelect,onApply,onLab}:{items:Morpho[];selected:string;active:string;armed:boolean;scanning:boolean;disabled:boolean;foot:boolean;transition:number;labDisabled:boolean;onSelect:(id:string)=>void;onApply:()=>void;onLab:()=>void}){
 const i=Math.max(0,items.findIndex(m=>m.id===selected)),m=items[i],n=items.length;
 const touch=useRef<number|null>(null);
 return <section className={"morpho-carousel "+(armed?"armed":"")} aria-label="Carrousel de Morphos">
 <div className="morpho-section-top"><span className="morpho-mode">{armed?(scanning?"Défilement…":"Mode Morpho · choisir / valider"):"Mode Piano"}</span><button className="morpho-text-button" disabled={disabled||labDisabled} onClick={onLab}>Mon labo ↗</button></div>
 <div className="bubble-stage" onTouchStart={e=>{touch.current=e.touches[0]?.clientX??null;}} onTouchEnd={e=>{if(disabled||touch.current===null)return;const d=(e.changedTouches[0]?.clientX??touch.current)-touch.current;touch.current=null;if(Math.abs(d)>45)onSelect(items[(i+(d<0?1:n-1))%n].id);}}>
 {n>1?<button className="morpho-bubble side previous" style={tone(items[(i+n-1)%n].color)} disabled={disabled} aria-label="Morpho précédent" onClick={()=>onSelect(items[(i+n-1)%n].id)}><span>{items[(i+n-1)%n].name}</span></button>:<span/>}
 <button className={"morpho-bubble focus "+(active===m.id?"is-active":"")} style={{...tone(m.color),"--morpho-fade":m.fade+"s"} as CSSProperties} disabled={disabled} aria-label={"Déclencher "+m.name} onClick={onApply}><span className="bubble-glint"/><span className="bubble-name">{m.name}</span><small>{active===m.id?"En cours":"Déclencher"}</small></button>
 {n>1?<button className="morpho-bubble side next" style={tone(items[(i+1)%n].color)} disabled={disabled} aria-label="Morpho suivant" onClick={()=>onSelect(items[(i+1)%n].id)}><span>{items[(i+1)%n].name}</span></button>:<span/>}
 </div>
 <div className="morpho-dots">{items.map(v=><button key={v.id} aria-label={"Sélectionner "+v.name} aria-pressed={v.id===m.id} disabled={disabled} style={tone(v.color)} onClick={()=>onSelect(v.id)}/>)}</div>
 <div className="morpho-scene-caption"><span>{describeMorpho(m)}</span><small>{m.fade.toLocaleString("fr-FR")} s · transition</small></div>
 {transition>0&&<div className="morpho-progress" role="progressbar" aria-label="Métamorphose" aria-valuenow={Math.round(transition*100)} aria-valuemin={0} aria-valuemax={100}><i style={{width:transition*100+"%"}}/></div>}
 <p className="morpho-hint">{foot?(armed?"Maintenir pour défiler · appui bref pour lancer":"Double appui central sans note tenue pour entrer"):"Touchez une bulle pour la lancer."}</p>
 </section>;
}
export function MorphoLab({items,fx,locked,onChange,onPreview,onRhythm}:{items:Morpho[];fx:LiveFx;locked:boolean;onChange:(items:Morpho[])=>boolean;onPreview:(m:Morpho)=>void;onRhythm:()=>void}){
 const [draft,setDraft]=useState<Morpho|null>(null);
 function patch(p:Partial<Morpho>){setDraft(d=>d?{...d,...p}:d);}
 function save(){if(!draft||!draft.name.trim())return;const m={...draft,name:draft.name.trim().slice(0,24)};const next=items.some(v=>v.id===m.id)?items.map(v=>v.id===m.id?m:v):[...items,m];if(onChange(next))setDraft(null);}
 return <section className="morpho-lab">
 <div className="section-head"><div><h2>Labo Morpho</h2><p>Une bulle, une ambiance.</p></div><button onClick={onRhythm} disabled={locked}>Rythme ↗</button></div>
 {draft?<div className="morpho-form">
 <div className="morpho-bubble lab-preview" style={tone(draft.color)}><strong>{draft.name||"Morpho"}</strong></div>
 <label>Nom<input aria-label="Nom du Morpho" value={draft.name} maxLength={24} onChange={e=>patch({name:e.target.value})} disabled={locked}/></label>
 <div className="morpho-colors" role="group" aria-label="Couleur">{MORPHO_COLORS.map((c,i)=><button key={c} aria-label={"Couleur "+(i+1)} aria-pressed={draft.color===c} style={tone(c)} onClick={()=>patch({color:c})} disabled={locked}/>)}</div>
 <div className="morpho-mix">{fields.slice(0,4).map(f=><label key={f.key} className="rec-slider"><span>{f.label}<strong>{draft.fx[f.key]}{f.suffix}</strong></span><input aria-label={f.label} type="range" min={limits[f.key][0]} max={limits[f.key][1]} step={1} value={draft.fx[f.key]} disabled={locked} onChange={e=>patch({fx:{...draft.fx,[f.key]:+e.target.value}})}/></label>)}</div>
 <details><summary>Couleur du piano · égaliseur</summary>{fields.slice(4).map(f=><label key={f.key} className="rec-slider"><span>{f.label}<strong>{draft.fx[f.key]}{f.suffix}</strong></span><input aria-label={f.label} type="range" min={limits[f.key][0]} max={limits[f.key][1]} value={draft.fx[f.key]} disabled={locked} onChange={e=>patch({fx:{...draft.fx,[f.key]:+e.target.value}})}/></label>)}</details>
 <label className="rec-slider"><span>Métamorphose<strong>{draft.fade.toLocaleString("fr-FR")} s</strong></span><input aria-label="Durée de métamorphose" type="range" min=".25" max="12" step=".25" value={draft.fade} disabled={locked} onChange={e=>patch({fade:+e.target.value})}/></label>
 <label>Rythme<select aria-label="Rythme du Morpho" value={draft.rhythm} disabled={locked} onChange={e=>patch({rhythm:e.target.value as RhythmAction})}><option value="keep">Inchangé</option><option value="on">Lancer le pattern courant</option><option value="off">Arrêter le rythme</option></select></label>
 <div className="morpho-form-actions"><button disabled={locked} onClick={()=>patch({fx:morphoFx(fx)})}>Capturer le son actuel</button><button disabled={locked} onClick={()=>onPreview(draft)}>Écouter</button></div>
 <button className="morpho-save" disabled={locked||!draft.name.trim()} onClick={save}>Enregistrer la bulle</button><button onClick={()=>setDraft(null)}>Annuler</button></div>:
 <><div className="morpho-list">{items.map((m,i)=><article key={m.id}><button className="morpho-mini-bubble" style={tone(m.color)} aria-label={"Modifier "+m.name} onClick={()=>setDraft(structuredClone(m))} disabled={locked}/><button className="morpho-list-name" disabled={locked} onClick={()=>setDraft(structuredClone(m))}><strong>{m.name}</strong><small>{describeMorpho(m)} · {m.fade} s</small></button><button aria-label={"Monter "+m.name} disabled={locked||i===0} onClick={()=>onChange(moveMorpho(items,m.id,-1))}>↑</button><button aria-label={"Descendre "+m.name} disabled={locked||i===items.length-1} onClick={()=>onChange(moveMorpho(items,m.id,1))}>↓</button><button aria-label={"Supprimer "+m.name} disabled={locked||items.length<=1} onClick={()=>{if(confirm("Supprimer cette bulle ?"))onChange(items.filter(v=>v.id!==m.id));}}>×</button></article>)}</div>
 <button className="morpho-save" disabled={locked||items.length>=16} onClick={()=>setDraft(createMorpho(fx))}>＋ Nouvelle bulle</button><p className="rec-caption">L’ordre des bulles est celui du carrousel. Jusqu’à 16 Morphos.</p></>}
 </section>;
}
