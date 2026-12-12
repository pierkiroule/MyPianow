import {useState} from "react";
import {counts,newEntry,trained,isTransport} from "./voiceLab";
import type {VoiceProfile,Stage,Mapping,VoiceEntry} from "./voiceLab";
type Props={profile:VoiceProfile;change:(p:VoiceProfile)=>void;training:string;disabled:boolean;capture:(id:string,stage:Stage)=>void;cancel:()=>void};
const fxLabels={reverb:"Reverb",delay:"Delay",glitch:"Glitch",all:"Tous les effets",record:"Enregistrer",stop:"Stop",play:"Lire",addTrack:"Ajouter piste",overdub:"Superposer"};
function describe(m:Mapping){return isTransport(m.fx)?fxLabels[m.fx]:fxLabels[m.fx]+" : "+(m.value===null?"bascule":Math.round(m.value*100)+" %");}
export default function VoiceWorkshop({profile,change,training,disabled,capture,cancel}:Props){
 const [active,setActive]=useState(profile.entries[0]?.id||""),[word,setWord]=useState("");
 const e=profile.entries.find(x=>x.id===active);
 const locked=disabled||!!training;
 const update=(patch:Partial<VoiceEntry>)=>{if(e&&!locked)change({...profile,entries:profile.entries.map(x=>x.id===e.id?{...x,...patch}:x)});};
 function add(){
  const name=word.trim();if(!name||locked||profile.entries.length>=12||profile.entries.some(x=>x.word.toLowerCase()===name.toLowerCase()))return;
  const entry=newEntry(name,[{fx:"reverb",value:null}]);change({...profile,entries:[...profile.entries,entry]});setActive(entry.id);setWord("");
 }
 function mappingAt(i:number,m:Mapping){if(e)update({mapping:e.mapping.map((x,j)=>j===i?m:x)});}
 return <section className="voice-workshop" aria-label="Atelier vocal">
 <h2>01 · Commande vocale</h2><p>Ton langage, ton studio. Tout reste sur cet appareil.</p>
 {training&&<div className="lab-live-cue"><p className="lab-cue" role="status" aria-live="polite">{training}</p><button onClick={cancel}>Arrêter la série</button></div>}
 <div className="lab-list">{profile.entries.map(x=><button type="button" className={x.id===active?"active":""} key={x.id} disabled={locked} onClick={()=>setActive(x.id)}>{x.word} · {trained(x)?"Prêt":(x.quiet.length+x.playing.length)+"/8"}</button>)}</div>
 <div className="lab-row"><input aria-label="Nouveau mot" maxLength={40} placeholder="Ex. Cosmos" value={word} disabled={locked} onChange={ev=>setWord(ev.target.value)} onKeyDown={ev=>{if(ev.key==="Enter")add();}}/><button disabled={locked||!word.trim()||profile.entries.length>=12||profile.entries.some(x=>x.word.toLowerCase()===word.trim().toLowerCase())} onClick={add}>+ Commande</button></div>
 {e&&<div className="lab-editor">
 <h3>{e.word}</h3><p>{e.mapping.map(describe).join(" · ")}</p>
 <label>Mot ou son à prononcer<input key={e.id} defaultValue={e.word} maxLength={40} disabled={locked} onBlur={ev=>{const name=ev.target.value.trim();if(name&&name!==e.word&&!profile.entries.some(x=>x.id!==e.id&&x.word.toLowerCase()===name.toLowerCase()))update({word:name,quiet:[],playing:[]});else ev.target.value=e.word;}}/></label>
 <h3>Actions associées</h3><p>Les effets sont réglés ensemble, puis les actions de pistes et de transport sont exécutées dans leur ordre.</p>
 {e.mapping.map((m,i)=><div className="lab-map" key={i}>
 <select aria-label={"Cible "+(i+1)} disabled={locked} value={m.fx} onChange={ev=>{const fx=ev.target.value as Mapping["fx"];mappingAt(i,{fx,value:fx==="all"?0:isTransport(fx)?null:m.value});}}>{Object.entries(fxLabels).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select>
 {isTransport(m.fx)?<span>Exécuter</span>:<select aria-label={"Action "+(i+1)} disabled={locked||m.fx==="all"} value={m.value===null?"toggle":m.value===0?"off":"set"} onChange={ev=>mappingAt(i,{...m,value:ev.target.value==="toggle"?null:ev.target.value==="off"?0:.65})}><option value="toggle">Basculer</option><option value="off">Couper</option><option value="set">Intensité</option></select>}
 <button aria-label={"Retirer action "+(i+1)} disabled={locked||e.mapping.length===1} onClick={()=>update({mapping:e.mapping.filter((_,j)=>j!==i)})}>×</button>
 {m.value!==null&&m.value>0&&m.fx!=="all"&&!isTransport(m.fx)&&<label className="lab-intensity">{Math.round(m.value*100)} %<input type="range" min=".05" max="1" step=".05" disabled={locked} value={m.value} onChange={ev=>mappingAt(i,{...m,value:+ev.target.value})}/></label>}
 </div>)}
 <button disabled={locked||e.mapping.length>=8} onClick={()=>update({mapping:[...e.mapping,{fx:"delay",value:.5}]})}>+ Action</button>
 <h3>Entraîner cette commande</h3>
 <div className="lab-step"><div><strong>1. Sans piano</strong><p>Prononce le mot au signal.</p><progress max={counts.quiet} value={e.quiet.length}/><small>{e.quiet.length}/3</small></div><button disabled={locked||e.quiet.length>=3} onClick={()=>capture(e.id,"quiet")}>Lancer la série</button></div>
 <div className="lab-step"><div><strong>2. En jouant</strong><p>Joue pendant la préparation. Au signal, prononce le mot dans ton jeu.</p><progress max={counts.playing} value={e.playing.length}/><small>{e.playing.length}/5</small></div><button disabled={locked||e.quiet.length<3||e.playing.length>=5} onClick={()=>capture(e.id,"playing")}>Lancer la série</button></div>
 <div className="lab-row"><button disabled={locked} onClick={()=>{if(confirm("Réinitialiser les exemples de cette commande ?"))update({quiet:[],playing:[]});}}>Réentraîner</button><button disabled={locked} onClick={()=>{if(confirm("Supprimer cette commande ?")){change({...profile,entries:profile.entries.filter(x=>x.id!==e.id)});setActive(profile.entries.find(x=>x.id!==e.id)?.id||"");}}}>Supprimer</button></div>
 </div>}
 <div className="lab-step"><div><strong>Le piano seul</strong><p>Joue sans parler pour apprendre au moteur ce qu’il doit ignorer.</p><progress max={5} value={profile.background.length}/><small>{profile.background.length}/5</small></div><button disabled={locked||profile.background.length>=5} onClick={()=>capture("","background")}>Lancer la série</button></div>
 <button disabled={locked||!profile.background.length} onClick={()=>change({...profile,background:[]})}>Réinitialiser les exemples du piano</button>
 <p>Les captures s’enchaînent automatiquement. Les actions vocales sont désactivées dans l’atelier.</p>
 </section>;
}
