import {useEffect,useRef,useState} from "react";
import {LiveRack,cleanFx,neutral,limits} from "./liveRack";
import type {LiveFx} from "./liveRack";
import {listLoopDevices,revealLoopDevices,audioError} from "./looperUsb";
import {instrumentInputs,chooseInstrumentInput,openInstrumentInput,isInstrumentInput,readPedal,storePedal} from "./instrumentProfile";
import {captureLock} from "../engine/audio/devices";
import {beginRecording,appendRecording,endRecording,recordings,recordingWav,deleteRecording,renameRecording,recoverRecordings,checkStorage,MAX_TAKE_SECONDS} from "./recordingStore";
import type {Recording} from "./recordingStore";
import {download} from "../lib/wav";
import DrumPad from "./DrumPad";
import TakeEditor from "./TakeEditor";
import PwaInstall from "./PwaInstall";
import {createScore,saveScore,deleteScore,checkpointScore,scoreSnapshot,FX_KEYS,pianoPanic} from "./performance";
import type {Score,MidiEvent} from "./performance";
import {restoreDrums} from "./drumEngine";
import {renderPerformance,selectPianoVoice} from "./performanceRender";
import type {VoiceChoice} from "./performanceRender";
import {makeArchive,importArchive,recoverProject} from "./projectArchive";
import {exportRecordingMp3} from "./recordingMp3";
import {MorphoPedal} from "./morphoPedal";
import {loadMorphos,saveMorphos,morphoMatches,targetFor} from "./morpho";
import type {Morpho,RhythmAction} from "./morpho";
import {MorphoCarousel,MorphoLab} from "./MorphoUI";
import "./voice.css";
type Mode="idle"|"starting"|"recording"|"stopping";
type Session={meta:Recording;queue:Promise<void>;pending:number;started:boolean;finishing:boolean;fault:string;last:number;requested:number;frames:number;score:Score;events:MidiEvent[];render?:Score;origin:number;checkpointAt:number;checkpointPending:boolean;scoreFault:boolean;limit:number};
const MAX_SECONDS=MAX_TAKE_SECONDS;
function loadDuration(){try{return localStorage.getItem("pianow-duration-v1")==="600"?600:180;}catch{return 180;}}
type View="play"|"lab"|"rhythm"|"edit"|"library";
function loadSpeed(){try{const n=Number(localStorage.getItem("pianow-morpho-speed-v1")||"700");return Number.isFinite(n)?Math.max(350,Math.min(1500,n)):700;}catch{return 700;}}
type Ramp={from:LiveFx;to:LiveFx;at:number;duration:number};
function clock(seconds:number){const s=Math.max(0,Math.floor(seconds));return Math.floor(s/60).toString().padStart(2,"0")+":"+(s%60).toString().padStart(2,"0");}
function loadLatency(){try{const n=Number(localStorage.getItem("pianow-latency-v1")||"0");return Number.isFinite(n)?Math.min(250,Math.max(0,n)):0;}catch{return 0;}}
function loadFx(){try{return cleanFx(JSON.parse(localStorage.getItem("pianow-recorder-fx-v1")||"{}"));}catch{return neutral();}}
function db(value:number){return value>.001?(20*Math.log10(value)).toFixed(1)+" dBFS":"−∞ dBFS";}
function title(t:Recording){return t.name||new Date(t.created).toLocaleString("fr-FR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});}
export default function RecorderApp(){
 const [fx,setFx]=useState(loadFx),[mode,setMode]=useState<Mode>("idle"),[connected,setConnected]=useState(false),[settings,setSettings]=useState(false),[busy,setBusy]=useState(false),[status,setStatus]=useState("Connecte ton piano en USB."),[seconds,setSeconds]=useState(0),[peak,setPeak]=useState(0),[rawPeak,setRawPeak]=useState(0),[reduction,setReduction]=useState(0),[sampleBusy,setSampleBusy]=useState(false),[storageInfo,setStorageInfo]=useState(""),[archiveBusy,setArchiveBusy]=useState(false),[latency,setLatency]=useState(loadLatency),[durationLimit,setDurationLimit]=useState(loadDuration);
 const [view,setView]=useState<View>("play"),[editId,setEditId]=useState(""),[drumPlaying,setDrumPlaying]=useState(false),[midiInputs,setMidiInputs]=useState<MIDIInput[]>([]),[midiOutputs,setMidiOutputs]=useState<MIDIOutput[]>([]),[midiIn,setMidiIn]=useState(""),[midiOut,setMidiOut]=useState(""),[thru,setThru]=useState(false),[voice,setVoice]=useState<VoiceChoice>("native"),[pedalCC,setPedalCC]=useState(66),[learning,setLearning]=useState(false),[rendering,setRendering]=useState(false),[trace,setTrace]=useState<{at:number;pitch:number;velocity:number}[]>([]);
 const [morphos,setMorphos]=useState(loadMorphos),[selectedMorpho,setSelectedMorpho]=useState(()=>morphos.find(m=>morphoMatches(m,fx))?.id||morphos[0].id),[activeMorpho,setActiveMorpho]=useState(()=>morphos.find(m=>morphoMatches(m,fx))?.id||""),[armed,setArmed]=useState(false),[scanning,setScanning]=useState(false),[scanSpeed,setScanSpeed]=useState(loadSpeed),[transition,setTransition]=useState(0),[rhythmRequest,setRhythmRequest]=useState<{seq:number;action:RhythmAction}|null>(null);
 const [devices,setDevices]=useState<MediaDeviceInfo[]>([]),[device,setDevice]=useState(""),[outputs,setOutputs]=useState<MediaDeviceInfo[]>([]),[sink,setSink]=useState(""),[permission,setPermission]=useState(false),[monitor,setMonitor]=useState(false),[takes,setTakes]=useState<Recording[]>([]),[player,setPlayer]=useState<{id:string;url:string}|null>(null);
 const ctx=useRef<AudioContext|null>(null),rack=useRef<LiveRack|null>(null),input=useRef<MediaStreamAudioSourceNode|null>(null),stream=useRef<MediaStream|null>(null),release=useRef<(()=>void)|null>(null),session=useRef<Session|null>(null),values=useRef(fx),state=useRef<Mode>("idle"),alive=useRef(true),operation=useRef(false),playerRef=useRef<HTMLAudioElement|null>(null),urlRef=useRef(""),epoch=useRef(0),chosen=useRef(""),monitoring=useRef(false),takeStart=useRef(0),meter=useRef(new Float32Array(2048)),rawHold=useRef({peak:0,time:0}),dropAfter=useRef(false);
 const midiAccess=useRef<MIDIAccess|null>(null),midiInput=useRef<MIDIInput|null>(null),midiOutput=useRef<MIDIOutput|null>(null),thruRef=useRef(false),voiceRef=useRef<VoiceChoice>("native"),pedalCCRef=useRef(66),learnPedal=useRef(false),pedal=useRef<MorphoPedal|null>(null),renderStop=useRef<(()=>void)|null>(null),renderActive=useRef(false),resumeThru=useRef(false),traceRef=useRef<{at:number;pitch:number;velocity:number}[]>([]),heldNotes=useRef(new Set<string>()),heldControls=useRef(new Map<string,number[]>()),lastClip=useRef(0),latencyRef=useRef(latency);
 const morphosRef=useRef(morphos),selectedRef=useRef(selectedMorpho),speedRef=useRef(scanSpeed),allowed=useRef(false),ramp=useRef<Ramp|null>(null),rhythmSequence=useRef(0);
 allowed.current=view==="play"&&!settings&&!rendering&&!busy&&!sampleBusy&&mode!=="starting"&&mode!=="stopping";
 function selectMorpho(id:string){selectedRef.current=id;setSelectedMorpho(id);}
 function advanceMorpho(){const items=morphosRef.current,i=items.findIndex(m=>m.id===selectedRef.current);selectMorpho(items[(i+1)%items.length].id);}
 function currentFx(now=ctx.current?.currentTime||0){const r=ramp.current;if(!r)return values.current;const p=Math.max(0,Math.min(1,(now-r.at)/r.duration));if(p>=1){ramp.current=null;return r.to;}return Object.fromEntries(FX_KEYS.map(k=>[k,r.from[k]+(r.to[k]-r.from[k])*p])) as LiveFx;}
 function triggerMorpho(m:Morpho,preview=false){if(renderActive.current||state.current==="starting"||state.current==="stopping"||document.hidden)return;applyFx(targetFor(m,values.current),m.fade);if(!preview){selectMorpho(m.id);setActiveMorpho(m.id);if(m.rhythm!=="keep")setRhythmRequest({seq:++rhythmSequence.current,action:m.rhythm});notice(m.name+" · métamorphose "+m.fade+" s");}else{setActiveMorpho("");notice("Aperçu : "+m.name+(monitoring.current?" · joue quelques notes.":" · active l’écoute du son traité dans Jouer pour l’entendre."));}}
 function validateMorpho(){const m=morphosRef.current.find(x=>x.id===selectedRef.current);if(m)triggerMorpho(m);}
 function updateMorphos(next:Morpho[]){try{saveMorphos(next);morphosRef.current=next;setMorphos(next);if(!next.some(m=>m.id===selectedRef.current))selectMorpho(next[0].id);setActiveMorpho(next.find(m=>morphoMatches(m,values.current))?.id||"");return true;}catch{notice("Impossible de sauvegarder les bulles. Vérifie le stockage.");return false;}}
 if(!pedal.current)pedal.current=new MorphoPedal({onMode:setArmed,onScan:setScanning,onAdvance:advanceMorpho,onValidate:validateMorpho,canUnlock:()=>heldNotes.current.size===0,canUse:()=>thruRef.current&&allowed.current&&!renderActive.current, speed:()=>speedRef.current});
 function midiMessage(e:MIDIMessageEvent){const data=Array.from(e.data||[]),[s,p,v]=data,kind=s&240;if(data.length<2||s<128||s>=240||![128,144,176,192,224].includes(kind))return;if(renderActive.current)return;
  if(learnPedal.current&&kind===176&&p<120&&p!==64&&p!==67&&v>=64){learnPedal.current=false;setLearning(false);pedalCCRef.current=p;setPedalCC(p);pedal.current?.reset();if(midiInput.current)storePedal(midiInput.current.id,p);notice("Pédale détectée : CC"+p+". Relâche-la avant d’activer le retour MIDI.");return;}
  if(kind===144&&v>0)pedal.current?.noteOn();
  if(kind===176&&p===pedalCCRef.current&&thruRef.current&&pedal.current?.handle(v,s&15))return;
  if(kind===176&&p>=120)return;
  if(kind===144&&v>0)heldNotes.current.add((s&15)+":"+p);else if(kind===128||kind===144)heldNotes.current.delete((s&15)+":"+p);else if(kind===176||kind===192||kind===224)heldControls.current.set((s&255)+":"+(kind===176?p:0),data);
  if(thruRef.current){try{midiOutput.current?.send(data);}catch{disableThru();notice("Retour MIDI interrompu. Rétablis Local Control ON.");}}
  const take=session.current,a=ctx.current,at=Math.max(0,(a?.currentTime||0)-Math.max(0,Math.min(.1,(performance.now()-e.timeStamp)/1000||0)));
  if(take&&take.started&&!take.finishing&&!take.render){take.events.push({at:Math.max(0,at-take.origin),data});}
  if(kind===144&&v>0){traceRef.current=[...traceRef.current.filter(n=>at-n.at<12).slice(-80),{at,pitch:p,velocity:v}];setTrace(traceRef.current);}
 }
 function disableThru(){learnPedal.current=false;setLearning(false);pedal.current?.reset();if(thruRef.current)pianoPanic(midiOutput.current);thruRef.current=false;setThru(false);}
 async function midiConnect(){
  try{if(!navigator.requestMIDIAccess)throw Error("Web MIDI indisponible dans ce navigateur.");const access=await navigator.requestMIDIAccess({sysex:false});if(!alive.current)return;if(midiAccess.current)midiAccess.current.onstatechange=null;midiAccess.current=access;
   const refreshPorts=()=>{const ins=Array.from(access.inputs.values()).filter(p=>p.state==="connected"),outs=Array.from(access.outputs.values()).filter(p=>p.state==="connected");setMidiInputs(ins);setMidiOutputs(outs);
    if(midiInput.current&&!ins.some(p=>p.id===midiInput.current?.id)){midiInput.current.onmidimessage=null;midiInput.current=null;setMidiIn("");if(session.current)session.current.score.midiComplete=false;disableThru();notice("Entrée MIDI déconnectée.");}
    if(midiOutput.current&&!outs.some(p=>p.id===midiOutput.current?.id)){disableThru();midiOutput.current=null;setMidiOut("");if(renderActive.current)requestStop("Sortie MIDI déconnectée.");}
   };access.onstatechange=refreshPorts;refreshPorts();
   const ins=Array.from(access.inputs.values()).filter(p=>p.state==="connected"),outs=Array.from(access.outputs.values()).filter(p=>p.state==="connected");
   if(ins.length===1)await chooseMidiInput(ins[0].id);if(outs.length===1)await chooseMidiOutput(outs[0].id);notice(ins.length?"MIDI détecté. Sélectionne les ports si nécessaire.":"Aucun piano MIDI détecté.");
  }catch(e){notice(audioError(e));}
 }
 async function chooseMidiInput(id:string){disableThru();heldNotes.current.clear();heldControls.current.clear();const old=midiInput.current;if(old)old.onmidimessage=null;midiInput.current=null;setMidiIn("");try{const p=midiAccess.current?.inputs.get(id);if(!p)return;await p.open();midiInput.current=p;const stored=readPedal(id);pedalCCRef.current=stored===64||stored===67?66:stored;setPedalCC(pedalCCRef.current);p.onmidimessage=midiMessage;setMidiIn(id);}catch(e){notice(audioError(e));}}
 async function chooseMidiOutput(id:string){disableThru();midiOutput.current=null;setMidiOut("");try{const p=midiAccess.current?.outputs.get(id);if(!p)return;await p.open();midiOutput.current=p;setMidiOut(id);}catch(e){notice(audioError(e));}}
 function enableThru(on:boolean){if(!on){disableThru();notice("Retour MIDI arrêté. Rétablis Local Control ON sur le piano.");return;}const out=midiOutput.current;if(!midiInput.current||!out){notice("Connecte les deux ports MIDI.");return;}if(!confirm("Vérifie sur ton instrument : Local Control OFF et retour audio vers USB désactivé (Audio Loopback OFF, si disponible). La pédale CC"+pedalCCRef.current+" reste musicale sauf après un double appui volontaire, sans note tenue. Les autres pédales ne sont jamais détournées. Continuer ?"))return;try{selectPianoVoice(out,voiceRef.current,[0]);thruRef.current=true;setThru(true);notice("Pédale Morpho prête. Double appui central sans note tenue pour déverrouiller.");}catch(e){notice(audioError(e));}}
 function drumHit(slot:number,at:number,volume:number){const s=session.current;if(s?.started&&!s.finishing&&!s.render)s.score.drums.push({id:crypto.randomUUID(),at:Math.max(0,at-s.origin),slot,volume});}
 function change(m:Mode){state.current=m;if(alive.current)setMode(m);}
 function notice(s:string){if(alive.current)setStatus(s);}
 async function refresh(){try{const list=await recordings();if(alive.current)setTakes(list);}catch(e){notice(audioError(e));}}
 function stopPlayer(){playerRef.current?.pause();if(urlRef.current)URL.revokeObjectURL(urlRef.current);urlRef.current="";if(alive.current)setPlayer(null);}
 function listen(on:boolean){monitoring.current=on;rack.current?.monitoring(on);if(alive.current)setMonitor(on);}
 function closeGraph(){
  renderStop.current?.();renderStop.current=null;resumeThru.current=false;disableThru();ramp.current=null;setTransition(0);listen(false);const st=stream.current;stream.current=null;st?.getTracks().forEach(t=>t.stop());input.current?.disconnect();input.current=null;rack.current?.dispose();rack.current=null;release.current?.();release.current=null;
  if(alive.current){setConnected(false);setPeak(0);setRawPeak(0);setReduction(0);rawHold.current={peak:0,time:0};}
 }
 async function ready(){if(!ctx.current||ctx.current.state==="closed")ctx.current=new AudioContext({latencyHint:"interactive"});const a=ctx.current;if(a.state!=="running")await a.resume();if(a.state!=="running")throw Error("Moteur audio suspendu.");return a;}
 function found(result:Awaited<ReturnType<typeof listLoopDevices>>){const inputs=instrumentInputs(result);setDevices(inputs);setOutputs(result.outputs);setPermission(!inputs.length);const d=chooseInstrumentInput(result,chosen.current);chosen.current=d?.deviceId||"";setDevice(chosen.current);return d;}
 async function discover(authorize=false){
  if(operation.current||state.current!=="idle")return;operation.current=true;setBusy(true);try{
   const result=authorize?await revealLoopDevices():await listLoopDevices();const d=found(result);notice(d?"Entrée audio détectée.":result.inputs.some(x=>x.label)?"Sélectionne manuellement l’entrée audio de ton instrument.":"Autorise l’accès audio pour identifier les entrées.");
  }catch(e){notice(audioError(e));}finally{operation.current=false;if(alive.current)setBusy(false);}
 }
 function openSettings(){pedal.current?.cancel();setSettings(true);if(!rack.current&&!operation.current)void discover();}
 async function connect(){
  if(operation.current||state.current!=="idle")return;operation.current=true;setBusy(true);const e=++epoch.current;
  try{
   stopPlayer();const a=await ready(),d=found(await listLoopDevices());if(!d){notice("Choisis une entrée audio identifiée ou autorise l’accès audio.");return;}if(!isInstrumentInput(d)&&!["default","communications"].includes(d.deviceId)&&!confirm("Entrée sélectionnée : "+d.label+". Vérifie qu’elle reçoit le signal de ton piano. Aucun autre micro ne sera utilisé. Continuer ?"))return;
   closeGraph();release.current=await captureLock();const usb=await openInstrumentInput(d);stream.current=usb.stream;
   if(e!==epoch.current||!alive.current)throw Error("Connexion annulée.");
   if(!a.audioWorklet)throw Error("AudioWorklet indisponible : utilise Chrome.");
   await a.audioWorklet.addModule(import.meta.env.BASE_URL+"piano-record-v2.worklet.js");
   if(e!==epoch.current||!alive.current)throw Error("Connexion annulée.");
   const r=new LiveRack(a,values.current);rack.current=r;const source=a.createMediaStreamSource(usb.stream);input.current=source;source.connect(r.input);
   r.output.port.onmessage=event=>{const d=event.data;if(rack.current!==r)return;if(d.meter){if(alive.current){setPeak(d.peak);setReduction(d.reduction);}return;}receive(r,d);};
   r.output.onprocessorerror=()=>{if(rack.current===r)interrupt("Moteur audio interrompu.");};
   usb.track.addEventListener("ended",()=>{if(stream.current===usb.stream)interrupt("Piano USB déconnecté.");});
   usb.track.addEventListener("mute",()=>{if(stream.current===usb.stream&&session.current)interrupt("Entrée USB interrompue.");});
   setConnected(true);setPermission(false);setOutputs((await navigator.mediaDevices.enumerateDevices()).filter(x=>x.kind==="audiooutput"));notice("Entrée audio connectée : "+usb.track.label+". Son réel, sans synthèse.");
  }catch(e){closeGraph();notice(audioError(e));}finally{operation.current=false;if(alive.current)setBusy(false);}
 }
 async function route(id:string){if(operation.current||state.current!=="idle")return;operation.current=true;setBusy(true);listen(false);try{const a=await ready() as AudioContext&{setSinkId?:(s:string)=>Promise<void>};if(!a.setSinkId)throw Error("Android gère la sortie audio dans les réglages système.");await a.setSinkId(id);setSink(id);}catch(e){notice(audioError(e));}finally{operation.current=false;setBusy(false);}}
 function applyFx(next:LiveFx,fade?:number){
  if(renderActive.current)return;const now=ctx.current?.currentTime||0,previous=currentFx(now),oldTarget=values.current;next=cleanFx(next);
  // Only automate changed targets, or replace a still-running transition explicitly.
  const changed=FX_KEYS.filter(k=>Math.abs(previous[k]-next[k])>.0001||oldTarget[k]!==next[k]);
  if(!changed.length)return;
  values.current=next;setFx(next);if(fade&&rack.current){ramp.current={from:previous,to:next,at:now,duration:fade};setTransition(.001);}else{ramp.current=null;setTransition(0);}
  rack.current?.update(next,false,fade,true);
  const s=session.current;if(s?.started&&!s.finishing&&!s.render){const at=Math.max(0,now-s.origin);for(const k of changed){const points=s.score.fx[k];while(points.length>1&&points.at(-1)!.at>=at)points.pop();const last=points.at(-1)!;if(at<last.at)continue;points.push({at,value:previous[k]},{at:at+(fade||.045),value:next[k]});}}
  try{localStorage.setItem("pianow-recorder-fx-v1",JSON.stringify(next));}catch{/* session only */}
 }
 function update(k:keyof LiveFx,v:number){setActiveMorpho("");applyFx({...values.current,[k]:v});}
 function reset(){const m=morphosRef.current.find(x=>x.id==="natural");if(m)triggerMorpho(m);else{setActiveMorpho("");applyFx(neutral(),1.5);}}
 function receive(r:LiveRack,data:{id:string;started?:boolean;at?:number;channels?:Float32Array[];done?:boolean;reason?:string;frames?:number}){
  const s=session.current;if(rack.current!==r||!s||s.meta.id!==data.id||s.finishing)return;s.last=performance.now();
  if(data.started){s.started=true;if(!s.render){if(heldNotes.current.size)s.score.midiComplete=false;s.events.push(...Array.from(heldControls.current.values()).map(data=>({at:0,data})));}s.origin=Number.isFinite(data.at)?data.at!:ctx.current?.currentTime||0;takeStart.current=s.origin;if(state.current==="starting"){change("recording");notice(s.render?"Rendu du piano en cours…":"Enregistrement du son avec les FX.");if(s.render){try{const a=ctx.current,out=midiOutput.current;if(!a||!out)throw Error("Sortie MIDI indisponible.");renderStop.current=renderPerformance(a,r,out,s.render,s.render.voice||voiceRef.current,()=>requestStop(),err=>requestStop(err),latencyRef.current);}catch(e){requestStop(audioError(e));}}else {const initial=currentFx(s.origin),rampNow=ramp.current;for(const k of FX_KEYS){s.score.fx[k]=[{at:0,value:initial[k]}];if(rampNow&&initial[k]!==rampNow.to[k])s.score.fx[k].push({at:Math.max(0,rampNow.at+rampNow.duration-s.origin),value:rampNow.to[k]});}}}}
  if(data.channels){const block=data.channels;s.frames+=block[0]?.length||0;s.pending++;s.queue=s.queue.then(async()=>{if(!s.fault||s.fault!=="Stockage indisponible.")s.meta=await appendRecording(s.meta,block);}).catch(()=>{s.fault="Stockage indisponible.";requestStop(s.fault);}).finally(()=>s.pending--);if(s.pending>40&&!s.fault){s.fault="Stockage trop lent.";requestStop(s.fault);}
   if(!s.render&&!s.scoreFault&&!s.checkpointPending&&performance.now()-s.checkpointAt>2000){s.checkpointPending=true;s.checkpointAt=performance.now();const duration=s.frames/s.meta.rate;s.queue=s.queue.then(()=>checkpointScore(s.meta.id,s.score,s.events.slice(),duration)).catch(()=>{s.scoreFault=true;notice("Journal MIDI indisponible : la capture audio continue.");}).finally(()=>{s.checkpointPending=false;});}}
  if(data.done)void finish(s,data.reason||"",data.frames);
 }
 async function finish(s:Session,reason="",expected?:number){
  if(s.finishing)return;s.finishing=true;renderStop.current?.();renderStop.current=null;change("stopping");await s.queue;
  const fault=s.fault||(expected!==undefined&&expected!==s.meta.frames?"Capture incomplète.":reason&&reason!=="Durée maximale atteinte"?reason:"");
  try{if(s.meta.frames){await endRecording(s.meta,!!fault);const duration=s.meta.frames/s.meta.rate;if(s.render&&!fault){await saveScore(s.meta.id,{...s.render,duration:s.render.duration,latencyMs:latencyRef.current});}else if(!s.render){await saveScore(s.meta.id,scoreSnapshot(s.score,s.events,duration,s.score.midiComplete&&!fault));}}else {await deleteRecording(s.meta.id);await deleteScore(s.meta.id);}notice(s.meta.frames?(fault?fault+" Audio déjà sauvegardé conservé.":"Prise sauvegardée avec les FX."):"Aucun bloc audio enregistré.");}
  catch(e){notice("Sauvegarde finale impossible : blocs déjà écrits conservés. "+audioError(e));}
  if(session.current===s)session.current=null;if(s.render){renderActive.current=false;setRendering(false);rack.current?.update(values.current,true);if(resumeThru.current&&!fault&&midiInput.current&&midiOutput.current&&rack.current){thruRef.current=true;setThru(true);}resumeThru.current=false;if(alive.current)setView("library");}
  if(dropAfter.current){dropAfter.current=false;closeGraph();}
  change("idle");if(alive.current)setSeconds(s.meta.frames/s.meta.rate);void refresh();
 }
 function requestStop(reason=""){
  const s=session.current;if(!s||s.finishing)return;if(reason&&!s.fault)s.fault=reason;
  if(state.current!=="stopping"){if(s.render){renderStop.current?.();renderStop.current=null;}change("stopping");s.requested=performance.now();rack.current?.output.port.postMessage({type:"stop",id:s.meta.id,reason});}
 }
 function interrupt(reason:string){listen(false);if(session.current){dropAfter.current=true;requestStop(reason);}else{++epoch.current;closeGraph();notice(reason);}}
 async function start(render?:Score){
  if(operation.current||sampleBusy||state.current!=="idle")return;if(!rack.current||!stream.current){openSettings();return;}
  operation.current=true;change("starting");setSeconds(0);const e=epoch.current;if(render){resumeThru.current=thruRef.current;renderActive.current=true;setRendering(true);setView("play");listen(false);disableThru();}
  try{
   stopPlayer();const a=await ready(),r=rack.current;if(!r||!stream.current||e!==epoch.current)throw Error("Reconnecte le piano.");
   const limit=render?Math.min(MAX_SECONDS,render.duration+2.5):durationLimit;await checkStorage(a.sampleRate,limit);const kit=render?{samples:render.samples}:await restoreDrums();const parent=render?takes.find(t=>t.id===editId):undefined;const meta=await beginRecording(a.sampleRate,stream.current.getAudioTracks()[0]?.label||"USB",parent?{name:title(parent)+" · retouche",parentId:parent.id}:{});
   const score=createScore(values.current,kit.samples,!!midiInput.current);score.voice=voiceRef.current;score.latencyMs=latencyRef.current;score.inputLabel=midiInput.current?.name||undefined;
   try{await saveScore(meta.id,render?{...render,midiComplete:false}:score);}catch(e){await deleteRecording(meta.id);throw e;}
   if(!alive.current||e!==epoch.current||rack.current!==r||document.hidden){await deleteRecording(meta.id);await deleteScore(meta.id);throw Error("Enregistrement annulé.");}
   session.current={meta,queue:Promise.resolve(),pending:0,started:false,finishing:false,fault:"",last:performance.now(),requested:0,frames:0,score,events:[],render,origin:0,checkpointAt:performance.now(),checkpointPending:false,scoreFault:false,limit};r.output.port.postMessage({type:"start",id:meta.id,seconds:limit});notice("Démarrage…");
  }catch(e){renderActive.current=false;resumeThru.current=false;setRendering(false);change("idle");notice(audioError(e));}finally{operation.current=false;}
 }
 function renderEdited(score:Score){if(!midiOutput.current||!rack.current||!score.midiComplete||score.duration>MAX_SECONDS-2.5){notice("Rendu : connexion audio et MIDI requise, durée maximale 9 min 57 s pour le rendu.");return;}if(!confirm("Ton piano va rejouer la version retouchée en temps réel. Retour audio vers USB désactivé, Local Control OFF et timbre choisi dans Configuration. Ne joue pas pendant le rendu. L’original restera intact."))return;void start(structuredClone(score));}
 async function file(t:Recording,play:boolean,format:"wav"|"mp3"="wav"){
  if(operation.current||state.current!=="idle")return;operation.current=true;setBusy(true);try{listen(false);stopPlayer();const name="Pianow-"+new Date(t.created).toISOString().replace(/[:.]/g,"-");if(!play&&format==="mp3"){notice("Encodage MP3…");let last=-1;const mp3=await exportRecordingMp3(t,p=>{const n=Math.floor(p*10)*10;if(n!==last){last=n;notice("Encodage MP3 · "+n+" %");}});if(alive.current){download(mp3,name+".mp3");notice("MP3 exporté.");}}else{const blob=await recordingWav(t);if(!alive.current)return;if(play){const url=URL.createObjectURL(blob);urlRef.current=url;setPlayer({id:t.id,url});notice("Écoute de la prise enregistrée.");}else download(blob,name+".wav");}}catch(e){notice(audioError(e));}finally{operation.current=false;if(alive.current)setBusy(false);}
 }
 async function rename(t:Recording){if(operation.current||state.current!=="idle")return;const name=prompt("Nom de la création",title(t));if(name===null)return;try{await renameRecording(t.id,name);await refresh();}catch(e){notice(audioError(e));}}
 async function backup(t:Recording){if(operation.current||state.current!=="idle")return;operation.current=true;setArchiveBusy(true);setBusy(true);try{const blob=await makeArchive(t);download(blob,"Pianow-"+t.id+".pianow");notice("Projet exporté : audio, MIDI, FX et samples.");}catch(e){notice(audioError(e));}finally{operation.current=false;setBusy(false);setArchiveBusy(false);}}
 async function restore(file?:File){if(!file||operation.current||state.current!=="idle")return;operation.current=true;setBusy(true);setArchiveBusy(true);try{stopPlayer();const t=await importArchive(file);await refresh();notice("Création importée : "+title(t));}catch(e){notice(audioError(e));}finally{operation.current=false;setBusy(false);setArchiveBusy(false);}}
 async function storage(persist=false){try{if(!navigator.storage?.estimate){setStorageInfo("Estimation indisponible.");return;}if(persist)await navigator.storage.persist?.();const e=await navigator.storage.estimate(),p=await navigator.storage.persisted?.();setStorageInfo("Stockage : "+Math.round((e.usage||0)/1048576)+" Mo utilisés · "+(p?"protégé par le navigateur":"non garanti")+" · conserve des sauvegardes externes.");}catch(e){notice(audioError(e));}}
 async function remove(t:Recording){if(operation.current||state.current!=="idle"||!confirm("Supprimer cette prise audio ?"))return;operation.current=true;setBusy(true);try{stopPlayer();await deleteRecording(t.id);await deleteScore(t.id);if(editId===t.id)setEditId("");await refresh();}catch(e){notice(audioError(e));}finally{operation.current=false;setBusy(false);}}
 useEffect(()=>{
  alive.current=true;void recoverRecordings().then(refresh).catch(()=>void refresh());
  const id=window.setInterval(()=>{
   const a=ctx.current,r=rack.current,s=session.current,tr=stream.current?.getAudioTracks()[0];
   if(ramp.current&&a){const p=(a.currentTime-ramp.current.at)/ramp.current.duration;if(p>=1){ramp.current=null;setTransition(0);}else setTransition(Math.max(.001,p));}
   if(tr?.readyState==="ended"&&!dropAfter.current){interrupt("Piano déconnecté.");}
   if(r&&a?.state==="running"){let p=0;for(const n of r.inputMeters){n.getFloatTimeDomainData(meter.current);for(const x of meter.current)p=Math.max(p,Math.abs(x));}const now=performance.now();if(p>=.99&&monitoring.current){if(!lastClip.current)lastClip.current=now;if(now-lastClip.current>1000){listen(false);lastClip.current=0;notice("Retour audio coupé : niveau USB trop élevé. Vérifie le bouclage et le gain.");}}else lastClip.current=0;if(p>=rawHold.current.peak||now-rawHold.current.time>1500)rawHold.current={peak:p,time:now};setRawPeak(rawHold.current.peak);}
   if(!s||s.finishing)return;
   if(state.current==="recording"&&a){setSeconds(Math.min(s.limit,Math.max(0,a.currentTime-takeStart.current)));if(a.state!=="running")interrupt("Audio suspendu.");}
   const now=performance.now();
   if(state.current==="stopping"&&now-s.requested>2000)void finish(s,s.fault||"Arrêt interrompu.");
   else if(state.current==="starting"&&!s.started&&now-s.last>2000){s.fault="Démarrage audio sans réponse.";dropAfter.current=true;requestStop(s.fault);}
   else if(state.current==="recording"&&now-s.last>2500){dropAfter.current=true;requestStop("Capture interrompue.");}
  },100);
  const hidden=()=>{if(document.hidden){resumeThru.current=false;listen(false);if(thruRef.current){notice("Retour MIDI arrêté. Réactive-le dans Configuration ou rétablis Local Control ON.");if(session.current)session.current.score.midiComplete=false;}disableThru();if(session.current)requestStop("Page masquée.");else if(state.current==="starting")++epoch.current;}};
  document.addEventListener("visibilitychange",hidden);
  const pagehide=()=>{if(session.current)requestStop("Page fermée.");else closeGraph();};window.addEventListener("pagehide",pagehide);
  return()=>{alive.current=false;++epoch.current;clearInterval(id);if(midiInput.current)midiInput.current.onmidimessage=null;if(midiAccess.current)midiAccess.current.onstatechange=null;document.removeEventListener("visibilitychange",hidden);window.removeEventListener("pagehide",pagehide);const s=session.current;if(s&&!s.finishing)void finish(s,"Page fermée.");closeGraph();stopPlayer();void ctx.current?.close();};
 },[]);
 useEffect(()=>{if(mode==="idle"&&!thru||!navigator.wakeLock)return;let valid=true,lock:WakeLockSentinel|undefined;void navigator.wakeLock.request("screen").then(l=>{if(valid)lock=l;else void l.release();}).catch(()=>{});return()=>{valid=false;void lock?.release().catch(()=>{});};},[mode==="idle",thru]);
 const recording=mode!=="idle",locked=recording||busy||sampleBusy;
 function slider(k:keyof LiveFx,label:string,suffix:string){return <label className="rec-slider" key={k}><span>{label}<strong>{fx[k]>0&&suffix===" dB"?"+":""}{fx[k]}{suffix}</strong></span><input aria-label={label} type="range" min={limits[k][0]} max={limits[k][1]} step={1} value={fx[k]} disabled={rendering} onChange={e=>update(k,+e.target.value)}/></label>;}
 return <main className="voice-studio simple-studio recorder-studio">
 <header><div><h1>Morpho Piano <i>•°</i></h1><p>Enregistreur audio USB {midiIn?"· MIDI":""}</p></div><button className="gear" aria-label="Configuration USB" aria-expanded={settings} disabled={locked} onClick={()=>settings?setSettings(false):openSettings()}>⚙</button></header>
 {settings?<section className="voice-settings mobile-config"><div className="section-head"><h2>Mon piano</h2><button onClick={()=>setSettings(false)}>Fermer</button></div>
 <button className="usb-connect" disabled={locked} onClick={()=>void connect()}>{busy?"Connexion…":connected?"Reconnecter le piano":"Connecter audio USB"}</button>
 {devices.length>0&&<label>Entrée audio du piano<select aria-label="Entrée audio USB" disabled={locked} value={device} onChange={e=>{closeGraph();chosen.current=e.target.value;setDevice(chosen.current);}}><option value="">Choisir une entrée</option>{devices.map(d=><option key={d.deviceId} value={d.deviceId}>{d.label}{isInstrumentInput(d)?" · instrument/interface":""}</option>)}</select></label>}
 {!connected&&<button disabled={locked} onClick={()=>void discover(true)}>{permission?"Autoriser l’accès audio":"Actualiser les entrées audio (permission)"}</button>}
 {!connected&&<button disabled={locked} onClick={()=>void discover()}>Détecter le piano USB</button>}
 <p role="status">{status}</p>
 <label>Sortie audio<select aria-label="Sortie audio" value={sink} disabled={locked} onChange={e=>void route(e.target.value)}><option value="">Sortie système</option>{outputs.filter(d=>d.deviceId&&d.deviceId!=="default").map(d=><option key={d.deviceId} value={d.deviceId}>{d.label||"Sortie audio"}</option>)}</select></label>
 <h3>MIDI</h3><button disabled={locked} onClick={()=>void midiConnect()}>Détecter MIDI</button>
 <label>Entrée MIDI<select aria-label="Entrée MIDI" value={midiIn} onChange={e=>void chooseMidiInput(e.target.value)}><option value="">Aucune</option>{midiInputs.map(p=><option key={p.id} value={p.id}>{p.name||p.id}</option>)}</select></label>
 <label>Sortie MIDI<select aria-label="Sortie MIDI" value={midiOut} onChange={e=>void chooseMidiOutput(e.target.value)}><option value="">Aucune</option>{midiOutputs.map(p=><option key={p.id} value={p.id}>{p.name||p.id}</option>)}</select></label>
 <label>Timbre de l’instrument<select aria-label="Voix Yamaha" value={voice} onChange={e=>{disableThru();voiceRef.current=e.target.value as VoiceChoice;setVoice(voiceRef.current);}}><option value="native">Timbre choisi sur le piano (toutes marques)</option><option value="cfx">Yamaha CLP · CFX Grand</option><option value="bosendorfer">Yamaha CLP · Bösendorfer</option><option value="pop">Yamaha CLP · Pop Grand</option></select></label>
 <label className="rec-monitor"><input type="checkbox" checked={thru} disabled={!midiIn||!midiOut||!connected} onChange={e=>enableThru(e.target.checked)}/>Retour MIDI · pédale centrale</label>
 <button disabled={locked||!midiIn||thru} aria-pressed={learning} onClick={()=>{learnPedal.current=!learnPedal.current;setLearning(learnPedal.current);if(learnPedal.current)notice("Appuie sur la pédale centrale (sustain et pédale douce exclus).");}}> {learning?"Annuler l’apprentissage":"Apprendre une pédale · CC"+pedalCC}</button>
 <p>Pour le retour MIDI : Local Control OFF, Audio Loopback OFF si disponible, canal MIDI compatible. Sans retour MIDI, garde Local Control ON. Hors du mode Morpho, toutes les pédales conservent leur fonction musicale.</p>
 <details><summary>Pilotage Morpho</summary><p>Double appui central rapide sans note tenue. Maintiens ensuite la pédale pour faire défiler les bulles, relâche, puis appuie brièvement pour déclencher. Le mode se ferme après 7 s sans action. Les appuis de déverrouillage restent musicaux.</p><label className="rec-slider"><span>Vitesse de défilement<strong>{scanSpeed} ms</strong></span><input aria-label="Vitesse de défilement" type="range" min="350" max="1500" step="50" value={scanSpeed} onChange={e=>{const n=+e.target.value;speedRef.current=n;setScanSpeed(n);try{localStorage.setItem("pianow-morpho-speed-v1",String(n));}catch{}}}/></label></details><details><summary>Synchronisation avancée</summary><label className="rec-slider"><span>Retard du retour audio<strong>{latency} ms</strong></span><input aria-label="Retard audio du piano" type="range" min="0" max="250" step="5" value={latency} disabled={locked} onChange={e=>{const n=+e.target.value;latencyRef.current=n;setLatency(n);try{localStorage.setItem("pianow-latency-v1",String(n));}catch{}}}/></label><p>Compensation manuelle des percussions et des effets pendant le rendu MIDI. Laisse à 0 si aucun décalage n’est perceptible.</p></details><label>Durée maximale par prise<select aria-label="Durée maximale" value={durationLimit} disabled={locked} onChange={e=>{const n=+e.target.value;setDurationLimit(n);try{localStorage.setItem("pianow-duration-v1",String(n));}catch{}}}><option value={180}>3 minutes · standard</option><option value={600}>10 minutes · étendue</option></select></label><details><summary>Compatibilité et diagnostic</summary><dl className="compatibility-list"><dt>Connexion sécurisée</dt><dd>{typeof window!=="undefined"&&window.isSecureContext?"HTTPS · OK":"HTTPS requis"}</dd><dt>Web MIDI</dt><dd>{typeof navigator!=="undefined"&&typeof navigator.requestMIDIAccess==="function"?"Disponible":"Indisponible sur ce navigateur"}</dd><dt>Entrée MIDI</dt><dd>{midiInputs.find(p=>p.id===midiIn)?.name||"Non connectée"}</dd><dt>Sortie MIDI</dt><dd>{midiOutputs.find(p=>p.id===midiOut)?.name||"Non connectée"}</dd><dt>Entrée audio</dt><dd>{stream.current?.getAudioTracks()[0]?.label||"Non connectée"}</dd><dt>Format audio</dt><dd>{ctx.current&&connected?Math.round(ctx.current.sampleRate/100)/10+" kHz · "+(stream.current?.getAudioTracks()[0]?.getSettings().channelCount||"canaux non déclarés"):"À vérifier après connexion"}</dd><dt>Pédale</dt><dd>CC{pedalCC}</dd></dl><p>Joue quelques notes et vérifie la trace MIDI et les niveaux audio. Le MIDI ne transporte pas le son. Si le piano ne transmet que le MIDI, connecte aussi sa sortie audio à une interface compatible.</p><p>Pour éviter le double son, écoute de préférence au casque sur la sortie traitée. Désactive le retour audio vers USB sur le piano avant tout monitoring.</p></details><PwaInstall/><p className="rec-caption"><a href={import.meta.env.BASE_URL+"licenses/"} target="_blank" rel="noreferrer">Licences des composants tiers</a></p><details><summary>Stockage et sauvegardes</summary><p>Les projets restent sur cet appareil. Exporter une sauvegarde .pianow permet de les transférer et de les restaurer.</p><button disabled={locked} onClick={()=>void storage(true)}>Protéger le stockage local</button><button disabled={locked} onClick={()=>void storage()}>Vérifier l’espace local</button>{storageInfo&&<p>{storageInfo}</p>}</details>
 <button className="config-done" disabled={!connected||busy} onClick={()=>{learnPedal.current=false;setLearning(false);setSettings(false);setView("play");}}>Prêt à jouer</button>
 </section>:null}
 <div className="pianow-view" hidden={settings||view!=="play"}>
 <section className="record-panel"><div className="record-top"><span className={connected?"connection-dot on":"connection-dot"}/><span>{connected?"USB connecté":"Piano non connecté"}</span><span className="rec-spacer"/><span>{ctx.current?.sampleRate?Math.round(ctx.current.sampleRate/1000*10)/10+" kHz":""}</span></div>
 <div className={"record-clock "+(mode==="recording"?"live":"")}>{clock(seconds)}</div>
 <details className="rec-diagnostics"><summary>Niveaux audio</summary><div className="rec-levels"><div><span>Entrée USB</span><strong>{connected?db(rawPeak):"—"}</strong></div><div className="rec-meter" role="meter" aria-label="Niveau USB brut" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100,Math.round(rawPeak*100))}><span style={{width:Math.min(100,Math.sqrt(rawPeak)*100)+"%",background:rawPeak>=.985?"#e58d83":undefined}}/></div><div><span>Sortie enregistrée</span><strong>{connected?db(peak):"—"}</strong></div><div className="rec-meter" role="meter" aria-label="Niveau audio traité" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100,Math.round(peak*100))}><span style={{width:Math.min(100,Math.sqrt(peak)*100)+"%"}}/></div>{slider("inputDb","Gain d’entrée"," dB")}{rawPeak>=.985&&<p className="rec-warning">Entrée USB proche de la saturation. Baisse le niveau envoyé par le piano : le gain de l’app ne peut pas réparer un signal déjà écrêté.</p>}{reduction>3&&<p className="rec-warning">Limiteur actif : −{reduction.toFixed(1)} dB. Baisse le gain d’entrée pour préserver la dynamique.</p>}</div></details>
 <button className={"rec-primary "+(recording?"recording":"")} disabled={busy||sampleBusy||mode==="starting"||mode==="stopping"} onClick={()=>recording?requestStop(rendering?"Rendu annulé.":""):void start()}>{mode==="recording"?(rendering?"■ Annuler le rendu":"■ Arrêter"):mode==="stopping"?"Sauvegarde…":mode==="starting"?"Démarrage…":connected?"● Enregistrer":"Connecter le piano"}</button>
 <label className="rec-monitor"><input type="checkbox" checked={monitor} disabled={!connected||busy||sampleBusy||rendering} onChange={e=>{if(e.target.checked){if(!confirm("Désactive Audio Loopback sur le Yamaha. Utilise de préférence un casque sur la sortie audio pour éviter le double son. Activer le retour traité ?"))return;stopPlayer();}listen(e.target.checked);}}/>Écouter le son traité</label>
 {rawPeak>=.985&&<p className="rec-warning">Entrée proche de la saturation.</p>}<p className="rec-caption">{rendering?"Rendu du piano · ne joue pas pendant la lecture.":drumPlaying?"Rythme en cours · intégré à la prise":"Piano + FX + rythme · "+durationLimit/60+" min maximum"}</p></section>
 <MorphoCarousel items={morphos} selected={selectedMorpho} active={activeMorpho} armed={armed} scanning={scanning} transition={transition} disabled={rendering||busy||sampleBusy||mode==="starting"||mode==="stopping"} foot={thru} labDisabled={locked} onSelect={selectMorpho} onApply={()=>{pedal.current?.cancel();validateMorpho();}} onLab={()=>{if(!recording){pedal.current?.cancel();setView("lab");}}}/>
 {midiIn&&<svg className="live-note-trace" viewBox="0 0 320 54" aria-label="Trace MIDI récente">{trace.map((n,i)=><rect key={i} x={Math.max(0,310-(trace.at(-1)!.at-n.at)*25)} y={Math.max(0,Math.min(48,(90-n.pitch)*.8))} width="6" height="4" rx="1.5" fill="#a9d9b5" opacity={.35+n.velocity/200}/>)}</svg>}
 <div className="morpho-play-tools"><button disabled={rendering||busy||sampleBusy} onClick={()=>{pedal.current?.cancel();setView("rhythm");}}>Rythme {drumPlaying?"· en cours":"↗"}</button></div><details className="rec-fx"><summary>Dosage des effets</summary>
 <div className="rec-eq"><h3>Égaliseur</h3><button disabled={rendering} onClick={reset}>Naturel</button>{slider("bass","Graves"," dB")}{slider("mid","Médiums"," dB")}{slider("treble","Aigus"," dB")}</div>
 <div className="rec-fx-grid">{slider("felt","Feutré"," %")}{slider("reverb","Reverb"," %")}{slider("delay","Delay"," %")}{slider("width","Stéréo"," %")}{slider("ceiling","Limiteur"," dB")}</div></details></div>
 <div className="pianow-view" hidden={settings||view!=="lab"}><MorphoLab items={morphos} fx={fx} locked={locked} onChange={updateMorphos} onPreview={m=>triggerMorpho(m,true)} onRhythm={()=>setView("rhythm")}/></div>
 <div className="pianow-view" hidden={settings||view!=="rhythm"}><button onClick={()=>setView(recording?"play":"lab")}>{recording?"‹ Jouer":"‹ Labo Morpho"}</button>
 {recording&&<button className="rec-primary recording" disabled={mode!=="recording"} onClick={()=>requestStop()}>■ Arrêter · {clock(seconds)}</button>}
 <DrumPad rack={connected?rack.current:null} context={connected?ctx.current:null} recording={recording} locked={busy||mode==="starting"||mode==="stopping"} onNotice={notice} onSampleBusy={setSampleBusy} onSilence={()=>{listen(false);stopPlayer();}} onHit={drumHit} morphoRequest={rhythmRequest} suspended={rendering||settings||!recording&&(view==="library"||view==="edit")} onPlaying={setDrumPlaying}/></div>
 <div className="pianow-view" hidden={settings||view!=="edit"}>
 {editId?<TakeEditor key={editId} id={editId} locked={locked} canRender={!!midiOut&&connected} onRender={renderEdited} onNotice={notice}/>:<section className="take-editor"><h2>Retoucher</h2><p>Choisis une improvisation dans Créations.</p><button onClick={()=>setView("library")}>Mes créations</button></section>}
 </div>
 <div className="pianow-view" hidden={settings||view!=="library"}><section className="rec-takes"><div className="section-head"><h2>Mes créations</h2><label className="archive-import">Importer un projet<input type="file" accept=".pianow,application/octet-stream" disabled={locked} onChange={e=>{void restore(e.target.files?.[0]);e.target.value="";}}/></label></div>{archiveBusy&&<p>Traitement du projet…</p>}{!takes.length&&<p>Enregistre ta première improvisation.</p>}{takes.map(t=><article key={t.id}><div><strong>{title(t)}</strong><small>{clock(t.frames/t.rate)} · WAV 24 bits{t.status!=="ready"?" · partielle":""}</small></div><div className="creation-actions"><button disabled={locked} aria-label={"Écouter "+title(t)} onClick={()=>void file(t,true)}>▶</button><button disabled={locked} onClick={()=>{void recoverProject(t).then(()=>{setEditId(t.id);setView("edit");}).catch(e=>notice(audioError(e)));}}>Retoucher</button><button disabled={locked} aria-label={"Exporter "+title(t)} onClick={()=>void file(t,false)}>WAV</button><button disabled={locked} aria-label={"Exporter MP3 "+title(t)} onClick={()=>void file(t,false,"mp3")}>MP3</button><button disabled={locked} onClick={()=>void rename(t)}>Renommer</button><button disabled={locked} onClick={()=>void backup(t)}>Projet</button><button disabled={locked} aria-label={"Supprimer "+title(t)} onClick={()=>void remove(t)}>×</button></div></article>)}{player&&<audio key={player.id} ref={playerRef} controls autoPlay src={player.url}/>}</section></div>
 {!settings&&<><p role="status" className="voice-status">{status}</p><nav className="pianow-nav" aria-label="Navigation principale">{([{id:"play",name:"Jouer",icon:"▶"},{id:"lab",name:"Labo",icon:"◌"},{id:"edit",name:"Retoucher",icon:"≈"},{id:"library",name:"Créations",icon:"▤"}] as const).map(t=><button key={t.id} aria-current={view===t.id||view==="rhythm"&&t.id==="lab"?"page":undefined} className={view===t.id||view==="rhythm"&&t.id==="lab"?"active":""} disabled={sampleBusy||rendering&&t.id!=="play"||recording&&(t.id==="edit"||t.id==="library"||t.id==="lab")} onClick={()=>{pedal.current?.cancel();if(t.id!=="library")stopPlayer();setView(t.id);if(t.id==="edit"&&!editId&&takes[0])setEditId(takes[0].id);}}><span aria-hidden="true">{t.icon}</span>{t.name}</button>)}</nav></>}

 </main>;
}
