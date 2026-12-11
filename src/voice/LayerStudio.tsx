import type {LayerProject,Layer} from "./layerMix";
import {MAX_LAYERS,MAX_LAYER_SECONDS} from "./layerMix";
import type {Recording} from "./recordingStore";
type Props={project:LayerProject;projects:LayerProject[];takes:Recording[];locked:boolean;connected:boolean;previewing:boolean;onChoose:(id:string)=>void;onChange:(p:LayerProject)=>void;onPreview:()=>void;onRecord:()=>void;onMix:()=>void;onClose:()=>void;onDelete:()=>void};
export default function LayerStudio({project,projects,takes,locked,connected,previewing,onChoose,onChange,onPreview,onRecord,onMix,onClose,onDelete}:Props){
 const candidates=takes.filter(t=>t.status!=="recording"&&t.frames/t.rate<=MAX_LAYER_SECONDS&&!project.tracks.some(l=>l.takeId===t.id));
 const missing=project.tracks.some(t=>!takes.some(x=>x.id===t.takeId)),duration=Math.max(0,...project.tracks.map(l=>{const t=takes.find(x=>x.id===l.takeId);return t?t.frames/t.rate+l.offset:0;})),tooLong=duration>MAX_LAYER_SECONDS+.001;
 function patch(i:number,v:Partial<Layer>){onChange({...project,tracks:project.tracks.map((t,j)=>i===j?{...t,...v}:t)});}
 return <section className="layer-studio" aria-label="Studio multipiste">
 <div className="section-head"><div><h2>Superposer</h2><p>{project.tracks.length} pistes · {Math.ceil(duration)} s</p></div><button disabled={locked} onClick={onClose}>Fermer</button></div>
 {projects.length>1&&<label>Composition<select aria-label="Composition multipiste" value={project.id} disabled={locked} onChange={e=>onChoose(e.target.value)}>{projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
 <label>Nom<input aria-label="Nom de la composition" value={project.name} disabled={locked||previewing} maxLength={70} onChange={e=>onChange({...project,name:e.target.value})}/></label>
 <div className="layer-tracks">{project.tracks.map((l,i)=>{const t=takes.find(x=>x.id===l.takeId);return <article key={l.takeId+"-"+i}>
 <div className="layer-track-title"><span className="layer-dot" style={{background:["#9dc8b6","#b7a9df","#deb49c","#a7c7d9","#d9c18c","#d4a9cc"][i%6]}}/>
 <strong>Piste {i+1} · {t?.name|| (t?"Improvisation":"Introuvable")}</strong><button aria-label={"Muet piste "+(i+1)} aria-pressed={l.muted} disabled={locked||previewing} onClick={()=>patch(i,{muted:!l.muted})}>{l.muted?"Muet":"Son"}</button><button disabled={locked||previewing||project.tracks.length===1} aria-label={"Retirer piste "+(i+1)} onClick={()=>onChange({...project,tracks:project.tracks.filter((_,j)=>j!==i)})}>×</button></div>
 <label className="rec-slider"><span>Volume<strong>{Math.round(l.volume*100)}%</strong></span><input aria-label={"Volume piste "+(i+1)} type="range" min="0" max="1" step=".01" value={l.volume} disabled={locked||previewing} onChange={e=>patch(i,{volume:+e.target.value})}/></label>
 <details><summary>Alignement · {Math.round(l.offset*1000)} ms</summary><label className="rec-slider"><span>Décaler la piste</span><input aria-label={"Décalage piste "+(i+1)} type="range" min="-2000" max="2000" step="5" value={Math.round(l.offset*1000)} disabled={locked||previewing} onChange={e=>patch(i,{offset:+e.target.value/1000})}/></label></details>
 </article>;})}</div>
 {missing||tooLong?<p className="rec-warning">{missing?"Une piste source manque. Retire-la.":"Composition limitée à 3 minutes."}</p>:null}
 <div className="layer-actions"><button disabled={locked||missing||tooLong} onClick={onPreview}>{previewing?"■ Arrêter":"▶ Écouter"}</button><button className="morpho-save" disabled={locked||previewing||missing||tooLong||project.tracks.length>=MAX_LAYERS} onClick={onRecord}>{connected?"＋ Enregistrer une piste":"Connecter le piano"}</button><button disabled={locked||previewing||missing||tooLong} onClick={onMix}>Créer le mix final</button></div>
 {candidates.length>0&&project.tracks.length<MAX_LAYERS&&<details><summary>Ajouter une prise existante</summary><select aria-label="Ajouter une prise existante" value="" disabled={locked||previewing} onChange={e=>{const t=candidates.find(x=>x.id===e.target.value);if(t)onChange({...project,tracks:[...project.tracks,{takeId:t.id,offset:0,volume:.8,muted:false}]});}}><option value="">Choisir une prise</option>{candidates.map(t=><option key={t.id} value={t.id}>{t.name||new Date(t.created).toLocaleString("fr-FR")}</option>)}</select></details>}
 <p className="rec-caption">Joue sur les pistes précédentes. Chaque nouvelle piste reste indépendante. Le mix final apparaît dans tes créations, exportable en WAV ou MP3.</p><button disabled={locked||previewing} onClick={onDelete}>Supprimer la composition (garder les prises)</button>
 </section>;
}
