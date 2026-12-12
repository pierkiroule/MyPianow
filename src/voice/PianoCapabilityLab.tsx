import {useEffect,useRef,useState} from "react";

export type PianoSample={peak:number;rms:number};
export type PianoControl={cc:number;name:string;normal:number;test:number};
export type LabProbe="clear"|"detected"|"uncertain";
const CONTROLS:PianoControl[]=[
 {cc:74,name:"Filtre (brillance)",normal:64,test:12},
 {cc:71,name:"Résonance",normal:64,test:100},
 {cc:73,name:"Attaque",normal:64,test:105},
 {cc:72,name:"Relâchement",normal:64,test:105},
 {cc:91,name:"Réverbération",normal:40,test:115},
 {cc:93,name:"Chorus",normal:0,test:110},
 {cc:11,name:"Expression",normal:127,test:25},
 {cc:7,name:"Volume de la partie MIDI",normal:100,test:20},
 {cc:10,name:"Panoramique",normal:64,test:15}
];
type Result={time:string;key:string;label:string;detail:string};
type Props={identity:string;connected:boolean;midiIn:boolean;midiOut:boolean;rawPeak:number;pedal:string;onClose:()=>void;measure:(signal:AbortSignal,midi:boolean,control?:{cc:number;value:number;restore:number})=>Promise<PianoSample>;tone:(signal:AbortSignal)=>Promise<void>;probe:(signal:AbortSignal)=>Promise<LabProbe>};
const db=(n:number)=>n>0?(20*Math.log10(n)).toFixed(1)+" dBFS":"Silence";
const sample=(s:PianoSample)=>"Crête "+db(s.peak)+" · RMS "+db(s.rms);
const delta=(a:number,b:number)=>a>0&&b>0?(20*Math.log10(b/a)).toFixed(1)+" dB":"Non mesurable";
function stored(key:string):Result[]{try{const x=JSON.parse(localStorage.getItem(key)||"[]");return Array.isArray(x)?x.filter(e=>e&&typeof e.key==="string"&&typeof e.detail==="string"&&typeof e.label==="string"&&typeof e.time==="string").slice(-80):[];}catch{return [];}}
export default function PianoCapabilityLab(p:Props){
 const storageKey="morpho-piano-capabilities-v1:"+p.identity;
 const [results,setResults]=useState<Result[]>(()=>stored(storageKey)),[busy,setBusy]=useState(""),[status,setStatus]=useState(""),[useMidi,setUseMidi]=useState(p.midiOut),[showReport,setShowReport]=useState(false),[selected,setSelected]=useState(74);
 const [normal,setNormal]=useState<PianoSample|null>(null),[minimum,setMinimum]=useState<PianoSample|null>(null),[toneReady,setToneReady]=useState(""),[abReady,setAbReady]=useState<PianoControl|null>(null);
 const [answers,setAnswers]=useState<Record<string,string>>(()=>Object.fromEntries(stored(storageKey).filter(e=>e.key.startsWith("answer:")).map(e=>[e.key,e.detail])));
 const controller=useRef<AbortController|null>(null),active=useRef(true);
 useEffect(()=>{active.current=true;const stop=()=>{if(document.hidden)controller.current?.abort();};document.addEventListener("visibilitychange",stop);return()=>{active.current=false;controller.current?.abort();document.removeEventListener("visibilitychange",stop);};},[]);
 useEffect(()=>{if(!p.connected)controller.current?.abort();},[p.connected]);
 function save(key:string,label:string,detail:string){if(!active.current)return;setResults(old=>{const next=[...old.filter(e=>e.key!==key),{time:new Date().toISOString(),key,label,detail}].slice(-80);try{localStorage.setItem(storageKey,JSON.stringify(next));}catch{}return next;});}
 function answer(key:string,label:string,detail:string){setAnswers(old=>({...old,[key]:detail}));save(key,label,detail);}
 async function run(label:string,fn:(signal:AbortSignal)=>Promise<void>){if(controller.current||!p.connected)return;const ac=new AbortController();controller.current=ac;setBusy(label);setStatus(label+"…");try{await fn(ac.signal);if(!ac.signal.aborted&&active.current)setStatus("Test terminé.");}catch(e){if(active.current&&!ac.signal.aborted){const message=(e as Error)?.message||String(e);setStatus(message);save("error:"+label,label,"Erreur : "+message);}}finally{if(controller.current===ac)controller.current=null;if(active.current){setBusy("");if(ac.signal.aborted)setStatus("Test interrompu.");}}}
 const disabled=!!busy||!p.connected;
 const yesNo=(key:string,label:string)=><div className="lab-choices">{["Oui","Non","Incertain"].map(v=><button key={v} disabled={disabled} aria-pressed={answers[key]===v} onClick={()=>answer(key,label,v)}>{v}</button>)}</div>;
 const report=["Morpho Piano •° — Rapport de capacités",p.identity,"Date : "+new Date().toLocaleString("fr-FR"),"Audio USB : "+(p.connected?"connecté":"absent"),"Entrée MIDI : "+(p.midiIn?"ouverte":"absente"),"Sortie MIDI : "+(p.midiOut?"ouverte":"absente"),...results.map(e=>e.time+" | "+e.label+" : "+e.detail),"Les mesures USB ne prouvent pas à elles seules ce qui sort physiquement des enceintes."].join("\n");
 async function copy(){try{await navigator.clipboard.writeText(report);setStatus("Rapport copié.");}catch{setShowReport(true);}}
 return <section className="piano-capability-lab">
 <div className="section-head"><h2>Labo piano</h2><button onClick={p.onClose}>Fermer</button></div>
 <p>Découvre ce que ton instrument sait réellement faire. Les retours audio et MIDI continus sont coupés pendant les essais. Aucun son de piano virtuel.</p>
 <p className="rec-caption">Volume modéré, aucune touche ni pédale tenue. Si tu utilisais Local Control OFF manuellement, rétablis le jeu direct. Les tests MIDI envoient une note au moteur natif sur le canal 16 réservé aux essais.</p>
 {!p.connected&&<p className="rec-warning">Connecte le piano dans Configuration avant de lancer les mesures.</p>}
 <article><h3>1 · Signal USB et MIDI</h3><div className="capability-line"><strong>Audio entrant</strong><span>{p.connected?db(p.rawPeak):"Déconnecté"}</span></div><meter aria-label="Signal USB du piano" min={0} max={1} value={Math.min(1,Math.sqrt(p.rawPeak))}/><div className="capability-line"><strong>Entrée MIDI</strong><span>{p.midiIn?"Ouverte":"Absente"}</span></div><p>{p.pedal}</p><div className="capability-line"><strong>Sortie MIDI</strong><span>{p.midiOut?"Ouverte":"Absente"}</span></div>
 <button disabled={disabled} onClick={()=>void run("Mesure du clavier",async signal=>{const s=await p.measure(signal,false);save("usb","Audio USB (jeu manuel)",sample(s));})}>Mesurer 2 s · joue une note</button>
 <button disabled={disabled||!p.midiOut} onClick={()=>void run("Note MIDI native",async signal=>{const s=await p.measure(signal,true);save("midi-out","Note MIDI canal 16",sample(s));})}>Jouer une note via MIDI</button>
 <p>Après ce dernier test, as-tu entendu le piano natif ?</p>{yesNo("answer:midi-note","Note MIDI audible")}
 <button disabled={disabled} onClick={()=>void run("Test de bouclage",async signal=>{const x=await p.probe(signal);save("loopback","Retour USB vers l’entrée",x==="clear"?"Non détecté lors du test":x==="detected"?"Détecté — désactiver Audio Loopback":"Incertain — refaire en silence");})}>Vérifier Audio Loopback</button>
 <small>{results.find(e=>e.key==="usb")?.detail}</small><small>{results.find(e=>e.key==="midi-out")?.detail}</small><small>{results.find(e=>e.key==="loopback")?.detail}</small></article>
 <article><h3>2 · Enceintes : peut-on isoler le son traité ?</h3><p>Le test compare le signal USB du moteur et l’audibilité d’un bref signal envoyé par le téléphone. Aucun retour continu n’est activé.</p>
 <label className="rec-monitor"><input type="checkbox" checked={useMidi&&p.midiOut} disabled={disabled||!p.midiOut} onChange={e=>{setUseMidi(e.target.checked);setNormal(null);setMinimum(null);}}/>Utiliser la même note MIDI pour les deux mesures</label>
 <h4>A · Volume normal, modéré</h4>
 <button disabled={disabled} onClick={()=>void run("Mesure au volume normal",async signal=>{const s=await p.measure(signal,useMidi&&p.midiOut);setNormal(s);save("volume-normal","USB au volume normal",sample(s));})}>{useMidi&&p.midiOut?"Mesurer la note MIDI":"Mesurer · joue un do"}</button><small>{normal?sample(normal):"Pas encore mesuré."}</small>
 <button disabled={disabled} onClick={()=>void run("Signal retour volume normal",async signal=>{setToneReady("");await p.tone(signal);setToneReady("normal");})}>Tester les enceintes</button>
 {toneReady==="normal"&&<><p>As-tu entendu les deux bips dans le piano ?</p>{yesNo("answer:tone-normal","Bips dans le piano, volume normal")}</>}
 <h4>B · Mets le volume physique au minimum</h4><p>Ne change rien d’autre. Rejoue la même note si le MIDI n’est pas utilisé.</p>
 <button disabled={disabled||!normal} onClick={()=>void run("Mesure au volume minimum",async signal=>{const s=await p.measure(signal,useMidi&&p.midiOut);setMinimum(s);save("volume-min","USB au volume minimum",sample(s));if(normal)save("volume-delta","Variation du signal USB",delta(normal.rms,s.rms));})}>Mesurer au minimum</button><small>{minimum?sample(minimum):"Pas encore mesuré."}</small>
 <p>Le son direct du piano est-il devenu inaudible ?</p>{yesNo("answer:direct-muted","Son direct inaudible au minimum")}
 <button disabled={disabled||!normal} onClick={()=>void run("Signal retour volume minimum",async signal=>{setToneReady("");await p.tone(signal);setToneReady("min");})}>Tester les enceintes au minimum</button>
 {toneReady==="min"&&<><p>Les deux bips sortent-ils encore du piano ?</p>{yesNo("answer:tone-min","Bips dans le piano, volume minimum")}</>}
 {normal&&minimum&&<div className="capability-result"><strong>Variation USB : {delta(normal.rms,minimum.rms)}</strong><p>{normal.peak<.001?"Signal de référence insuffisant. Refaire la mesure.":minimum.peak<.001?"Le signal USB est très faible au minimum : ce réglage ne convient probablement pas.":answers["answer:direct-muted"]==="Oui"&&answers["answer:tone-normal"]==="Oui"&&answers["answer:tone-min"]==="Oui"?"Piste prometteuse : le son direct est inaudible, le signal USB subsiste et le retour reste audible. À confirmer avec un test de traitement réel.":answers["answer:tone-min"]==="Non"&&answers["answer:tone-normal"]==="Oui"?"Le volume minimum coupe aussi le retour vers les enceintes. Il ne permet pas l’isolation recherchée.":"Signal USB toujours mesurable. Termine les observations auditives pour conclure."}</p></div>}
 <p><strong>Remets le volume physique à son niveau habituel avant de poursuivre.</strong></p></article>
 <article><h3>3 · Moteur natif : commandes MIDI</h3><p>Compare deux notes identiques, avant et après une commande MIDI. Le CLP-825 reconnaît ces familles de contrôleurs, mais leur effet réel dépend du timbre et du canal. Le canal 16 doit être disponible. Les valeurs de référence sont rétablies après l’essai (pas les réglages antérieurs inconnus).</p>
 <label>Transformation<select value={selected} disabled={disabled} onChange={e=>{setSelected(+e.target.value);setAbReady(null);}}>{CONTROLS.map(c=><option key={c.cc} value={c.cc}>{c.name} · CC{c.cc}</option>)}</select></label>
 <button disabled={disabled||!p.midiOut} onClick={()=>{const c=CONTROLS.find(x=>x.cc===selected)!;if(!confirm("Essai sur le canal MIDI 16 : deux notes seront jouées. Le contrôleur reviendra à "+c.normal+". Utilise uniquement un canal 16 libre, volume modéré."))return;setAbReady(null);void run(c.name,async signal=>{const a=await p.measure(signal,true,{cc:c.cc,value:c.normal,restore:c.normal});await new Promise(resolve=>setTimeout(resolve,300));if(signal.aborted)throw Error("Interrompu");const b=await p.measure(signal,true,{cc:c.cc,value:c.test,restore:c.normal});save("cc:"+c.cc,c.name+" (CC"+c.cc+")","A "+sample(a)+" / B "+sample(b)+" / variation RMS "+delta(a.rms,b.rms));setAbReady(c);});}}>Comparer A / B</button>
 {abReady&&<><p>As-tu perçu une différence de timbre ou de volume entre A et B ?</p>{yesNo("answer:cc:"+abReady.cc,abReady.name+" — différence audible")}</>}
 <small>{results.find(e=>e.key==="cc:"+selected)?.detail}</small><p>Un écart de niveau seul ne prouve pas une modification du filtre. Une absence de différence ne prouve pas que le contrôleur est incompatible.</p></article>
 <article><h3>4 · Rapport de compatibilité</h3><p>{results.length} résultat(s), mémorisés localement pour cet instrument.</p><div className="connection-log">{results.map(e=><div key={e.key}><time>{new Date(e.time).toLocaleTimeString("fr-FR")}</time><strong>{e.label}</strong><span>{e.detail}</span></div>)}</div><button disabled={!!busy} onClick={()=>void copy()}>Copier le rapport</button>{showReport&&<textarea readOnly value={report} rows={10} aria-label="Rapport de compatibilité"/>}<button disabled={!!busy} onClick={()=>{if(confirm("Effacer les résultats de ce piano ?")){setResults([]);setAnswers({});setNormal(null);setMinimum(null);setAbReady(null);setToneReady("");try{localStorage.removeItem(storageKey);}catch{}}}}>Effacer les résultats</button></article>
 {busy&&<button className="lab-stop" onClick={()=>controller.current?.abort()}>Arrêter le test</button>}<p role="status" aria-live="polite">{status}</p>
 <a href="https://jp.yamaha.com/files/download/other_assets/6/2308726/CLP-825_midi_reference_En_A0.pdf" target="_blank" rel="noreferrer">Référence MIDI officielle Yamaha CLP-825</a>
 </section>;
}
