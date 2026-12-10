import {useEffect,useRef,useState} from "react";
import {PianoBus,master,schedule,validMidi,FX_FADES} from "./engine";
import type {Event,FX} from "./engine";
import {LoopPlayback,readLoop,emptyLoop,makeLayer,nextBoundary,phase,LOOP_STORE,MIN_LOOP,MAX_LOOP,MAX_LAYERS} from "./loop";
import type {LoopProject} from "./loop";
import {encodeWav,download} from "../lib/wav";
import "./voice.css";
type Mode="idle"|"first"|"play"|"armed"|"overdub";
const keys:FX[]=["reverb","delay","glitch"];
const zero=()=>({reverb:0,delay:0,glitch:0});
type Config=Record<FX,{in:number;out:number;level:number}>;
function loadConfig():Config{
 const c=Object.fromEntries(keys.map(k=>[k,{...FX_FADES[k],level:.65}])) as Config;
 try{const p=JSON.parse(localStorage.getItem("pianow-fx-v1")||"null");for(const k of keys)for(const f of ["in","out","level"] as const){const v=p?.[k]?.[f];if(Number.isFinite(v))c[k][f]=Math.max(.02,Math.min(f==="level"?1:3,v));}}catch{/* defaults */}return c;
}
export default function LooperApp(){
 const [project,setProject]=useState(readLoop),[mode,setMode]=useState<Mode>("idle"),[position,setPosition]=useState(0),[settings,setSettings]=useState(false),[status,setStatus]=useState("Connecte ton piano pour jouer."),[busy,setBusy]=useState(false);
 const [config,setConfig]=useState(loadConfig),[fx,setFx]=useState(zero),[inputs,setInputs]=useState<MIDIInput[]>([]),[input,setInput]=useState(""),[outputs,setOutputs]=useState<MediaDeviceInfo[]>([]),[sink,setSink]=useState("");
 const p=useRef(project),m=useRef<Mode>("idle"),f=useRef(fx),c=useRef(config);
 const audio=useRef<AudioContext|null>(null),out=useRef<AudioNode|null>(null),live=useRef<PianoBus|null>(null),player=useRef<LoopPlayback|null>(null),origin=useRef(0),take=useRef<{start:number;end:number;events:Event[]}|null>(null),epoch=useRef(0),pending=useRef(false);
 const access=useRef<MIDIAccess|null>(null),port=useRef<MIDIInput|null>(null);
 function changeMode(v:Mode){m.current=v;setMode(v);}
 function save(next:LoopProject){p.current=next;setProject(next);try{localStorage.setItem(LOOP_STORE,JSON.stringify(next));}catch{setStatus("Stockage saturé : exporte le WAV.");}}
 async function ready(){
  if(!audio.current){audio.current=new AudioContext({latencyHint:"interactive"});out.current=master(audio.current);}
  const ctx=audio.current;if(ctx.state!=="running")await ctx.resume();
  if(!live.current){live.current=new PianoBus(ctx,out.current!,p.current.bpm,.8);for(const k of keys)live.current.fx(k,f.current[k],ctx.currentTime,c.current[k].in);}
  return ctx;
 }
 function initTake(start:number,end:number){take.current={start,end,events:keys.map(k=>({t:0,fx:k,value:f.current[k],fade:c.current[k].in}))};}
 function append(e:Event,at:number){const t=take.current;if(!t)return;if(at<t.start&&"fx"in e){t.events=t.events.filter(x=>!("fx"in x&&x.fx===e.fx));t.events.push({...e,t:0});return;}if(at>=t.start&&at<t.end&&t.events.length<30000)t.events.push({...e,t:at-t.start});}
 function midi(data:number[]){
  const ctx=audio.current;if(!ctx||ctx.state!=="running"||!live.current||!validMidi(data))return;
  const now=ctx.currentTime;live.current.midi(data,now);append({t:0,midi:data},now);
 }
 function select(id:string){
  if(port.current){port.current.onmidimessage=null;for(let ch=0;ch<16;ch++){midi([176+ch,64,0]);midi([176+ch,123,0]);}}
  const next=access.current?.inputs.get(id);port.current=next||null;setInput(next?.id||"");if(next)next.onmidimessage=e=>{if(e.data)midi(Array.from(e.data));};
 }
 async function connect(){try{await ready();if(!navigator.requestMIDIAccess)throw Error("Web MIDI indisponible sur ce navigateur.");if(access.current)access.current.onstatechange=null;
  access.current=await navigator.requestMIDIAccess({sysex:false});const refresh=()=>{const a=Array.from(access.current!.inputs.values()).filter(x=>x.state==="connected");setInputs(a);if(!a.some(x=>x.id===port.current?.id))select(a[0]?.id||"");setStatus(a.length?"Piano connecté.":"Aucun piano MIDI détecté.");};access.current.onstatechange=refresh;refresh();
 }catch(e){setStatus(String(e));}}
 async function scan(){try{await ready();setOutputs((await navigator.mediaDevices.enumerateDevices()).filter(x=>x.kind==="audiooutput"));}catch(e){setStatus(String(e));}}
 async function route(id:string){try{const ctx=await ready() as AudioContext&{setSinkId?:(id:string)=>Promise<void>};if(!ctx.setSinkId)throw Error("Choisis la sortie USB dans les réglages Android.");await ctx.setSinkId(id);setSink(id);}catch(e){setStatus(String(e));}}
 function startPlayback(ctx:AudioContext){player.current?.stop();origin.current=ctx.currentTime+.05;player.current=new LoopPlayback(ctx,out.current!,origin.current,()=>p.current);player.current.tick();changeMode("play");}
 function closeFirst(ctx:AudioContext,play:boolean){
  const t=take.current;if(!t)return;const duration=Math.min(MAX_LOOP,ctx.currentTime-t.start);take.current=null;
  const layer=makeLayer(t.events,duration,1);
  if(!layer){changeMode("idle");setPosition(0);setStatus("Joue quelques notes avant de fermer la boucle.");return;}
  save({...p.current,duration,layers:[layer]});
  if(play)startPlayback(ctx);else changeMode("idle");
  setStatus("Boucle sauvegardée.");
 }
 function closeOverdub(){
  const t=take.current;if(!t)return;take.current=null;
  const layer=makeLayer(t.events,p.current.duration,p.current.layers.length+1);
  if(layer&&p.current.layers.length<MAX_LAYERS){save({...p.current,layers:[...p.current.layers,layer]});setStatus("Couche ajoutée.");}
  else setStatus("Aucune note : couche ignorée.");
  changeMode("play");
 }
 async function main(){
  if(pending.current||busy)return;pending.current=true;const e=++epoch.current;
  try{const ctx=await ready();if(e!==epoch.current||document.visibilityState==="hidden")return;
   switch(m.current){
    case "idle":
     if(p.current.duration){startPlayback(ctx);break;}
     initTake(ctx.currentTime,ctx.currentTime+MAX_LOOP);changeMode("first");setStatus("Joue, puis ferme la boucle.");break;
    case "first":if(take.current&&ctx.currentTime-take.current.start>=MIN_LOOP)closeFirst(ctx,true);break;
    case "play":if(p.current.layers.length>=MAX_LAYERS){setStatus("12 couches maximum.");break;}{
     const at=nextBoundary(origin.current,p.current.duration,ctx.currentTime);initTake(at,at+p.current.duration);changeMode("armed");setStatus("La couche commence au prochain tour.");}break;
    case "armed":take.current=null;changeMode("play");setStatus("Superposition annulée.");break;
    case "overdub":setStatus("La couche se termine automatiquement en fin de tour.");break;
   }
  }catch(e){setStatus(String(e));}finally{pending.current=false;}
 }
 function stop(){
  epoch.current++;const ctx=audio.current;
  if(m.current==="first"&&ctx)closeFirst(ctx,false);
  // A partial overdub is deliberately cancelled; complete layers are never overwritten.
  take.current=null;player.current?.stop();player.current=null;changeMode("idle");setPosition(0);
  if(ctx&&live.current)for(let ch=0;ch<16;ch++){live.current.midi([176+ch,64,0]);live.current.midi([176+ch,123,0]);}
 }
 useEffect(()=>{
  const id=window.setInterval(()=>{
   const ctx=audio.current;if(!ctx||ctx.state!=="running")return;
   const now=ctx.currentTime,t=take.current;
   if(m.current==="first"&&t){setPosition(Math.min(MAX_LOOP,now-t.start));if(now>=t.end)closeFirst(ctx,true);}
   else if(m.current!=="idle"&&p.current.duration){
    if(m.current==="armed"&&t&&now>=t.start)changeMode("overdub");
    if(m.current==="overdub"&&t&&now>=t.end)closeOverdub();
    player.current?.tick();setPosition(phase(origin.current,p.current.duration,now));
   }
  },20);
  const hidden=()=>{if(document.visibilityState==="hidden"){stop();setStatus("Session interrompue. Boucles conservées.");}};
  document.addEventListener("visibilitychange",hidden);window.addEventListener("pagehide",stop);
  return()=>{clearInterval(id);document.removeEventListener("visibilitychange",hidden);window.removeEventListener("pagehide",stop);epoch.current++;player.current?.stop();live.current?.stop();if(port.current)port.current.onmidimessage=null;if(access.current)access.current.onstatechange=null;void audio.current?.close();};
 },[]);
 useEffect(()=>{if(mode==="idle"||!navigator.wakeLock)return;let active=true,lock:WakeLockSentinel|undefined;void navigator.wakeLock.request("screen").then(l=>{if(active)lock=l;else void l.release();}).catch(()=>{});return()=>{active=false;void lock?.release().catch(()=>{});};},[mode==="idle"]);
 async function toggleFx(k:FX){
  try{const ctx=await ready(),value=f.current[k]>0?0:c.current[k].level,fade=c.current[k][value>f.current[k]?"in":"out"];
   f.current={...f.current,[k]:value};setFx(f.current);live.current!.fx(k,value,ctx.currentTime,fade);append({t:0,fx:k,value,fade},ctx.currentTime);
  }catch(e){setStatus(String(e));}
 }
 function setting(k:FX,field:"in"|"out"|"level",value:number){c.current={...c.current,[k]:{...c.current[k],[field]:value}};setConfig(c.current);try{localStorage.setItem("pianow-fx-v1",JSON.stringify(c.current));}catch{setStatus("Réglages non sauvegardés.");}}
 function undo(){if(m.current==="first"||m.current==="armed"||m.current==="overdub")return;const old=p.current.layers.at(-1);if(!old)return;player.current?.mix(old.id,0);const layers=p.current.layers.slice(0,-1);if(!layers.length){stop();save({...p.current,duration:0,layers});}else save({...p.current,layers});}
 function mute(id:string){const layer=p.current.layers.find(x=>x.id===id);if(!layer)return;const muted=!layer.muted;player.current?.mix(id,muted?0:layer.volume);save({...p.current,layers:p.current.layers.map(x=>x.id===id?{...x,muted}:x)});}
 async function wav(){if(busy||m.current!=="idle"||!p.current.duration)return;setBusy(true);try{
  const snapshot=p.current,rate=44100,ctx=new OfflineAudioContext(2,Math.ceil((snapshot.duration+4)*rate),rate),output=master(ctx);
  for(const t of snapshot.layers)if(!t.muted)schedule(new PianoBus(ctx,output,snapshot.bpm,t.volume),t,0);
  const b=await ctx.startRendering();download(await encodeWav({rate,channels:[b.getChannelData(0),b.getChannelData(1)]}),"Pianow-boucle.wav");setStatus("Boucle exportée.");
 }catch(e){setStatus(String(e));}finally{setBusy(false);}}
 const active=mode!=="idle",duration=project.duration,progress=duration?position/duration:0;
 const label=mode==="first"?"Fermer la boucle":mode==="play"?"Superposer":mode==="armed"?"Annuler":mode==="overdub"?"Enregistrement…":duration?"Lire la boucle":"Enregistrer";
 return <main className="voice-studio simple-studio looper-studio">
 <header><div><h1>Pianow <i>•°</i></h1><p>{input?"Piano connecté":"Looper piano"}</p></div><button className="gear" aria-label="Configuration USB audio et MIDI" onClick={()=>setSettings(v=>!v)}>⚙</button></header>
 {settings&&<section className="voice-settings"><div className="section-head"><h2>Configuration</h2><button onClick={()=>setSettings(false)}>Fermer</button></div>
 <h3>MIDI</h3><button disabled={active} onClick={()=>void connect()}>Connecter USB MIDI</button><select aria-label="Entrée MIDI" disabled={active} value={input} onChange={e=>select(e.target.value)}><option value="">Entrée MIDI</option>{inputs.map(x=><option key={x.id} value={x.id}>{x.name||x.id}</option>)}</select>
 <h3>Audio USB</h3><button disabled={active} onClick={()=>void scan()}>Détecter les sorties audio</button><select aria-label="Sortie audio" disabled={active} value={sink} onChange={e=>void route(e.target.value)}><option value="">Sortie système</option>{outputs.filter(x=>x.deviceId).map(x=><option key={x.deviceId} value={x.deviceId}>{x.label||x.deviceId}</option>)}</select><p>Le looper enregistre le MIDI et utilise sa synthèse interne. Le routage USB dépend du navigateur.</p>
 <h3>FX</h3>{keys.map(k=><div className="fx-config" key={k}><strong>{k}</strong>{(["level","in","out"] as const).map(field=><label key={field}>{field==="level"?"Intensité":field==="in"?"Fade in":"Fade out"} : {field==="level"?Math.round(config[k][field]*100)+" %":config[k][field].toFixed(2)+" s"}<input type="range" min=".02" max={field==="level"?1:3} step=".02" value={config[k][field]} onChange={e=>setting(k,field,+e.target.value)}/></label>)}</div>)}
 <a href="?multipiste=1">Ancien multipiste et commande vocale</a></section>}
 <section className="loop-panel"><div className="loop-ring" aria-label="Position de boucle"><svg viewBox="0 0 160 160"><circle cx="80" cy="80" r="70" fill="none" stroke="#30443a" strokeWidth="7"/><circle cx="80" cy="80" r="70" fill="none" stroke={mode==="first"||mode==="overdub"?"#df8178":"#a9d9b5"} strokeWidth="7" strokeLinecap="round" strokeDasharray={439.82} strokeDashoffset={439.82*(1-Math.max(0,Math.min(1,progress)))} transform="rotate(-90 80 80)"/></svg><div><strong>{(mode==="first"?position:duration).toFixed(1)} s</strong><small>{mode==="armed"?"Prochain tour":mode==="overdub"||mode==="first"?"REC":mode==="play"?"En boucle":"Boucle"}</small></div></div>
 <button className={"loop-main "+(mode==="first"||mode==="overdub"?"record":"")} disabled={busy||mode==="overdub"} onClick={()=>void main()}>{label}</button>
 <div className="loop-controls"><button disabled={!active} onClick={stop}>Stop</button><button disabled={!project.layers.length||mode==="first"||mode==="armed"||mode==="overdub"||busy} onClick={undo}>Annuler couche</button><button disabled={active||busy||!duration} onClick={()=>void wav()}>WAV</button></div></section>
 <section className="voice-tracks"><div className="section-head"><h2>Couches</h2><span>{project.layers.length}/{MAX_LAYERS}</span></div>{project.layers.length===0&&<p>La première prise fixe la durée.</p>}{project.layers.map(t=><article key={t.id} className={t.muted?"muted-layer":""}><div className="track-top"><strong>{t.name}</strong><button onClick={()=>mute(t.id)}>{t.muted?"Muet":"Son"}</button></div><div className="lane"><div className="clip" style={{width:"100%"}}>{t.events.filter(e=>"midi"in e&&(e.midi[0]&240)===144&&e.midi[2]>0).slice(0,200).map((e,i)=><i key={i} style={{left:e.t/duration*100+"%"}}/>)}</div></div></article>)}</section>
 <section className="voice-effects">{keys.map(k=><article key={k}><button className={fx[k]>0?"active":""} onClick={()=>void toggleFx(k)}>{k==="reverb"?"Reverb":k==="delay"?"Delay":"Glitch"}</button><small>{Math.round(fx[k]*100)} %</small></article>)}</section>
 <p role="status" className="voice-status">{status}</p></main>;
}
