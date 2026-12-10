import {useState} from "react";
import type {Rule,Condition} from "./triggers";
import {sourceOf,validCondition,noteName} from "./triggers";
import type {Mapping} from "./voiceLab";
import {isTransport} from "./voiceLab";
import type {ScoreMeta} from "./score";
const defaults:Record<Condition["kind"],Condition>={note:{kind:"note",note:108},chord:{kind:"chord",notes:[60,64,67]},pedal:{kind:"pedal",cc:67},velocity:{kind:"velocity",min:105},density:{kind:"density",min:8},silence:{kind:"silence",ms:1500},marker:{kind:"marker",at:0}};
const labels={note:"Note",chord:"Accord exact",pedal:"Pédale / CC",velocity:"Attaque forte",density:"Densité (notes/s)",silence:"Respiration MIDI",marker:"Marqueur"};
const names:Record<Mapping["fx"],string>={reverb:"Reverb",delay:"Delay",glitch:"Glitch",all:"Tous les effets",record:"Enregistrer",stop:"Stop",play:"Lire",addTrack:"Nouvelle piste",overdub:"Superposer"};
type Props={rules:Rule[];change:(r:Rule[])=>void;score:ScoreMeta|null;peaks:number[];importScore:(f:File)=>void;removeScore:()=>void;updateScore:(m:ScoreMeta)=>void;disabled:boolean;armed:boolean;arm:(v:boolean)=>void;learn:(cb:(notes:number[])=>void)=>void;cancelLearn:()=>void};
export default function TriggerWorkshop(p:Props){
 const [tab,setTab]=useState<"score"|"midi"|"sense">("score"),[kind,setKind]=useState<Condition["kind"]>("marker"),[selected,setSelected]=useState(""),[learning,setLearning]=useState(false),[cursor,setCursor]=useState(0);
 const rows=p.rules.filter(r=>sourceOf(r.condition)===tab);
 const r=rows.find(x=>x.id===selected)||rows[0];
 const change=(patch:Partial<Rule>)=>{if(r&&!p.disabled)p.change(p.rules.map(x=>x.id===r.id?{...x,...patch}:x));};
 function add(){
  if(p.disabled||p.rules.length>=100)return;
  const c=kind==="marker"?{kind:"marker" as const,at:cursor}:defaults[kind];
  const rule:Rule={id:crypto.randomUUID(),name:labels[kind],condition:c,enabled:true,mapping:[{fx:"reverb",value:.6}]};
  p.change([...p.rules,rule]);setSelected(rule.id);
 }
 function editCondition(c:Condition){if(validCondition(c))change({condition:c});}
 function mapAt(i:number,m:Mapping){if(r)change({mapping:r.mapping.map((x,j)=>i===j?m:x)});}
 function pick(t:typeof tab){p.cancelLearn();setLearning(false);setTab(t);setSelected("");setKind(t==="score"?"marker":t==="midi"?"note":"velocity");}
 const choices=Object.keys(defaults).filter(k=>sourceOf(defaults[k as Condition["kind"]])===tab) as Condition["kind"][];
 return <section className="voice-workshop" aria-label="Déclencheurs intelligents">
 <h2>Déclencheurs intelligents</h2><p>Une condition, plusieurs actions. Active-les uniquement lorsque tu veux jouer avec elles.</p>
 <label className="trigger-check"><input type="checkbox" checked={p.armed} disabled={p.disabled} onChange={e=>p.arm(e.target.checked)}/> Activer MIDI, Sense et marqueurs</label>
 <div className="lab-list">{(["score","midi","sense"] as const).map(t=><button key={t} className={tab===t?"active":""} disabled={p.disabled} onClick={()=>pick(t)}>{t==="score"?"02 · Score":t==="midi"?"03 · MIDI":"04 · Sense"}</button>)}</div>
 {tab==="score"&&<div className="lab-editor">
 <h3>Bande-son</h3><input aria-label="Importer une bande-son" type="file" accept="audio/*,.mp3,.wav" disabled={p.disabled} onChange={e=>{const f=e.target.files?.[0];if(f)p.importScore(f);e.target.value="";}}/>
 {p.score&&<><p>{p.score.name} · {p.score.duration.toFixed(1)} s</p>
 <div className="score-wave" onClick={e=>{if(p.disabled)return;const rect=e.currentTarget.getBoundingClientRect();setCursor(Math.round(Math.min(1,Math.max(0,(e.clientX-rect.left)/rect.width))*p.score!.duration*10)/10);}}>
 <svg viewBox="0 0 320 60" aria-label="Forme d’onde de la bande-son" role="img">{p.peaks.map((v,i)=><line key={i} x1={i*2+1} x2={i*2+1} y1={30-v*28} y2={30+v*28} stroke="currentColor" strokeWidth="1.2"/>)}{rows.map(x=>x.condition.kind==="marker"&&<line key={x.id} x1={320*x.condition.at/p.score!.duration} x2={320*x.condition.at/p.score!.duration} y1="0" y2="60" stroke="#f0bd83" strokeWidth="2"/>)}<line x1={320*cursor/p.score.duration} x2={320*cursor/p.score.duration} y1="0" y2="60" stroke="white" strokeWidth="1"/></svg>
 </div>
 <label>Position du marqueur : {cursor.toFixed(1)} s<input type="range" min="0" max={p.score.duration} step=".1" value={Math.min(cursor,p.score.duration)} disabled={p.disabled} onChange={e=>setCursor(+e.target.value)}/></label>
 <label>Volume bande-son : {Math.round(p.score.volume*100)} %<input type="range" min="0" max="1" step=".05" value={p.score.volume} disabled={p.disabled} onChange={e=>p.updateScore({...p.score!,volume:+e.target.value})}/></label>
 <label className="trigger-check"><input type="checkbox" checked={p.score.include} disabled={p.disabled} onChange={e=>p.updateScore({...p.score!,include:e.target.checked})}/> Inclure dans le WAV</label>
 <button disabled={p.disabled} onClick={p.removeScore}>Retirer la bande-son</button></>}
 <p>Les marqueurs pilotent les effets pendant la prise. Le résultat est enregistré en automations, puis relu sans redéclencher le scénario.</p></div>}
 <div className="lab-row"><select aria-label="Type de déclencheur" disabled={p.disabled} value={kind} onChange={e=>setKind(e.target.value as Condition["kind"])}>{choices.map(k=><option key={k} value={k}>{labels[k]}</option>)}</select><button disabled={p.disabled||p.rules.length>=100} onClick={add}>+ Déclencheur</button></div>
 <div className="lab-list">{rows.map(x=><button key={x.id} className={r?.id===x.id?"active":""} disabled={p.disabled} onClick={()=>{p.cancelLearn();setLearning(false);setSelected(x.id);}}}>{x.name} {x.enabled?"":"(off)"}{x.condition.kind==="marker"?" · "+x.condition.at.toFixed(1)+" s":""}</button>)}</div>
 {r&&<div className="lab-editor">
 <label>Nom<input key={r.id} defaultValue={r.name} disabled={p.disabled} maxLength={40} onBlur={e=>change({name:e.target.value.trim()||labels[r.condition.kind]})}/></label>
 <label className="trigger-check"><input type="checkbox" checked={r.enabled} disabled={p.disabled} onChange={e=>change({enabled:e.target.checked})}/> Actif</label>
 {r.condition.kind==="note"&&<label>Note MIDI · {noteName(r.condition.note)}<input type="number" min="0" max="127" value={r.condition.note} disabled={p.disabled} onChange={e=>editCondition({kind:"note",note:+e.target.value})}/></label>}
 {r.condition.kind==="chord"&&<label>Notes MIDI séparées par une virgule<input key={r.id+":"+r.condition.notes.join(",")} defaultValue={r.condition.notes.join(", ")} disabled={p.disabled} onBlur={e=>{const v=e.target.value.split(",").map(x=>Number(x.trim()));if(validCondition({kind:"chord",notes:v}))editCondition({kind:"chord",notes:v});else e.target.value=(r.condition as {notes:number[]}).notes.join(", ");}}/></label>}
 {(r.condition.kind==="note"||r.condition.kind==="chord")&&<button disabled={p.disabled} onClick={()=>{if(learning){p.cancelLearn();setLearning(false);return;}const k=r.condition.kind;setLearning(true);p.learn(notes=>{setLearning(false);editCondition(k==="note"?{kind:"note",note:notes[0]}:{kind:"chord",notes});});}}>{learning?"Joue maintenant · annuler":"Apprendre au clavier"}</button>}
 {r.condition.kind==="pedal"&&<label>Contrôleur MIDI (64 sustain, 67 douce)<input type="number" min="0" max="127" disabled={p.disabled} value={r.condition.cc} onChange={e=>editCondition({kind:"pedal",cc:+e.target.value})}/></label>}
 {r.condition.kind==="velocity"&&<label>Vélocité minimale : {r.condition.min}<input type="range" min="1" max="127" value={r.condition.min} disabled={p.disabled} onChange={e=>editCondition({kind:"velocity",min:+e.target.value})}/></label>}
 {r.condition.kind==="density"&&<label>Notes par seconde : {r.condition.min}<input type="range" min="2" max="30" value={r.condition.min} disabled={p.disabled} onChange={e=>editCondition({kind:"density",min:+e.target.value})}/></label>}
 {r.condition.kind==="silence"&&<label>Durée sans nouvelle note et touches relâchées : {r.condition.ms} ms<input type="range" min="200" max="10000" step="100" value={r.condition.ms} disabled={p.disabled} onChange={e=>editCondition({kind:"silence",ms:+e.target.value})}/></label>}
 {r.condition.kind==="marker"&&<label>Position (secondes)<input type="number" min="0" max={p.score?.duration||180} step=".1" value={r.condition.at} disabled={p.disabled} onChange={e=>editCondition({kind:"marker",at:+e.target.value})}/></label>}
 <h3>Actions</h3>{r.mapping.map((m,i)=><div className="lab-map" key={i}><select aria-label={"Cible "+(i+1)} value={m.fx} disabled={p.disabled} onChange={e=>{const fx=e.target.value as Mapping["fx"];mapAt(i,{fx,value:fx==="all"?0:isTransport(fx)?null:.6});}}>{Object.entries(names).filter(([k])=>tab!=="score"||!isTransport(k as Mapping["fx"])).map(([k,n])=><option key={k} value={k}>{n}</option>)}</select>{isTransport(m.fx)?<span>Exécuter</span>:<select aria-label={"Action "+(i+1)} value={m.value===null?"toggle":m.value===0?"off":"set"} disabled={p.disabled||m.fx==="all"} onChange={e=>mapAt(i,{...m,value:e.target.value==="toggle"?null:e.target.value==="off"?0:.6})}><option value="toggle">Basculer</option><option value="off">Couper</option><option value="set">Intensité</option></select>}<button disabled={p.disabled||r.mapping.length===1} onClick={()=>change({mapping:r.mapping.filter((_,j)=>j!==i)})} aria-label="Retirer action">×</button>{!isTransport(m.fx)&&m.fx!=="all"&&m.value!==null&&m.value>0&&<label className="lab-intensity">{Math.round(m.value*100)} %<input type="range" min=".05" max="1" step=".05" value={m.value} disabled={p.disabled} onChange={e=>mapAt(i,{...m,value:+e.target.value})}/></label>}</div>)}
 <button disabled={p.disabled||r.mapping.length>=8} onClick={()=>change({mapping:[...r.mapping,{fx:"delay",value:.5}]})}>+ Action</button>
 <button disabled={p.disabled} onClick={()=>{p.cancelLearn();setLearning(false);p.change(p.rules.filter(x=>x.id!==r.id));setSelected("");}}>Supprimer le déclencheur</button>
 </div>}
 </section>;
}
