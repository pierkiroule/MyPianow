import {useEffect,useRef,useState} from "react";
import {LiveRack,cleanFx,neutral,limits} from "./liveRack";
import type {LiveFx} from "./liveRack";
import {listLoopDevices,revealLoopDevices,openLoopUsb,audioError} from "./looperUsb";
import {captureLock} from "../engine/audio/devices";
import {beginRecording,appendRecording,endRecording,recordings,recordingWav,deleteRecording} from "./recordingStore";
import type {Recording} from "./recordingStore";
import {download} from "../lib/wav";
import DrumPad from "./DrumPad";
import "./voice.css";
type Mode="idle"|"starting"|"recording"|"stopping";
type Session={meta:Recording;queue:Promise<void>;pending:number;started:boolean;finishing:boolean;fault:string;last:number;requested:number;frames:number};
const MAX_SECONDS=180;
function clock(seconds:number){const s=Math.max(0,Math.floor(seconds));return Math.floor(s/60).toString().padStart(2,"0")+":"+(s%60).toString().padStart(2,"0");}
function loadFx(){try{return cleanFx(JSON.parse(localStorage.getItem("pianow-recorder-fx-v1")||"{}"));}catch{return neutral();}}
function db(value:number){return value>.001?(20*Math.log10(value)).toFixed(1)+" dBFS":"−∞ dBFS";}
function title(t:Recording){return new Date(t.created).toLocaleString("fr-FR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});}
export default function RecorderApp(){
 const [fx,setFx]=useState(loadFx),[mode,setMode]=useState<Mode>("idle"),[connected,setConnected]=useState(false),[settings,setSettings]=useState(false),[busy,setBusy]=useState(false),[status,setStatus]=useState("Connecte ton piano en USB."),[seconds,setSeconds]=useState(0),[peak,setPeak]=useState(0),[rawPeak,setRawPeak]=useState(0),[reduction,setReduction]=useState(0),[sampleBusy,setSampleBusy]=useState(false);
 const [devices,setDevices]=useState<MediaDeviceInfo[]>([]),[device,setDevice]=useState(""),[outputs,setOutputs]=useState<MediaDeviceInfo[]>([]),[sink,setSink]=useState(""),[permission,setPermission]=useState(false),[monitor,setMonitor]=useState(false),[takes,setTakes]=useState<Recording[]>([]),[player,setPlayer]=useState<{id:string;url:string}|null>(null);
 const ctx=useRef<AudioContext|null>(null),rack=useRef<LiveRack|null>(null),input=useRef<MediaStreamAudioSourceNode|null>(null),stream=useRef<MediaStream|null>(null),release=useRef<(()=>void)|null>(null),session=useRef<Session|null>(null),values=useRef(fx),state=useRef<Mode>("idle"),alive=useRef(true),operation=useRef(false),playerRef=useRef<HTMLAudioElement|null>(null),urlRef=useRef(""),epoch=useRef(0),chosen=useRef(""),monitoring=useRef(false),takeStart=useRef(0),meter=useRef(new Float32Array(2048)),rawHold=useRef({peak:0,time:0}),dropAfter=useRef(false);
 function change(m:Mode){state.current=m;if(alive.current)setMode(m);}
 function notice(s:string){if(alive.current)setStatus(s);}
 async function refresh(){try{const list=await recordings();if(alive.current)setTakes(list);}catch(e){notice(audioError(e));}}
 function stopPlayer(){playerRef.current?.pause();if(urlRef.current)URL.revokeObjectURL(urlRef.current);urlRef.current="";if(alive.current)setPlayer(null);}
 function listen(on:boolean){monitoring.current=on;rack.current?.monitoring(on);if(alive.current)setMonitor(on);}
 function closeGraph(){
  listen(false);const st=stream.current;stream.current=null;st?.getTracks().forEach(t=>t.stop());input.current?.disconnect();input.current=null;rack.current?.dispose();rack.current=null;release.current?.();release.current=null;
  if(alive.current){setConnected(false);setPeak(0);setRawPeak(0);setReduction(0);rawHold.current={peak:0,time:0};}
 }
 async function ready(){if(!ctx.current||ctx.current.state==="closed")ctx.current=new AudioContext({latencyHint:"interactive"});const a=ctx.current;if(a.state!=="running")await a.resume();if(a.state!=="running")throw Error("Moteur audio suspendu.");return a;}
 function found(result:Awaited<ReturnType<typeof listLoopDevices>>){setDevices(result.usb);setOutputs(result.outputs);setPermission(!result.usb.length);const d=result.usb.find(x=>x.deviceId===chosen.current)||result.usb[0];chosen.current=d?.deviceId||"";setDevice(chosen.current);return d;}
 async function discover(authorize=false){
  if(operation.current||state.current!=="idle")return;operation.current=true;setBusy(true);try{
   const result=authorize?await revealLoopDevices():await listLoopDevices();const d=found(result);notice(d?"Piano USB détecté.":"Autorise l’accès audio pour identifier le piano.");
  }catch(e){notice(audioError(e));}finally{operation.current=false;if(alive.current)setBusy(false);}
 }
 function openSettings(){setSettings(true);if(!rack.current&&!operation.current)void discover();}
 async function connect(){
  if(operation.current||state.current!=="idle")return;operation.current=true;setBusy(true);const e=++epoch.current;
  try{
   stopPlayer();const a=await ready(),d=found(await listLoopDevices());if(!d){notice("Autorise l’accès audio, puis reconnecte le piano.");return;}
   closeGraph();release.current=await captureLock();const usb=await openLoopUsb(d);stream.current=usb.stream;
   if(e!==epoch.current||!alive.current)throw Error("Connexion annulée.");
   if(!a.audioWorklet)throw Error("AudioWorklet indisponible : utilise Chrome.");
   await a.audioWorklet.addModule(import.meta.env.BASE_URL+"piano-record-v2.worklet.js");
   if(e!==epoch.current||!alive.current)throw Error("Connexion annulée.");
   const r=new LiveRack(a,values.current);rack.current=r;const source=a.createMediaStreamSource(usb.stream);input.current=source;source.connect(r.input);
   r.output.port.onmessage=event=>{const d=event.data;if(rack.current!==r)return;if(d.meter){if(alive.current){setPeak(d.peak);setReduction(d.reduction);}return;}receive(r,d);};
   r.output.onprocessorerror=()=>{if(rack.current===r)interrupt("Moteur audio interrompu.");};
   usb.track.addEventListener("ended",()=>{if(stream.current===usb.stream)interrupt("Piano USB déconnecté.");});
   usb.track.addEventListener("mute",()=>{if(stream.current===usb.stream&&session.current)interrupt("Entrée USB interrompue.");});
   setConnected(true);setPermission(false);setOutputs((await navigator.mediaDevices.enumerateDevices()).filter(x=>x.kind==="audiooutput"));notice("Piano USB connecté. Son réel, sans synthèse.");
  }catch(e){closeGraph();notice(audioError(e));}finally{operation.current=false;if(alive.current)setBusy(false);}
 }
 async function route(id:string){if(operation.current||state.current!=="idle")return;operation.current=true;setBusy(true);listen(false);try{const a=await ready() as AudioContext&{setSinkId?:(s:string)=>Promise<void>};if(!a.setSinkId)throw Error("Android gère la sortie audio dans les réglages système.");await a.setSinkId(id);setSink(id);}catch(e){notice(audioError(e));}finally{operation.current=false;setBusy(false);}}
 function update(k:keyof LiveFx,v:number){const next=cleanFx({...values.current,[k]:v});values.current=next;setFx(next);rack.current?.update(next);try{localStorage.setItem("pianow-recorder-fx-v1",JSON.stringify(next));}catch{/* session only */}}
 function reset(){const next=neutral();values.current=next;setFx(next);rack.current?.update(next);try{localStorage.setItem("pianow-recorder-fx-v1",JSON.stringify(next));}catch{}}
 function receive(r:LiveRack,data:{id:string;started?:boolean;channels?:Float32Array[];done?:boolean;reason?:string;frames?:number}){
  const s=session.current;if(rack.current!==r||!s||s.meta.id!==data.id||s.finishing)return;s.last=performance.now();
  if(data.started){s.started=true;takeStart.current=ctx.current?.currentTime||0;if(state.current==="starting"){change("recording");notice("Enregistrement du son avec les FX.");}}
  if(data.channels){const block=data.channels;s.frames+=block[0]?.length||0;s.pending++;s.queue=s.queue.then(async()=>{if(!s.fault||s.fault!=="Stockage indisponible.")s.meta=await appendRecording(s.meta,block);}).catch(()=>{s.fault="Stockage indisponible.";requestStop(s.fault);}).finally(()=>s.pending--);if(s.pending>40&&!s.fault){s.fault="Stockage trop lent.";requestStop(s.fault);}}
  if(data.done)void finish(s,data.reason||"",data.frames);
 }
 async function finish(s:Session,reason="",expected?:number){
  if(s.finishing)return;s.finishing=true;change("stopping");await s.queue;
  const fault=s.fault||(expected!==undefined&&expected!==s.meta.frames?"Capture incomplète.":reason&&reason!=="Durée maximale atteinte"?reason:"");
  try{if(s.meta.frames)await endRecording(s.meta,!!fault);else await deleteRecording(s.meta.id);notice(s.meta.frames?(fault?fault+" Audio déjà sauvegardé conservé.":"Prise sauvegardée avec les FX."):"Aucun bloc audio enregistré.");}
  catch(e){notice("Sauvegarde finale impossible : blocs déjà écrits conservés. "+audioError(e));}
  if(session.current===s)session.current=null;
  if(dropAfter.current){dropAfter.current=false;closeGraph();}
  change("idle");if(alive.current)setSeconds(s.meta.frames/s.meta.rate);void refresh();
 }
 function requestStop(reason=""){
  const s=session.current;if(!s||s.finishing)return;if(reason&&!s.fault)s.fault=reason;
  if(state.current!=="stopping"){change("stopping");s.requested=performance.now();rack.current?.output.port.postMessage({type:"stop",id:s.meta.id,reason});}
 }
 function interrupt(reason:string){listen(false);if(session.current){dropAfter.current=true;requestStop(reason);}else{++epoch.current;closeGraph();notice(reason);}}
 async function start(){
  if(operation.current||sampleBusy||state.current!=="idle")return;if(!rack.current||!stream.current){openSettings();return;}
  operation.current=true;change("starting");setSeconds(0);const e=epoch.current;
  try{
   stopPlayer();const a=await ready(),r=rack.current;if(!r||!stream.current||e!==epoch.current)throw Error("Reconnecte le piano.");
   const meta=await beginRecording(a.sampleRate,stream.current.getAudioTracks()[0]?.label||"USB");
   if(!alive.current||e!==epoch.current||rack.current!==r||document.hidden){await deleteRecording(meta.id);throw Error("Enregistrement annulé.");}
   session.current={meta,queue:Promise.resolve(),pending:0,started:false,finishing:false,fault:"",last:performance.now(),requested:0,frames:0};r.output.port.postMessage({type:"start",id:meta.id});notice("Démarrage…");
  }catch(e){change("idle");notice(audioError(e));}finally{operation.current=false;}
 }
 async function file(t:Recording,play:boolean){
  if(operation.current||state.current!=="idle")return;operation.current=true;setBusy(true);try{listen(false);stopPlayer();const blob=await recordingWav(t);if(!alive.current)return;if(play){const url=URL.createObjectURL(blob);urlRef.current=url;setPlayer({id:t.id,url});notice("Écoute de la prise enregistrée.");}else download(blob,"Pianow-"+new Date(t.created).toISOString().replace(/[:.]/g,"-")+".wav");}catch(e){notice(audioError(e));}finally{operation.current=false;if(alive.current)setBusy(false);}
 }
 async function remove(t:Recording){if(operation.current||state.current!=="idle"||!confirm("Supprimer cette prise audio ?"))return;operation.current=true;setBusy(true);try{stopPlayer();await deleteRecording(t.id);await refresh();}catch(e){notice(audioError(e));}finally{operation.current=false;setBusy(false);}}
 useEffect(()=>{
  alive.current=true;void refresh();
  const id=window.setInterval(()=>{
   const a=ctx.current,r=rack.current,s=session.current,tr=stream.current?.getAudioTracks()[0];
   if(tr?.readyState==="ended"&&!dropAfter.current){interrupt("Piano déconnecté.");}
   if(r&&a?.state==="running"){let p=0;for(const n of r.inputMeters){n.getFloatTimeDomainData(meter.current);for(const x of meter.current)p=Math.max(p,Math.abs(x));}const now=performance.now();if(p>=rawHold.current.peak||now-rawHold.current.time>1500)rawHold.current={peak:p,time:now};setRawPeak(rawHold.current.peak);}
   if(!s||s.finishing)return;
   if(state.current==="recording"&&a){setSeconds(Math.min(MAX_SECONDS,Math.max(0,a.currentTime-takeStart.current)));if(a.state!=="running")interrupt("Audio suspendu.");}
   const now=performance.now();
   if(state.current==="stopping"&&now-s.requested>2000)void finish(s,s.fault||"Arrêt interrompu.");
   else if(state.current==="starting"&&!s.started&&now-s.last>2000){s.fault="Démarrage audio sans réponse.";dropAfter.current=true;requestStop(s.fault);}
   else if(state.current==="recording"&&now-s.last>2500){dropAfter.current=true;requestStop("Capture interrompue.");}
  },100);
  const hidden=()=>{if(document.hidden){listen(false);if(session.current)requestStop("Page masquée.");else if(state.current==="starting")++epoch.current;}};
  document.addEventListener("visibilitychange",hidden);
  const pagehide=()=>{if(session.current)requestStop("Page fermée.");else closeGraph();};window.addEventListener("pagehide",pagehide);
  return()=>{alive.current=false;++epoch.current;clearInterval(id);document.removeEventListener("visibilitychange",hidden);window.removeEventListener("pagehide",pagehide);const s=session.current;if(s&&!s.finishing)void finish(s,"Page fermée.");closeGraph();stopPlayer();void ctx.current?.close();};
 },[]);
 useEffect(()=>{if(mode==="idle"||!navigator.wakeLock)return;let valid=true,lock:WakeLockSentinel|undefined;void navigator.wakeLock.request("screen").then(l=>{if(valid)lock=l;else void l.release();}).catch(()=>{});return()=>{valid=false;void lock?.release().catch(()=>{});};},[mode==="idle"]);
 const recording=mode!=="idle",locked=recording||busy||sampleBusy;
 function slider(k:keyof LiveFx,label:string,suffix:string){return <label className="rec-slider" key={k}><span>{label}<strong>{fx[k]>0&&suffix===" dB"?"+":""}{fx[k]}{suffix}</strong></span><input aria-label={label} type="range" min={limits[k][0]} max={limits[k][1]} step={1} value={fx[k]} onChange={e=>update(k,+e.target.value)}/></label>;}
 return <main className="voice-studio simple-studio recorder-studio">
 <header><div><h1>Pianow <i>•°</i></h1><p>Enregistreur audio USB</p></div><button className="gear" aria-label="Configuration USB" aria-expanded={settings} disabled={locked} onClick={()=>settings?setSettings(false):openSettings()}>⚙</button></header>
 {settings?<section className="voice-settings mobile-config"><div className="section-head"><h2>Mon piano</h2><button onClick={()=>setSettings(false)}>Fermer</button></div>
 <button className="usb-connect" disabled={locked} onClick={()=>void connect()}>{busy?"Connexion…":connected?"Reconnecter le piano":"Connecter audio USB"}</button>
 {devices.length>1&&<select aria-label="Entrée audio USB" disabled={locked} value={device} onChange={e=>{closeGraph();chosen.current=e.target.value;setDevice(chosen.current);}}>{devices.map(d=><option key={d.deviceId} value={d.deviceId}>{d.label}</option>)}</select>}
 {permission&&<button disabled={locked} onClick={()=>void discover(true)}>Autoriser l’accès audio</button>}
 {!connected&&<button disabled={locked} onClick={()=>void discover()}>Détecter le piano USB</button>}
 <p role="status">{status}</p>
 <label>Sortie audio<select aria-label="Sortie audio" value={sink} disabled={locked} onChange={e=>void route(e.target.value)}><option value="">Sortie système</option>{outputs.filter(d=>d.deviceId&&d.deviceId!=="default").map(d=><option key={d.deviceId} value={d.deviceId}>{d.label||"Sortie audio"}</option>)}</select></label>
 <button className="config-done" disabled={!connected||busy} onClick={()=>setSettings(false)}>Prêt à jouer</button>
 </section>:<>
 <section className="record-panel"><div className="record-top"><span className={connected?"connection-dot on":"connection-dot"}/><span>{connected?"USB connecté":"Piano non connecté"}</span><span className="rec-spacer"/><span>{ctx.current?.sampleRate?Math.round(ctx.current.sampleRate/1000*10)/10+" kHz":""}</span></div>
 <div className={"record-clock "+(mode==="recording"?"live":"")}>{clock(seconds)}</div>
 <div className="rec-levels"><div><span>Entrée USB</span><strong>{connected?db(rawPeak):"—"}</strong></div><div className="rec-meter" role="meter" aria-label="Niveau USB brut" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100,Math.round(rawPeak*100))}><span style={{width:Math.min(100,Math.sqrt(rawPeak)*100)+"%",background:rawPeak>=.985?"#e58d83":undefined}}/></div><div><span>Sortie enregistrée</span><strong>{connected?db(peak):"—"}</strong></div><div className="rec-meter" role="meter" aria-label="Niveau audio traité" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100,Math.round(peak*100))}><span style={{width:Math.min(100,Math.sqrt(peak)*100)+"%"}}/></div>{slider("inputDb","Gain d’entrée"," dB")}{rawPeak>=.985&&<p className="rec-warning">Entrée USB proche de la saturation. Baisse le niveau envoyé par le piano : le gain de l’app ne peut pas réparer un signal déjà écrêté.</p>}{reduction>3&&<p className="rec-warning">Limiteur actif : −{reduction.toFixed(1)} dB. Baisse le gain d’entrée pour préserver la dynamique.</p>}</div>
 <button className={"rec-primary "+(recording?"recording":"")} disabled={busy||sampleBusy||mode==="starting"||mode==="stopping"} onClick={()=>recording?requestStop():void start()}>{mode==="recording"?"■ Arrêter":mode==="stopping"?"Sauvegarde…":mode==="starting"?"Démarrage…":connected?"● Enregistrer":"Connecter le piano"}</button>
 <label className="rec-monitor"><input type="checkbox" checked={monitor} disabled={!connected||busy||sampleBusy} onChange={e=>{if(e.target.checked){if(!confirm("Désactive Audio Loopback sur le Yamaha. Utilise de préférence un casque sur la sortie audio pour éviter le double son. Activer le retour traité ?"))return;stopPlayer();}listen(e.target.checked);}}/>Écouter le son traité</label>
 <p className="rec-caption">Piano + FX + rythme enregistrés ensemble. Durée max. 3 min.</p></section>
 <section className="rec-fx"><div className="section-head"><h2>Effets en direct</h2><button onClick={reset}>Naturel</button></div>
 <div className="rec-eq"><h3>Égaliseur</h3>{slider("bass","Graves"," dB")}{slider("mid","Médiums"," dB")}{slider("treble","Aigus"," dB")}</div>
 <div className="rec-fx-grid">{slider("felt","Feutré"," %")}{slider("reverb","Reverb"," %")}{slider("delay","Delay"," %")}{slider("width","Stéréo"," %")}{slider("ceiling","Limiteur"," dB")}</div></section>
 <DrumPad rack={connected?rack.current:null} context={connected?ctx.current:null} recording={recording} locked={busy||mode==="starting"||mode==="stopping"} onNotice={notice} onSampleBusy={setSampleBusy} onSilence={()=>{listen(false);stopPlayer();}}/>
 <p role="status" className="voice-status">{status}</p>
 {takes.length>0&&<section className="rec-takes"><h2>Mes prises</h2>{takes.map(t=><article key={t.id}><div><strong>{title(t)}</strong><small>{clock(t.frames/t.rate)} · WAV 24 bits{t.status!=="ready"?" · partielle":""}</small></div><button disabled={locked} aria-label={"Écouter "+title(t)} onClick={()=>void file(t,true)}>▶</button><button disabled={locked} aria-label={"Exporter "+title(t)} onClick={()=>void file(t,false)}>WAV</button><button disabled={locked} aria-label={"Supprimer "+title(t)} onClick={()=>void remove(t)}>×</button></article>)}{player&&<audio key={player.id} ref={playerRef} controls autoPlay src={player.url}/>}</section>}
 </>}
 </main>;
}
