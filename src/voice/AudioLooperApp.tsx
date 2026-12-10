import {useEffect,useRef,useState} from "react";
import {PianoBus,FX_FADES} from "./engine";
import type {FX} from "./engine";
import {audioDevices,openUsb,captureLock} from "../engine/audio/devices";
import {audioBuffer,collect,persistAudio,restoreAudio,MAX_SECONDS,MAX_LAYERS} from "./audioLoops";
import type {AudioProject} from "./audioLoops";
import {encodeWav,download} from "../lib/wav";
import "./voice.css";
type Mode="idle"|"first"|"closing"|"play"|"armed"|"overdub";
const keys:FX[]=["reverb","delay","glitch"],zero=()=>({reverb:0,delay:0,glitch:0});
type Config=Record<FX,{in:number;out:number;level:number}>;
function loadConfig():Config{const p=Object.fromEntries(keys.map(k=>[k,{...FX_FADES[k],level:.4}])) as Config;try{const saved=JSON.parse(localStorage.getItem("pianow-fx-v1")||"null");for(const k of keys)for(const f of ["in","out","level"] as const)if(Number.isFinite(saved?.[k]?.[f]))p[k][f]=Math.max(.02,Math.min(f==="level"?1:3,saved[k][f]));}catch{/* defaults */}return p;}
export default function AudioLooperApp(){
 const [project,setProject]=useState<AudioProject|null>(null),[loaded,setLoaded]=useState(false),[mode,setMode]=useState<Mode>("idle"),[position,setPosition]=useState(0),[settings,setSettings]=useState(false),[status,setStatus]=useState("Connecte le piano en audio USB."),[busy,setBusy]=useState(false);
 const [devices,setDevices]=useState<MediaDeviceInfo[]>([]),[device,setDevice]=useState(""),[connected,setConnected]=useState(false),[outputs,setOutputs]=useState<MediaDeviceInfo[]>([]),[sink,setSink]=useState(""),[safe,setSafe]=useState(false),[monitor,setMonitor]=useState(false),[config,setConfig]=useState(loadConfig),[fx,setFx]=useState(zero);
 const p=useRef<AudioProject|null>(null),m=useRef<Mode>("idle"),f=useRef(fx),c=useRef(config),confirmed=useRef(false),active=useRef(true),operation=useRef(false),saveQueue=useRef(Promise.resolve());
 const ctx=useRef<AudioContext|null>(null),stream=useRef<MediaStream|null>(null),release=useRef<(()=>void)|null>(null),source=useRef<MediaStreamAudioSourceNode|null>(null),bus=useRef<PianoBus|null>(null),worklet=useRef<AudioWorkletNode|null>(null),monitorGain=useRef<GainNode|null>(null),mix=useRef<GainNode|null>(null);
 const origin=useRef(0),voices=useRef(new Map<string,{node:AudioBufferSourceNode;gain:GainNode}>()),take=useRef<{id:string;start:number;end:number;parts:Float32Array[][];first:boolean;play:boolean}|null>(null);
 function change(v:Mode){m.current=v;setMode(v);}
 function save(next:AudioProject|null){p.current=next;setProject(next);saveQueue.current=saveQueue.current.then(()=>persistAudio(next)).catch(()=>{if(active.current)setStatus("Stockage indisponible : exporte le WAV avant de fermer.");});}
 useEffect(()=>{active.current=true;void restoreAudio().then(v=>{if(active.current){p.current=v;setProject(v);}}).catch(e=>{if(active.current)setStatus(String(e));}).finally(()=>{if(active.current)setLoaded(true);});return()=>{active.current=false;};},[]);
 async function scan(){try{const list=await audioDevices();setDevices(list);if(!list.some(d=>d.deviceId===device))setDevice(list[0]?.deviceId||"");setOutputs((await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==="audiooutput"));setStatus(list.length?"Sélectionne puis connecte l’entrée USB.":"Aucune entrée Yamaha/USB visible. Autorise Microphone dans Chrome, puis actualise.");}catch(e){setStatus(String(e));}}
 function stopVoices(){for(const v of voices.current.values()){try{v.node.stop();}catch{}v.node.disconnect();v.gain.disconnect();}voices.current.clear();}
 function disconnect(){stop(false);stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;source.current?.disconnect();source.current=null;worklet.current?.disconnect();worklet.current=null;bus.current?.stop();bus.current=null;monitorGain.current?.disconnect();monitorGain.current=null;release.current?.();release.current=null;setConnected(false);setMonitor(false);}
 async function ready(){if(!ctx.current){const a=new AudioContext({latencyHint:"interactive"});ctx.current=a;mix.current=a.createGain();mix.current.gain.value=.8;mix.current.connect(a.destination);}if(ctx.current.state!=="running")await ctx.current.resume();return ctx.current;}
 async function connect(){if(operation.current||m.current!=="idle")return;const d=devices.find(x=>x.deviceId===device);if(!d){setStatus("Sélectionne une entrée audio USB.");return;}operation.current=true;setBusy(true);try{
  disconnect();const a=await ready();release.current=await captureLock();
  const usb=await openUsb(d);stream.current=usb.stream;if(!active.current)throw Error("Page fermée.");
  await a.audioWorklet.addModule(import.meta.env.BASE_URL+"loop-capture.worklet.js");
  const w=new AudioWorkletNode(a,"pianow-loop-capture",{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1],channelCount:2,channelCountMode:"explicit"});worklet.current=w;w.connect(a.destination);
  const mg=a.createGain();mg.gain.value=0;monitorGain.current=mg;mg.connect(a.destination);
  // Same FX rack as before, but fed exclusively with real USB PCM. No MIDI synth.
  const b=new PianoBus(a,w,100,1,mg);bus.current=b;
  source.current=a.createMediaStreamSource(usb.stream);source.current.connect(b.input);
  for(const k of keys)b.fx(k,f.current[k],a.currentTime,c.current[k].in);
  w.port.onmessage=e=>{if(worklet.current!==w||!active.current)return;const t=take.current;if(!t||t.id!==e.data.id)return;if(e.data.channels)t.parts.push(e.data.channels);if(e.data.done)finish(t,e.data.frames);};
  usb.track.addEventListener("ended",()=>{if(stream.current===usb.stream){disconnect();setStatus("Piano USB déconnecté.");}});
  setConnected(true);setStatus("Audio USB connecté. Son original, sans synthèse.");
 }catch(e){disconnect();setStatus(String(e));}finally{operation.current=false;setBusy(false);}}
 async function route(id:string){try{const a=await ready() as AudioContext&{setSinkId?:(id:string)=>Promise<void>};if(!a.setSinkId)throw Error("Choisis la sortie USB dans les réglages Android.");await a.setSinkId(id);setSink(id);}catch(e){setStatus(String(e));}}
 function adjustMix(){const a=ctx.current;if(!a||!mix.current)return;const n=p.current?.layers.filter(x=>!x.muted).length||1;mix.current.gain.setTargetAtTime(.8/n,a.currentTime,.015);}
 function addVoice(id:string,at:number){const a=ctx.current,q=p.current,l=q?.layers.find(x=>x.id===id);if(!a||!q||!l||voices.current.has(id))return;const node=a.createBufferSource(),gain=a.createGain();node.buffer=audioBuffer(a,q,l);node.loop=true;gain.gain.value=l.muted?0:1;node.connect(gain).connect(mix.current!);node.start(at);voices.current.set(id,{node,gain});adjustMix();}
 function startPlayback(){const a=ctx.current,q=p.current;if(!a||!q)return;stopVoices();origin.current=a.currentTime+.06;for(const l of q.layers)addVoice(l.id,origin.current);change("play");}
 function begin(first:boolean,start:number,end:number){const a=ctx.current,w=worklet.current;if(!a||!w)return;const id=crypto.randomUUID();take.current={id,start,end,parts:[],first,play:true};w.port.postMessage({type:"start",id,start,end});change(first?"first":"armed");}
 function finish(t:NonNullable<typeof take.current>,frames:number){
  if(take.current!==t)return;take.current=null;const a=ctx.current;if(!a)return;
  try{
   const expected=t.end-t.start;if(frames!==expected)throw Error("Capture USB incomplète. Recommence la prise.");
   if(frames<a.sampleRate*.6)throw Error("Boucle trop courte.");
   const channels=collect(t.parts,frames);let peak=0;for(const ch of channels)for(let i=0;i<ch.length;i++)peak=Math.max(peak,Math.abs(ch[i]));
   if(peak<.0005)throw Error("Aucun signal audio USB détecté.");
   const layer={id:crypto.randomUUID(),channels,muted:false};
   if(t.first){save({rate:a.sampleRate,frames,layers:[layer]});if(t.play)startPlayback();else change("idle");}
   else{const q=p.current!;save({...q,layers:[...q.layers,layer]});const d=q.frames/q.rate,at=origin.current+Math.ceil((a.currentTime+.06-origin.current)/d)*d;addVoice(layer.id,at);change("play");}
   setStatus("Couche audio sauvegardée.");
  }catch(e){change(p.current&&voices.current.size?"play":"idle");setStatus(String(e));}
 }
 async function main(){if(operation.current||busy||!loaded)return;operation.current=true;try{
  const a=await ready(),q=p.current;
  if(!confirmed.current){setSettings(true);setStatus("Désactive Audio Loopback sur le Yamaha et confirme dans Configuration.");return;}
  if(m.current==="idle"&&q){startPlayback();return;}
  if(!worklet.current){setSettings(true);setStatus("Connecte l’entrée audio USB.");return;}
  if(m.current==="idle"){const start=Math.ceil((a.currentTime+.08)*a.sampleRate);begin(true,start,start+MAX_SECONDS*a.sampleRate);setStatus("Joue, puis ferme la boucle.");}
  else if(m.current==="first"){const t=take.current;if(!t)return;const end=Math.min(t.end,Math.ceil((a.currentTime+.04)*a.sampleRate));if(end-t.start<a.sampleRate*.6)return;t.end=end;worklet.current.port.postMessage({type:"finish",id:t.id,end});change("closing");}
  else if(m.current==="play"&&q){if(q.layers.length>=MAX_LAYERS){setStatus("Six couches maximum.");return;}if(q.rate!==a.sampleRate){setStatus("Fréquence audio différente : exporte la boucle avant une nouvelle capture.");return;}const d=q.frames/q.rate,at=origin.current+Math.ceil((a.currentTime+.1-origin.current)/d)*d;const start=Math.round(at*a.sampleRate);begin(false,start,start+q.frames);}
  else if(m.current==="armed"){const t=take.current;if(t)worklet.current.port.postMessage({type:"cancel",id:t.id});take.current=null;change("play");}
 }catch(e){setStatus(String(e));}finally{operation.current=false;}}
 function stop(keepFirst=true){const t=take.current,a=ctx.current;stopVoices();setPosition(0);
  if(t&&t.first&&keepFirst&&a&&worklet.current){const end=Math.min(t.end,Math.ceil((a.currentTime+.04)*a.sampleRate));if(end-t.start>=a.sampleRate*.6){t.play=false;t.end=end;worklet.current.port.postMessage({type:"finish",id:t.id,end});change("closing");return;}}
  if(t)worklet.current?.port.postMessage({type:"cancel",id:t.id});take.current=null;change("idle");
 }
 useEffect(()=>{const timer=window.setInterval(()=>{const a=ctx.current;if(!a)return;const t=take.current,q=p.current,now=a.currentTime;if(m.current==="first"&&t)setPosition(Math.max(0,now-t.start/a.sampleRate));else if(q&&(m.current==="play"||m.current==="armed"||m.current==="overdub")){if(m.current==="armed"&&t&&now*a.sampleRate>=t.start)change("overdub");setPosition(Math.max(0,now-origin.current)%(q.frames/q.rate));}},40);
  const hidden=()=>{if(document.hidden){stop(false);if(monitorGain.current)monitorGain.current.gain.value=0;setMonitor(false);setStatus("Session interrompue. Couches terminées conservées.");}};
  document.addEventListener("visibilitychange",hidden);
  return()=>{clearInterval(timer);document.removeEventListener("visibilitychange",hidden);stopVoices();stream.current?.getTracks().forEach(t=>t.stop());release.current?.();void ctx.current?.close();};
 },[]);
 function setMonitoring(v:boolean){if(v&&!confirmed.current)return;const a=ctx.current;if(a&&monitorGain.current){monitorGain.current.gain.setTargetAtTime(v?.65:0,a.currentTime,.02);setMonitor(v);}}
 function toggleFx(k:FX){if(!bus.current||!ctx.current){setStatus("Connecte l’audio USB pour activer les FX.");return;}const value=f.current[k]?0:c.current[k].level,fade=c.current[k][value>f.current[k]?"in":"out"];f.current={...f.current,[k]:value};setFx(f.current);bus.current.fx(k,value,ctx.current.currentTime,fade);}
 function setting(k:FX,field:"in"|"out"|"level",v:number){c.current={...c.current,[k]:{...c.current[k],[field]:v}};setConfig(c.current);try{localStorage.setItem("pianow-fx-v1",JSON.stringify(c.current));}catch{/* session only */}}
 function mute(id:string){const q=p.current;if(!q)return;const l=q.layers.find(x=>x.id===id);if(!l)return;const muted=!l.muted,v=voices.current.get(id);if(v&&ctx.current)v.gain.gain.setTargetAtTime(muted?0:1,ctx.current.currentTime,.02);save({...q,layers:q.layers.map(x=>x.id===id?{...x,muted}:x)});adjustMix();}
 function undo(){const q=p.current;if(!q||take.current)return;const l=q.layers.at(-1)!;const v=voices.current.get(l.id);if(v){try{v.node.stop();}catch{}v.node.disconnect();v.gain.disconnect();voices.current.delete(l.id);}if(q.layers.length===1){stop(false);save(null);}else{save({...q,layers:q.layers.slice(0,-1)});adjustMix();}}
 async function wav(){const q=p.current;if(!q||busy||m.current!=="idle")return;setBusy(true);try{const a=new OfflineAudioContext(2,q.frames,q.rate),layers=q.layers.filter(l=>!l.muted),g=a.createGain();g.gain.value=.8/Math.max(1,layers.length);g.connect(a.destination);for(const l of layers){const s=a.createBufferSource();s.buffer=audioBuffer(a,q,l);s.connect(g);s.start();}const b=await a.startRendering();download(await encodeWav({rate:b.sampleRate,channels:[b.getChannelData(0),b.getChannelData(1)]}),"Pianow-audio.wav");setStatus("WAV audio original exporté.");}catch(e){setStatus(String(e));}finally{setBusy(false);}}
 const duration=project?project.frames/project.rate:0,playing=mode!=="idle",progress=duration?position/duration:position/MAX_SECONDS;
 const label=mode==="first"?"Fermer la boucle":mode==="closing"?"Sauvegarde…":mode==="play"?"Superposer":mode==="armed"?"Annuler":mode==="overdub"?"Enregistrement…":duration?"Lire la boucle":"Enregistrer";
 return <main className="voice-studio simple-studio looper-studio"><header><div><h1>Pianow <i>•°</i></h1><p>{connected?"Audio USB connecté":"Looper piano · audio USB"}</p></div><button className="gear" aria-label="Configuration USB audio et MIDI" onClick={()=>setSettings(v=>!v)}>⚙</button></header>
 {settings&&<section className="voice-settings"><div className="section-head"><h2>Configuration</h2><button onClick={()=>setSettings(false)}>Fermer</button></div><h3>Audio USB</h3><button disabled={playing||busy} onClick={()=>void scan()}>Détecter le piano USB</button><select aria-label="Entrée audio USB" disabled={playing||busy} value={device} onChange={e=>setDevice(e.target.value)}><option value="">Choisir le piano</option>{devices.map(d=><option key={d.deviceId} value={d.deviceId}>{d.label}</option>)}</select><button disabled={playing||busy||!device} onClick={()=>void connect()}>Connecter audio USB</button>
 <label>Sortie audio<select aria-label="Sortie audio" disabled={playing||busy} value={sink} onChange={e=>void route(e.target.value)}><option value="">Sortie système</option>{outputs.filter(d=>d.deviceId).map(d=><option key={d.deviceId} value={d.deviceId}>{d.label||d.deviceId}</option>)}</select></label>
 <label className="trigger-check"><input type="checkbox" checked={safe} disabled={playing} onChange={e=>{confirmed.current=e.target.checked;setSafe(e.target.checked);if(!e.target.checked)setMonitoring(false);}}/>Audio Loopback désactivé sur le Yamaha</label>
 <label className="trigger-check"><input type="checkbox" checked={monitor} disabled={!connected||!safe} onChange={e=>setMonitoring(e.target.checked)}/>Écouter les FX en direct (sans renvoyer le piano sec)</label>
 <p>Le piano joue normalement avec Local Control ON. Le retour facultatif ne contient que les effets. Les FX sont enregistrés avec l’audio. Aucune synthèse MIDI.</p>
 <h3>FX</h3>{keys.map(k=><div className="fx-config" key={k}><strong>{k}</strong>{(["level","in","out"] as const).map(field=><label key={field}>{field==="level"?"Intensité":field==="in"?"Fade in":"Fade out"} : {field==="level"?Math.round(config[k][field]*100)+" %":config[k][field].toFixed(2)+" s"}<input type="range" min=".02" max={field==="level"?1:3} step=".02" value={config[k][field]} onChange={e=>setting(k,field,+e.target.value)}/></label>)}</div>)}<a href="?midi-loop=1">Ancien looper MIDI</a></section>}
 <section className="loop-panel"><div className="loop-ring" aria-label="Position de boucle"><svg viewBox="0 0 160 160"><circle cx="80" cy="80" r="70" fill="none" stroke="#30443a" strokeWidth="7"/><circle cx="80" cy="80" r="70" fill="none" stroke={mode==="first"||mode==="overdub"?"#df8178":"#a9d9b5"} strokeWidth="7" strokeLinecap="round" strokeDasharray={439.82} strokeDashoffset={439.82*(1-Math.max(0,Math.min(1,progress)))} transform="rotate(-90 80 80)"/></svg><div><strong>{(mode==="first"?position:duration).toFixed(1)} s</strong><small>{mode==="armed"?"Prochain tour":mode==="first"||mode==="overdub"?"REC":mode==="play"?"En boucle":"Boucle"}</small></div></div><button className={"loop-main "+(mode==="first"||mode==="overdub"?"record":"")} disabled={!loaded||busy||mode==="overdub"||mode==="closing"} onClick={()=>void main()}>{label}</button><div className="loop-controls"><button disabled={!playing} onClick={()=>stop()}>Stop</button><button disabled={!project||!!take.current||busy} onClick={undo}>Annuler couche</button><button disabled={playing||busy||!project} onClick={()=>void wav()}>WAV</button></div></section>
 <section className="voice-tracks"><div className="section-head"><h2>Couches</h2><span>{project?.layers.length||0}/{MAX_LAYERS}</span></div>{!project&&<p>La première prise fixe la durée.</p>}{project?.layers.map((l,i)=><article key={l.id} className={l.muted?"muted-layer":""}><div className="track-top"><strong>Couche {i+1}</strong><button onClick={()=>mute(l.id)}>{l.muted?"Muet":"Son"}</button></div><div className="lane"><div className="clip" style={{width:"100%"}}/></div></article>)}</section>
 <section className="voice-effects">{keys.map(k=><article key={k}><button className={fx[k]?"active":""} onClick={()=>toggleFx(k)}>{k==="reverb"?"Reverb":k==="delay"?"Delay":"Glitch"}</button><small>{Math.round(fx[k]*100)} %</small></article>)}</section><p role="status" className="voice-status">{status}</p></main>;
}
