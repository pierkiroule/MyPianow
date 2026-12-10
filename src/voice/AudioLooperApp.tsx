import {useEffect,useRef,useState} from "react";
import {PianoBus,FX_FADES} from "./engine";
import type {FX} from "./engine";
import {captureLock} from "../engine/audio/devices";
import {listLoopDevices,revealLoopDevices,openLoopUsb,audioError} from "./looperUsb";
import {audioBuffer,collect,persistAudio,restoreAudio,MAX_SECONDS,MAX_LAYERS} from "./audioLoops";
import type {AudioProject} from "./audioLoops";
import {encodeWav,download} from "../lib/wav";
import "./voice.css";
type Mode="idle"|"first"|"closing"|"play"|"armed"|"overdub";
const keys:FX[]=["reverb","delay","glitch"],zero=()=>({reverb:0,delay:0,glitch:0});
// Musical presets: no user-adjustable fade or gain controls.
const FX_CONFIG:Record<FX,{in:number;out:number;level:number}>={
 reverb:{...FX_FADES.reverb,level:.4},delay:{...FX_FADES.delay,level:.35},glitch:{...FX_FADES.glitch,level:.3}
};
export default function AudioLooperApp(){
 const [project,setProject]=useState<AudioProject|null>(null),[loaded,setLoaded]=useState(false),[mode,setMode]=useState<Mode>("idle"),[position,setPosition]=useState(0),[settings,setSettings]=useState(false),[status,setStatus]=useState("Connecte le piano en audio USB."),[busy,setBusy]=useState(false);
 const [devices,setDevices]=useState<MediaDeviceInfo[]>([]),[device,setDevice]=useState(""),[connected,setConnected]=useState(false),[outputs,setOutputs]=useState<MediaDeviceInfo[]>([]),[sink,setSink]=useState(""),[safe,setSafe]=useState(false),[fx,setFx]=useState(zero),[inputNames,setInputNames]=useState<string[]>([]),[needsPermission,setNeedsPermission]=useState(false),[level,setLevel]=useState(0);
 const p=useRef<AudioProject|null>(null),m=useRef<Mode>("idle"),f=useRef(fx),confirmed=useRef(false),active=useRef(true),operation=useRef(false),saveQueue=useRef(Promise.resolve());
 const ctx=useRef<AudioContext|null>(null),stream=useRef<MediaStream|null>(null),release=useRef<(()=>void)|null>(null),source=useRef<MediaStreamAudioSourceNode|null>(null),bus=useRef<PianoBus|null>(null),worklet=useRef<AudioWorkletNode|null>(null),monitorGain=useRef<GainNode|null>(null),mix=useRef<GainNode|null>(null),analyser=useRef<AnalyserNode|null>(null),meterData=useRef(new Float32Array(1024));
 const origin=useRef(0),voices=useRef(new Map<string,{node:AudioBufferSourceNode;gain:GainNode}>()),take=useRef<{id:string;start:number;end:number;parts:Float32Array[][];first:boolean;play:boolean;armed:boolean;created:number}|null>(null);
 function change(v:Mode){m.current=v;setMode(v);}
 function save(next:AudioProject|null){p.current=next;setProject(next);saveQueue.current=saveQueue.current.then(()=>persistAudio(next)).then(()=>{if(active.current&&p.current===next)setStatus("Boucle sauvegardée localement.");}).catch(()=>{if(active.current)setStatus("Stockage indisponible : exporte le WAV avant de fermer.");});}
 useEffect(()=>{active.current=true;void restoreAudio().then(v=>{if(active.current){p.current=v;setProject(v);}}).catch(e=>{if(active.current)setStatus(String(e));}).finally(()=>{if(active.current)setLoaded(true);});return()=>{active.current=false;};},[]);
 function updateDevices(result:Awaited<ReturnType<typeof listLoopDevices>>){
  setDevices(result.usb);setOutputs(result.outputs);setInputNames(result.inputs.map(d=>d.label||"Entrée non identifiée"));setNeedsPermission(result.inputs.some(d=>!d.label)||!result.usb.length);
  const selected=result.usb.find(d=>d.deviceId===device)||result.usb[0];setDevice(selected?.deviceId||"");return selected;
 }
 async function scan(permission=false){
  if(operation.current)return;operation.current=true;setBusy(true);
  try{const result=permission?await revealLoopDevices():await listLoopDevices();updateDevices(result);setStatus(result.usb.length?"Piano USB détecté. Connecte-le.":permission?"Chrome ne présente aucune entrée USB identifiée. Vérifie le câble et le routage Android.":"Autorise l’accès audio pour afficher les périphériques.");}
  catch(e){setStatus(audioError(e));}finally{operation.current=false;setBusy(false);}
 }
 function stopVoices(){for(const v of voices.current.values()){try{v.node.stop();}catch{}v.node.disconnect();v.gain.disconnect();}voices.current.clear();}
 function disconnect(){stop(false);confirmed.current=false;setSafe(false);analyser.current?.disconnect();analyser.current=null;setLevel(0);stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;source.current?.disconnect();source.current=null;worklet.current?.disconnect();worklet.current=null;bus.current?.stop();bus.current=null;monitorGain.current?.disconnect();monitorGain.current=null;release.current?.();release.current=null;setConnected(false);f.current=zero();setFx(f.current);}
 async function ready(){if(!ctx.current||ctx.current.state==="closed"){const a=new AudioContext({latencyHint:"interactive"});ctx.current=a;mix.current=a.createGain();mix.current.gain.value=.8;mix.current.connect(a.destination);}if(ctx.current.state!=="running")await ctx.current.resume();if(ctx.current.state!=="running")throw Error("Audio suspendu. Réessaie avec la page visible.");return ctx.current;}
 async function connect(){if(operation.current||m.current!=="idle")return;operation.current=true;setBusy(true);try{
  const a=await ready();const result=await listLoopDevices();const d=updateDevices(result);if(!d){setStatus("Autorise l’accès audio pour identifier le piano.");return;}
  disconnect();release.current=await captureLock();
  const usb=await openLoopUsb(d);stream.current=usb.stream;if(!active.current)throw Error("Page fermée.");
  if(!a.audioWorklet)throw Error("AudioWorklet indisponible : ouvre Pianow dans Chrome.");await a.audioWorklet.addModule(import.meta.env.BASE_URL+"loop-capture.worklet.js");
  const w=new AudioWorkletNode(a,"pianow-loop-capture",{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1],channelCount:2,channelCountMode:"explicit"});worklet.current=w;w.connect(a.destination);
  const mg=a.createGain();mg.gain.value=0;monitorGain.current=mg;mg.connect(a.destination);
  // Same FX rack as before, but fed exclusively with real USB PCM. No MIDI synth.
  const b=new PianoBus(a,w,100,1,mg);bus.current=b;
  source.current=a.createMediaStreamSource(usb.stream);source.current.connect(b.input);const meter=a.createAnalyser();meter.fftSize=1024;source.current.connect(meter);analyser.current=meter;
  for(const k of keys)b.fx(k,f.current[k],a.currentTime,FX_CONFIG[k].in);
  w.port.onmessage=e=>{if(worklet.current!==w||!active.current)return;const t=take.current;if(!t||t.id!==e.data.id)return;if(e.data.error){abortTake(e.data.error);return;}if(e.data.armed)t.armed=true;if(e.data.channels)t.parts.push(e.data.channels);if(e.data.done)finish(t,e.data.frames);};
  usb.track.addEventListener("ended",()=>{if(stream.current===usb.stream){disconnect();setStatus("Piano USB déconnecté. Couches conservées.");}});
  w.onprocessorerror=()=>{if(worklet.current===w){disconnect();setStatus("Moteur de capture interrompu. Reconnecte le piano.");}};
  setOutputs((await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==="audiooutput"));setConnected(true);setNeedsPermission(false);setStatus("Audio USB connecté. Son original, sans synthèse.");
 }catch(e){disconnect();setStatus(audioError(e));}finally{operation.current=false;setBusy(false);}}
 async function route(id:string){try{const a=await ready() as AudioContext&{setSinkId?:(id:string)=>Promise<void>};if(!a.setSinkId)throw Error("Choisis la sortie USB dans les réglages Android.");await a.setSinkId(id);setSink(id);}catch(e){setStatus(String(e));}}
 function adjustMix(){const a=ctx.current;if(!a||!mix.current)return;const n=p.current?.layers.filter(x=>!x.muted).length||1;mix.current.gain.setTargetAtTime(.8/n,a.currentTime,.015);}
 function addVoice(id:string,at:number){const a=ctx.current,q=p.current,l=q?.layers.find(x=>x.id===id);if(!a||!q||!l||voices.current.has(id))return;const node=a.createBufferSource(),gain=a.createGain();node.buffer=audioBuffer(a,q,l);node.loop=true;gain.gain.value=l.muted?0:1;node.connect(gain).connect(mix.current!);node.start(at);voices.current.set(id,{node,gain});adjustMix();}
 function startPlayback(){const a=ctx.current,q=p.current;if(!a||!q)return;stopVoices();origin.current=a.currentTime+.06;for(const l of q.layers)addVoice(l.id,origin.current);change("play");}
 function begin(first:boolean,start:number,end:number){const a=ctx.current,w=worklet.current;if(!a||!w)return;const id=crypto.randomUUID();take.current={id,start,end,parts:[],first,play:true,armed:false,created:performance.now()};w.port.postMessage({type:"start",id,start,end});change(first?"first":"armed");}
 function abortTake(reason:string){const t=take.current;if(t)worklet.current?.port.postMessage({type:"cancel",id:t.id});take.current=null;change(voices.current.size?"play":"idle");setPosition(0);setStatus(reason);}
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
   setStatus("Couche audio enregistrée.");
  }catch(e){change(p.current&&voices.current.size?"play":"idle");setStatus(String(e));}
 }
 async function main(){if(operation.current||busy||!loaded)return;operation.current=true;try{
  const a=await ready(),q=p.current;
  if(m.current==="idle"&&q&&!worklet.current){startPlayback();return;}
  if(!worklet.current){setSettings(true);setStatus("Connecte l’entrée audio USB.");return;}
  if(!confirmed.current){setSettings(true);setStatus("Désactive Audio Loopback sur le Yamaha et coche la confirmation.");return;}
  if(m.current==="idle"&&q){startPlayback();return;}
  if(m.current==="idle"){const start=Math.ceil((a.currentTime+.16)*a.sampleRate);begin(true,start,start+MAX_SECONDS*a.sampleRate);setStatus("Joue, puis ferme la boucle.");}
  else if(m.current==="first"){const t=take.current;if(!t)return;const end=Math.min(t.end,Math.ceil((a.currentTime+.12)*a.sampleRate));if(end-t.start<a.sampleRate*.6){setStatus("Joue au moins une seconde avant de fermer la boucle.");return;}t.end=end;worklet.current.port.postMessage({type:"finish",id:t.id,end});change("closing");}
  else if(m.current==="play"&&q){if(q.layers.length>=MAX_LAYERS){setStatus("Six couches maximum.");return;}if(q.rate!==a.sampleRate){setStatus("Fréquence audio différente : exporte la boucle avant une nouvelle capture.");return;}const d=q.frames/q.rate,at=origin.current+Math.ceil((a.currentTime+.16-origin.current)/d)*d;const start=Math.round(at*a.sampleRate);begin(false,start,start+q.frames);}
  else if(m.current==="armed"){const t=take.current;if(t)worklet.current.port.postMessage({type:"cancel",id:t.id});take.current=null;change("play");}
 }catch(e){setStatus(String(e));}finally{operation.current=false;}}
 function stop(keepFirst=true){const t=take.current,a=ctx.current;stopVoices();setPosition(0);
  if(t&&t.first&&keepFirst&&a&&worklet.current){const end=Math.min(t.end,Math.ceil((a.currentTime+.12)*a.sampleRate));if(end-t.start>=a.sampleRate*.6){t.play=false;t.end=end;worklet.current.port.postMessage({type:"finish",id:t.id,end});change("closing");return;}}
  if(t)worklet.current?.port.postMessage({type:"cancel",id:t.id});take.current=null;change("idle");
 }
 useEffect(()=>{const timer=window.setInterval(()=>{const a=ctx.current;if(!a)return;const tr=stream.current?.getAudioTracks()[0];if(tr?.readyState==="ended"){disconnect();setStatus("Piano USB déconnecté. Reconnecte-le.");return;}if(a.state!=="running"){if(m.current!=="idle"){stop(false);setStatus("Audio suspendu : prise interrompue, couches conservées.");}return;}const pending=take.current;if(pending&&(!pending.armed&&performance.now()-pending.created>1200||a.currentTime>pending.end/a.sampleRate+1.5)){abortTake("Capture audio sans réponse. Réessaie ou reconnecte le piano.");return;}const meter=analyser.current;if(meter){meter.getFloatTimeDomainData(meterData.current);let peak=0;for(const sample of meterData.current)peak=Math.max(peak,Math.abs(sample));setLevel(peak);}const t=take.current,q=p.current,now=a.currentTime;if(m.current==="first"&&t)setPosition(Math.max(0,now-t.start/a.sampleRate));else if(q&&(m.current==="play"||m.current==="armed"||m.current==="overdub")){if(m.current==="armed"&&t&&now*a.sampleRate>=t.start)change("overdub");setPosition(Math.max(0,now-origin.current)%(q.frames/q.rate));}},40);
  const hidden=()=>{if(document.hidden){stop(false);if(monitorGain.current)monitorGain.current.gain.value=0;confirmed.current=false;setSafe(false);setStatus("Session interrompue. Couches terminées conservées.");}};
  const pagehide=()=>{stop(false);stream.current?.getTracks().forEach(t=>t.stop());release.current?.();release.current=null;};
  document.addEventListener("visibilitychange",hidden);window.addEventListener("pagehide",pagehide);
  return()=>{clearInterval(timer);document.removeEventListener("visibilitychange",hidden);window.removeEventListener("pagehide",pagehide);stopVoices();stream.current?.getTracks().forEach(t=>t.stop());release.current?.();void ctx.current?.close();};
 },[]);
 useEffect(()=>{if(!connected&&mode==="idle"||!navigator.wakeLock)return;let valid=true,lock:WakeLockSentinel|undefined;let acquiring=false;const acquire=async()=>{if(!valid||acquiring||document.hidden||lock&&!lock.released)return;acquiring=true;try{const next=await navigator.wakeLock.request("screen");if(valid)lock=next;else await next.release();}catch{}finally{acquiring=false;}};void acquire();document.addEventListener("visibilitychange",acquire);return()=>{valid=false;document.removeEventListener("visibilitychange",acquire);void lock?.release().catch(()=>{});};},[connected,mode==="idle"]);
 function confirmLoopback(v:boolean){confirmed.current=v;setSafe(v);const a=ctx.current;if(a&&monitorGain.current)monitorGain.current.gain.setTargetAtTime(v?.55:0,a.currentTime,.03);}
 function toggleFx(k:FX){
  const a=ctx.current,b=bus.current;if(!a||!b||!confirmed.current){setSettings(true);setStatus("Connecte le piano et confirme Audio Loopback OFF.");return;}
  const value=f.current[k]?0:FX_CONFIG[k].level,fade=FX_CONFIG[k][value>f.current[k]?"in":"out"];
  f.current={...f.current,[k]:value};setFx(f.current);b.fx(k,value,a.currentTime,fade);
 }
 function mute(id:string){const q=p.current;if(!q)return;const l=q.layers.find(x=>x.id===id);if(!l)return;const muted=!l.muted,v=voices.current.get(id);if(v&&ctx.current)v.gain.gain.setTargetAtTime(muted?0:1,ctx.current.currentTime,.02);save({...q,layers:q.layers.map(x=>x.id===id?{...x,muted}:x)});adjustMix();}
 function undo(){const q=p.current;if(!q||take.current)return;const l=q.layers.at(-1)!;const v=voices.current.get(l.id);if(v){try{v.node.stop();}catch{}v.node.disconnect();v.gain.disconnect();voices.current.delete(l.id);}if(q.layers.length===1){stop(false);save(null);}else{save({...q,layers:q.layers.slice(0,-1)});adjustMix();}}
 async function wav(){const q=p.current;if(!q||busy||m.current!=="idle")return;setBusy(true);try{const a=new OfflineAudioContext(2,q.frames,q.rate),layers=q.layers.filter(l=>!l.muted),g=a.createGain();g.gain.value=.8/Math.max(1,layers.length);g.connect(a.destination);for(const l of layers){const s=a.createBufferSource();s.buffer=audioBuffer(a,q,l);s.connect(g);s.start();}const b=await a.startRendering();download(await encodeWav({rate:b.sampleRate,channels:[b.getChannelData(0),b.getChannelData(1)]}),"Pianow-audio.wav");setStatus("WAV audio original exporté.");}catch(e){setStatus(String(e));}finally{setBusy(false);}}
 const duration=project?project.frames/project.rate:0,playing=mode!=="idle",progress=duration?position/duration:position/MAX_SECONDS;
 const readyToRecord=connected&&safe,needsSetup=mode==="idle"&&!project&&!readyToRecord||mode==="play"&&!readyToRecord;
 const label=needsSetup?"Connecter le piano":mode==="first"?"Fermer la boucle":mode==="closing"?"Sauvegarde…":mode==="play"?"Superposer":mode==="armed"?"Annuler":mode==="overdub"?"Enregistrement…":duration?"Lire la boucle":"Enregistrer";
 const hint=needsSetup?"Audio USB · son original":mode==="idle"?(duration?"Reprendre ta boucle":"Joue ta première phrase"):mode==="first"?"Ferme la boucle à la fin de ta phrase":mode==="play"?"Ajoute une couche au prochain tour":mode==="armed"?"Prépare-toi à jouer":mode==="overdub"?"Un tour complet, puis lecture":"Finalisation de la prise";
 function openSettings(){setSettings(true);if(!connected&&!busy)void scan();}
 return <main className="voice-studio simple-studio looper-studio mobile-looper">
 <header><div><h1>Pianow <i>•°</i></h1><p>{connected?(safe?"Piano connecté":"Connexion à confirmer"):"Looper piano · audio USB"}</p></div><button className="gear" aria-label="Configuration USB audio et MIDI" aria-expanded={settings} onClick={()=>settings?setSettings(false):openSettings()}>⚙</button></header>
 {settings?<section className="voice-settings mobile-config">
 <div className="section-head"><h2>Mon piano</h2><button onClick={()=>setSettings(false)}>Fermer</button></div>
 {playing&&<button onClick={()=>stop(false)}>Arrêter la boucle pour modifier la connexion</button>}
 <div className="connection-indicator"><span className={connected?"connection-dot on":"connection-dot"}/><strong>{connected?"Audio USB connecté":"Piano non connecté"}</strong></div>
 <button className="usb-connect" disabled={playing||busy} onClick={()=>void connect()}>{busy?"Connexion…":connected?"Reconnecter le piano":"Connecter audio USB"}</button>
 {devices.length>1&&<select aria-label="Entrée audio USB" disabled={playing||busy} value={device} onChange={e=>{setDevice(e.target.value);if(connected)disconnect();}}>{devices.map(d=><option key={d.deviceId} value={d.deviceId}>{d.label}</option>)}</select>}
 {needsPermission&&!connected&&<><button disabled={playing||busy} onClick={()=>void scan(true)}>Autoriser l’accès audio</button><p>Chrome demande l’autorisation Microphone pour identifier le piano. Aucun micro ambiant n’est enregistré.</p></>}
 {!connected&&<button disabled={playing||busy} onClick={()=>void scan()}>Détecter le piano USB</button>}
 {connected&&<><div className="usb-meter"><span>Joue une note · {level>.002?"Signal reçu":"En attente du signal"}</span><meter min="0" max="1" value={Math.min(1,Math.sqrt(level))}/></div>
 <label className="trigger-check"><input type="checkbox" checked={safe} disabled={playing} onChange={e=>confirmLoopback(e.target.checked)}/>Audio Loopback désactivé sur le Yamaha</label>
 <p>Garde Local Control ON. Les effets s’ajoutent au son naturel.</p></>}
 <p role="status" className="config-status">{status}</p>
 <details><summary>Sortie audio</summary><select aria-label="Sortie audio" disabled={playing||busy} value={sink} onChange={e=>void route(e.target.value)}><option value="">Sortie système (Android)</option>{outputs.filter(d=>d.deviceId&&d.deviceId!=="default").map(d=><option key={d.deviceId} value={d.deviceId}>{d.label||"Sortie audio"}</option>)}</select><p>Android peut gérer directement la sortie USB.</p></details>
 {inputNames.length>0&&!connected&&<details><summary>Diagnostic</summary><p>{inputNames.join(" · ")}</p></details>}
 <button className="config-done" disabled={!readyToRecord||busy} onClick={()=>setSettings(false)}>Prêt à jouer</button>
 </section>:<>
 <section className="loop-panel">
 <div className="loop-ring" aria-label="Position de boucle"><svg viewBox="0 0 160 160" aria-hidden="true"><circle cx="80" cy="80" r="70" fill="none" stroke="#30443a" strokeWidth="7"/><circle cx="80" cy="80" r="70" fill="none" stroke={mode==="first"||mode==="overdub"?"#df8178":"#a9d9b5"} strokeWidth="7" strokeLinecap="round" strokeDasharray={439.82} strokeDashoffset={439.82*(1-Math.max(0,Math.min(1,progress)))} transform="rotate(-90 80 80)"/></svg><div><strong>{(mode==="first"?position:duration).toFixed(1)}<small> s</small></strong><small>{mode==="armed"?"Prochain tour":mode==="first"||mode==="overdub"?"REC":mode==="play"?"En boucle":"Boucle"}</small></div></div>
 <button className={"loop-main "+(mode==="first"||mode==="overdub"?"record":"")} disabled={!loaded||busy||mode==="overdub"||mode==="closing"} onClick={()=>{if(needsSetup){if(mode==="play")stop(false);openSettings();}else void main();}}>{label}</button>
 <p className="loop-hint">{hint}</p>
 <div className="loop-controls"><button disabled={!playing} onClick={()=>stop()}>Stop</button><button disabled={!project||!!take.current||busy} onClick={undo}>Annuler couche</button><button disabled={playing||busy||!project} onClick={()=>void wav()}>WAV</button></div>
 </section>
 <section className="mobile-fx" aria-label="Effets"><h2>Effets</h2><div className="voice-effects">{keys.map(k=><button key={k} className={fx[k]?"active":""} aria-pressed={fx[k]>0} disabled={!readyToRecord} onClick={()=>toggleFx(k)}><strong>{k==="reverb"?"Reverb":k==="delay"?"Delay":"Glitch"}</strong><span>{fx[k]?"Actif":"Off"}</span></button>)}</div></section>
 {project&&<section className="voice-tracks"><div className="section-head"><h2>Couches</h2><span>{project.layers.length}/{MAX_LAYERS}</span></div>{project.layers.map((l,i)=><article key={l.id} className={l.muted?"muted-layer":""}><div className="track-top"><strong>Couche {i+1}</strong><button aria-pressed={l.muted} aria-label={(l.muted?"Réactiver":"Couper")+" couche "+(i+1)} onClick={()=>mute(l.id)}>{l.muted?"Muet":"Son"}</button></div><div className="lane"><div className="clip" style={{width:"100%"}}/></div></article>)}</section>}
 <p role="status" className="voice-status">{status}</p>
 </>}
 </main>;

}
