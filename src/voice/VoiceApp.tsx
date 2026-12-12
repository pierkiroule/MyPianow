import {useEffect,useRef,useState} from "react";
import {blankTrack,PianoBus,master,schedule,Lookahead,validMidi,FX_FADES} from "./engine";
import type {Event,FX,Track} from "./engine";
import {encodeWav,download} from "../lib/wav";
import "./voice.css";
import {quietWindow} from "./commands";
import {resolveMapping,isTransport} from "./voiceLab";
import {BrowserVoice,interpret,phrases} from "./browserVoice";
import TriggerWorkshop from "./TriggerWorkshop";
import {TriggerEngine,MarkerClock,readRules,saveRules} from "./triggers";
import type {Rule,TriggerEvent} from "./triggers";
import {readScore,saveScore,decodeScore,scoreSource,peaks} from "./score";
import type {ScoreAsset,ScoreMeta} from "./score";
import type {Mapping} from "./voiceLab";

const keys:FX[]=["reverb","delay","glitch"];
const initialFx={reverb:0,delay:0,glitch:0};
const store="mypianow-voice-v1";
const TAIL=4;
type FxConfig=Record<FX,{in:number;out:number;level:number}>;
function loadFx():FxConfig{
 const defaults=Object.fromEntries(keys.map(k=>[k,{...FX_FADES[k],level:.65}])) as FxConfig;
 try{const p=JSON.parse(localStorage.getItem("pianow-fx-v1")||"null");for(const k of keys)for(const field of ["in","out","level"] as const){const v=p?.[k]?.[field];if(typeof v==="number"&&Number.isFinite(v))defaults[k][field]=Math.max(field==="level"?.05:.02,Math.min(field==="level"?1:3,v));}}catch{/* defaults */}
 return defaults;
}
function load():{tracks:Track[];bpm:number}{try{const p=JSON.parse(localStorage.getItem(store)||"null");if(Array.isArray(p?.tracks)&&p.tracks.length&&Number.isFinite(p.bpm)&&p.bpm>=40&&p.bpm<=240&&p.tracks.every((t:Track)=>typeof t.id==="string"&&typeof t.name==="string"&&Array.isArray(t.events)&&Number.isFinite(t.duration)&&t.duration>=0&&Number.isFinite(t.volume)))return p;}catch{/* empty project */}return {tracks:[blankTrack("Piste 1")],bpm:100};}
export default function VoiceApp(){
 const advancedMode=typeof window!=="undefined"&&new URLSearchParams(window.location.search).has("advanced");
 const [initial]=useState(load),[tracks,setTracks]=useState(initial.tracks),[bpm,setBpm]=useState(initial.bpm),[selected,setSelected]=useState(initial.tracks[0].id),[settings,setSettings]=useState(false);
 const [mode,setMode]=useState<"idle"|"record"|"play">("idle"),[status,setStatus]=useState("Prêt à jouer"),[fx,setFx]=useState(initialFx),[elapsed,setElapsed]=useState(0),[busy,setBusy]=useState(false);
 const [inputs,setInputs]=useState<MIDIInput[]>([]),[inputId,setInputId]=useState(""),[outputs,setOutputs]=useState<MediaDeviceInfo[]>([]),[sink,setSink]=useState("");
 const [voiceStarting,setVoiceStarting]=useState(false),[fxConfig,setFxConfig]=useState(loadFx),[advanced,setAdvanced]=useState(false);const fxConfigRef=useRef(fxConfig);fxConfigRef.current=fxConfig;
 const [voice,setVoice]=useState(false),[attention,setAttention]=useState(false),[threshold,setThreshold]=useState(35),[gap,setGap]=useState(180),[lastCommand,setLastCommand]=useState("");
 const audio=useRef<AudioContext|null>(null),output=useRef<AudioNode|null>(null),live=useRef<PianoBus|null>(null),playbacks=useRef<PianoBus[]>([]),access=useRef<MIDIAccess|null>(null),port=useRef<MIDIInput|null>(null);
 const rec=useRef<{id:string;start:number;events:Event[]}|null>(null),start=useRef(0),timer=useRef<number|undefined>(undefined);
 const schedulers=useRef<Lookahead[]>([]),schedulerTimer=useRef<number|undefined>(undefined),transition=useRef(false),voicePending=useRef(false),lastSpeech=useRef({text:"",at:-Infinity}),recentNotes=useRef<{time:number;velocity:number}[]>([]);
 
 const [rules,setRules]=useState(readRules),[armed,setArmed]=useState(false),[score,setScore]=useState<ScoreMeta|null>(null),[wave,setWave]=useState<number[]>([]),[scoreBusy,setScoreBusy]=useState(advancedMode);
 const rulesRef=useRef(rules),armedRef=useRef(false),assetRef=useRef<ScoreAsset|null>(null),scoreBuffer=useRef<AudioBuffer|null>(null),scoreNode=useRef<AudioBufferSourceNode|null>(null),markerClock=useRef<MarkerClock|null>(null),scoreEpoch=useRef(0),scorePending=useRef(advancedMode);
 const triggerEngine=useRef<TriggerEngine|null>(null),learnRef=useRef<{notes:Set<number>;cb:(notes:number[])=>void;timer?:number}|null>(null),dispatchEpoch=useRef(0),pendingActions=useRef<{mapping:Mapping[];name:string;source:string;epoch:number}[]>([]);
 if(!triggerEngine.current)triggerEngine.current=new TriggerEngine(()=>rulesRef.current);

 const settingsRef=useRef(settings),voiceEpoch=useRef(0),dispatching=useRef(false);
 settingsRef.current=settings;
 const keyword=useRef<BrowserVoice|null>(null),listening=useRef(false),fxRef=useRef(initialFx),state=useRef({tracks,bpm,selected,mode,threshold,gap,busy});
 state.current={tracks,bpm,selected,mode,threshold,gap,busy};
 useEffect(()=>{if(!advancedMode)return;let active=true;const epoch=scoreEpoch.current;void readScore().then(async asset=>{
  if(!asset||!active||epoch!==scoreEpoch.current)return;
  const buffer=await decodeScore(new OfflineAudioContext(2,1,44100),asset.blob);
  if(!active||epoch!==scoreEpoch.current)return;
  assetRef.current={...asset,meta:{...asset.meta,duration:buffer.duration}};scoreBuffer.current=buffer;setScore(assetRef.current.meta);setWave(peaks(buffer));
 }).catch(()=>{if(active)setStatus("Bande-son locale non restaurée.");}).finally(()=>{if(active&&epoch===scoreEpoch.current){scorePending.current=false;setScoreBusy(false);}});return()=>{active=false;};},[advancedMode]);
 useEffect(()=>{
  if(!voice&&!armed&&mode==="idle")return;
  if(!navigator.wakeLock)return;
  let active=true,lock:WakeLockSentinel|undefined,pending=false;
  async function acquire(){if(!active||pending||lock&&!lock.released||document.visibilityState!=="visible")return;pending=true;try{const next=await navigator.wakeLock.request("screen");if(!active)await next.release();else lock=next;}catch{/* device policy or low battery */}finally{pending=false;}}
  void acquire();document.addEventListener("visibilitychange",acquire);
  return()=>{active=false;document.removeEventListener("visibilitychange",acquire);void lock?.release().catch(()=>{});};
 },[voice,armed,mode]);
 function changeRules(next:Rule[]){rulesRef.current=next;setRules(next);triggerEngine.current?.reset();try{saveRules(next);}catch{setStatus("Déclencheurs conservés pour cette session seulement.");}}
 function arm(value:boolean){armedRef.current=value;setArmed(value);triggerEngine.current?.reset();if(!value){dispatchEpoch.current++;pendingActions.current=[];}else void ready().catch(e=>{armedRef.current=false;setArmed(false);setStatus(String(e));});}
 function cancelLearn(){if(learnRef.current)clearTimeout(learnRef.current.timer);learnRef.current=null;}
 function learn(cb:(notes:number[])=>void){cancelLearn();learnRef.current={notes:new Set(),cb};}
 function acceptLearn(data:number[]){const l=learnRef.current;if(!l||(data[0]&240)!==144||!data[2])return;l.notes.add(data[1]);clearTimeout(l.timer);l.timer=window.setTimeout(()=>{if(learnRef.current!==l)return;learnRef.current=null;l.cb([...l.notes].sort((a,b)=>a-b));},350);}
 async function importAudio(file:File){if(scorePending.current||state.current.mode!=="idle")return;const epoch=++scoreEpoch.current;scorePending.current=true;setScoreBusy(true);try{
  const buffer=await decodeScore(new OfflineAudioContext(2,1,44100),file);if(epoch!==scoreEpoch.current)return;
  const asset={blob:file,meta:{name:file.name,duration:buffer.duration,volume:.7,include:true}};
  await saveScore(asset);if(epoch!==scoreEpoch.current)return;
  assetRef.current=asset;scoreBuffer.current=buffer;setScore(asset.meta);setWave(peaks(buffer));setStatus("Bande-son importée localement.");
 }catch(e){setStatus(String(e));}finally{scorePending.current=false;setScoreBusy(false);}}
 async function updateAudio(meta:ScoreMeta){if(!assetRef.current||scorePending.current||state.current.mode!=="idle")return;const asset={...assetRef.current,meta};assetRef.current=asset;setScore(meta);try{await saveScore(asset);}catch{setStatus("Réglage audio non sauvegardé.");}}
 async function removeAudio(){if(scorePending.current||state.current.mode!=="idle")return;++scoreEpoch.current;scorePending.current=true;setScoreBusy(true);try{await saveScore(null);assetRef.current=null;scoreBuffer.current=null;setScore(null);setWave([]);}catch(e){setStatus(String(e));}finally{scorePending.current=false;setScoreBusy(false);}}
 function stopScore(){try{scoreNode.current?.stop();}catch{/* ended */}scoreNode.current=null;markerClock.current=null;}
 function startScore(ctx:AudioContext,recording:boolean){stopScore();if(assetRef.current&&scoreBuffer.current&&output.current)scoreNode.current=scoreSource(ctx,output.current,scoreBuffer.current,assetRef.current.meta,start.current);if(recording&&armedRef.current)markerClock.current=new MarkerClock(rulesRef.current);}
 function emitTriggers(events:TriggerEvent[]){for(const e of events)void dispatch(e.mapping,e.name,e.source);}

 useEffect(()=>{try{localStorage.setItem(store,JSON.stringify({tracks,bpm}));}catch{setStatus("Stockage local saturé : exporte ton projet.");}},[tracks,bpm]);
 useEffect(()=>{const id=window.setInterval(()=>{setAttention(canListen());if(armedRef.current&&audio.current?.state==="running"&&!settingsRef.current)emitTriggers(triggerEngine.current!.tick(performance.now()));if(rec.current||state.current.mode==="play")setElapsed(Math.max(0,(audio.current?.currentTime||0)-start.current));},80);return()=>{clearInterval(id);clearInterval(schedulerTimer.current);clearTimeout(timer.current);stopScore();cancelLearn();dispatchEpoch.current++;pendingActions.current=[];voiceEpoch.current++;listening.current=false;keyword.current?.stop();keyword.current=null;if(port.current)port.current.onmidimessage=null;if(access.current)access.current.onstatechange=null;live.current?.stop();playbacks.current.forEach(b=>b.stop());void audio.current?.close();};},[]);
 useEffect(()=>{const interrupt=()=>{if(document.visibilityState==="hidden"){stopVoice();if(transition.current||rec.current||state.current.mode==="play"){stop();setStatus("Session interrompue : transport arrêté, prise sauvegardée.");}}};document.addEventListener("visibilitychange",interrupt);window.addEventListener("pagehide",interrupt);return()=>{document.removeEventListener("visibilitychange",interrupt);window.removeEventListener("pagehide",interrupt);};},[]);
 function canListen(){const now=performance.now();recentNotes.current=recentNotes.current.filter(n=>now-n.time<state.current.gap);return quietWindow(recentNotes.current,now,state.current.gap,state.current.threshold);}
 async function ready(){if(!audio.current){audio.current=new AudioContext({latencyHint:"interactive"});output.current=master(audio.current);}if(audio.current.state!=="running")await audio.current.resume();if(!live.current)live.current=new PianoBus(audio.current,output.current!,state.current.bpm,0.8);return audio.current;}
 function midi(data:number[]){const ctx=audio.current;if(!ctx||ctx.state!=="running"||!live.current||!validMidi(data))return;const t=ctx.currentTime;if((data[0]&240)===144&&data[2]>0){recentNotes.current.push({time:performance.now(),velocity:data[2]});if(recentNotes.current.length>256)recentNotes.current.shift();}live.current.midi(data,t);if(rec.current)rec.current.events.push({t:Math.max(0,t-rec.current.start),midi:data});if(settingsRef.current){acceptLearn(data);return;}if(armedRef.current)emitTriggers(triggerEngine.current!.midi(data,performance.now()));}
 function selectMidi(id:string){triggerEngine.current?.reset();if(port.current?.id===id&&port.current.state==="connected")return;if(port.current){port.current.onmidimessage=null;for(let ch=0;ch<16;ch++){midi([176+ch,64,0]);midi([176+ch,123,0]);}}const p=access.current?.inputs.get(id);port.current=p||null;setInputId(id);if(p)p.onmidimessage=e=>{if(e.data)midi(Array.from(e.data));};}
 async function connect(){if(state.current.mode!=="idle")return;try{await ready();if(access.current)access.current.onstatechange=null;if(!navigator.requestMIDIAccess)throw Error("Web MIDI indisponible");access.current=await navigator.requestMIDIAccess({sysex:false});const refresh=()=>{const list=Array.from(access.current!.inputs.values()).filter(p=>p.state==="connected");setInputs(list);if(!list.some(p=>p.id===port.current?.id))selectMidi(list[0]?.id||"");};access.current.onstatechange=refresh;refresh();setStatus("MIDI : "+access.current.inputs.size+" entrée(s)");}catch(e){setStatus(String(e));}}
 async function scan(){try{await ready();const devices=await navigator.mediaDevices.enumerateDevices();setOutputs(devices.filter(d=>d.kind==="audiooutput"));}catch(e){setStatus(String(e));}}
 async function route(id:string){try{const ctx=await ready() as AudioContext&{setSinkId?:(id:string)=>Promise<void>};if(!ctx.setSinkId)throw Error("Sortie audio gérée par Android / le navigateur.");await ctx.setSinkId(id);setSink(id);}catch(e){setStatus(String(e));}}
 function updateFxConfig(key:FX,field:"in"|"out"|"level",value:number){
 const next={...fxConfigRef.current,[key]:{...fxConfigRef.current[key],[field]:value}};fxConfigRef.current=next;setFxConfig(next);try{localStorage.setItem("pianow-fx-v1",JSON.stringify(next));}catch{setStatus("Réglages FX non sauvegardés.");}
 }
 function apply(key:FX,v:number){const ctx=audio.current;if(!ctx||!live.current||v===fxRef.current[key])return;const fade=fxConfigRef.current[key][v>fxRef.current[key]?"in":"out"],t=ctx.currentTime;fxRef.current={...fxRef.current,[key]:v};setFx(fxRef.current);live.current.fx(key,v,t,fade);if(rec.current)rec.current.events.push({t:Math.max(0,t-rec.current.start),fx:key,value:v,fade});}
 function perform(text:string){
  if(!listening.current||settingsRef.current||state.current.busy)return;
  const mapping=interpret(text,fxRef.current,fxConfigRef.current);if(!mapping.length)return;
  const now=performance.now(),signature=JSON.stringify(mapping);
  if(lastSpeech.current.text===signature&&now-lastSpeech.current.at<600)return;
  lastSpeech.current={text:signature,at:now};void dispatch(mapping,text,"voice");
 }
 async function dispatch(mapping:Mapping[],name:string,source:string){
  if(state.current.busy||(source!=="score"&&settingsRef.current))return;
  if(source!=="voice"&&!armedRef.current)return;
  if(!audio.current||audio.current.state!=="running"||!live.current)return;
  // FX-only events use the audio clock immediately, even while a transport operation is pending.
  const fxOnly=mapping.filter(m=>!isTransport(m.fx)),transport=mapping.filter(m=>isTransport(m.fx));
  const next=resolveMapping(fxOnly,fxRef.current),t=audio.current.currentTime;
  for(const key of keys)if(next[key]!==fxRef.current[key]){
   const fade=fxConfigRef.current[key][next[key]>fxRef.current[key]?"in":"out"];live.current.fx(key,next[key],t,fade);
   if(rec.current)rec.current.events.push({t:Math.max(0,t-rec.current.start),fx:key,value:next[key],fade});
  }
  fxRef.current=next;setFx(next);setLastCommand(name);
  if(!transport.length)return;
  if(pendingActions.current.length>=16){setStatus("Trop de déclenchements : transport protégé.");return;}
  pendingActions.current.push({mapping:transport,name,source,epoch:dispatchEpoch.current});
  if(dispatching.current)return;dispatching.current=true;
  try{
   while(pendingActions.current.length){
    const job=pendingActions.current.shift()!;
    for(const action of job.mapping){
     if(job.epoch!==dispatchEpoch.current||settingsRef.current||(job.source==="voice"&&!listening.current)||(job.source!=="voice"&&!armedRef.current))break;
     switch(action.fx){
      case "stop":stop(false);break;
      case "record":
       if(state.current.mode==="idle"){if(state.current.tracks.find(t=>t.id===state.current.selected)?.events.length){if(state.current.tracks.length>=32){setStatus("Limite de pistes atteinte.");break;}add();}await record();}
       break;
      case "play":if(state.current.mode==="idle"&&(state.current.tracks.some(t=>t.events.length)||assetRef.current))await play();break;
      case "addTrack":if(state.current.mode==="idle")add();break;
      case "overdub":{
       const preserved={...fxRef.current};if(state.current.mode!=="idle")stop(false);
       if(state.current.tracks.length>=32){setStatus("Limite de 32 pistes atteinte.");break;}
       add();fxRef.current=preserved;setFx(preserved);await record();break;
      }
     }
    }
   }
  }catch(e){setStatus(String(e));}finally{dispatching.current=false;}
 }
 function stopVoice(){voiceEpoch.current++;listening.current=false;const old=keyword.current;keyword.current=null;old?.stop();voicePending.current=false;setVoice(false);setVoiceStarting(false);}
 function toggleVoice(){
  if(voicePending.current||listening.current){stopVoice();return;}
  voicePending.current=true;setVoiceStarting(true);setStatus("Connexion à la reconnaissance du navigateur…");
  const epoch=++voiceEpoch.current;
  try{
   const instance=new BrowserVoice({canListen:()=>!settingsRef.current&&canListen(),onText:perform,onState:active=>{
    if(epoch!==voiceEpoch.current)return;listening.current=active;setVoice(active);setVoiceStarting(!active&&voicePending.current);
    if(active){voicePending.current=false;setVoiceStarting(false);setStatus("Commande vocale active.");}
   },onError:message=>{if(epoch===voiceEpoch.current){stopVoice();setStatus(message);}}});
   keyword.current=instance;
   const audioReady=ready();
   instance.start();
   void audioReady.catch(e=>{if(epoch===voiceEpoch.current){stopVoice();setStatus(String(e));}});
  }catch(e){stopVoice();setStatus(String(e));}
 }
 function playOthers(ctx:AudioContext,skip?:string){for(const t of state.current.tracks){if(t.id===skip||t.muted||!t.events.length)continue;const bus=new PianoBus(ctx,output.current!,state.current.bpm,t.volume);playbacks.current.push(bus);schedulers.current.push(new Lookahead(bus,t,start.current));}const tick=()=>{for(const scheduler of schedulers.current)scheduler.tick(ctx.currentTime);if(markerClock.current)emitTriggers(markerClock.current.due(ctx.currentTime-start.current));};tick();clearInterval(schedulerTimer.current);schedulerTimer.current=window.setInterval(tick,25);}
 function stop(cancelQueue=true){if(cancelQueue){dispatchEpoch.current++;pendingActions.current=[];}stopScore();triggerEngine.current?.reset();state.current.mode="idle";clearInterval(schedulerTimer.current);schedulers.current=[];clearTimeout(timer.current);const ctx=audio.current;if(rec.current&&ctx){const r=rec.current,d=Math.max(0,ctx.currentTime-r.start);const events=[...r.events];for(let ch=0;ch<16;ch++){events.push({t:d,midi:[176+ch,64,0]},{t:d,midi:[176+ch,123,0]});}const next=state.current.tracks.map(t=>t.id===r.id?{...t,events,duration:d}:t);state.current.tracks=next;rec.current=null;setTracks(next);try{localStorage.setItem(store,JSON.stringify({tracks:next,bpm:state.current.bpm}));}catch{setStatus("Prise conservée en mémoire : exporte le projet.");}}playbacks.current.forEach(b=>b.stop());playbacks.current=[];live.current?.stop();live.current=null;fxRef.current={...initialFx};setFx(fxRef.current);setMode("idle");setElapsed(0);if(ctx&&output.current&&ctx.state==="running"&&document.visibilityState!=="hidden")live.current=new PianoBus(ctx,output.current,state.current.bpm,.8);}
 async function record(){if(transition.current||scorePending.current||state.current.mode!=="idle")return;transition.current=true;const epoch=dispatchEpoch.current;try{const ctx=await ready();if(epoch!==dispatchEpoch.current||document.visibilityState==="hidden")return;const t=state.current.tracks.find(t=>t.id===state.current.selected);if(!t||t.events.length)throw Error("Choisis une piste vide pour superposer sans effacer.");live.current?.stop();live.current=new PianoBus(ctx,output.current!,state.current.bpm,t.volume);start.current=ctx.currentTime;rec.current={id:t.id,start:start.current,events:[]};for(const k of keys){const fade=fxConfigRef.current[k].in;live.current.fx(k,fxRef.current[k],start.current,fade);rec.current.events.push({t:0,fx:k,value:fxRef.current[k],fade});}startScore(ctx,true);playOthers(ctx,t.id);state.current.mode="record";setMode("record");setStatus("Enregistrement MIDI + gestes sonores");}catch(e){stop();setStatus(String(e));}finally{transition.current=false;}}
 async function play(){if(transition.current||scorePending.current||state.current.mode!=="idle")return;transition.current=true;const epoch=dispatchEpoch.current;try{const ctx=await ready();if(epoch!==dispatchEpoch.current||document.visibilityState==="hidden")return;start.current=ctx.currentTime+.05;startScore(ctx,false);playOthers(ctx);state.current.mode="play";setMode("play");const duration=Math.max(assetRef.current?.meta.duration||0,...state.current.tracks.map(t=>t.duration));timer.current=window.setTimeout(()=>stop(),(duration+TAIL+.05)*1000);}catch(e){stop();setStatus(String(e));}finally{transition.current=false;}}
 async function exportWav(){if(state.current.busy)return;state.current.busy=true;setBusy(true);try{const asset=assetRef.current,buffer=scoreBuffer.current;const duration=Math.max(asset?.meta.include?asset.meta.duration:0,...tracks.map(t=>t.duration));if(!duration)throw Error("Enregistre une première piste.");if(duration>180)throw Error("Export mobile limité à 3 minutes pour protéger la mémoire.");const rate=44100,ctx=new OfflineAudioContext(2,Math.ceil((duration+TAIL)*rate),rate),out=master(ctx);for(const t of tracks)if(!t.muted){const bus=new PianoBus(ctx,out,bpm,t.volume);schedule(bus,t,0);}if(asset?.meta.include&&buffer)scoreSource(ctx,out,buffer,asset.meta,0);const rendered=await ctx.startRendering();download(await encodeWav({rate,channels:[rendered.getChannelData(0),rendered.getChannelData(1)]}),"Pianow.wav");setStatus("WAV exporté : aucune voix de commande.");}catch(e){setStatus(String(e));}finally{state.current.busy=false;setBusy(false);}}
 function add(){if(state.current.tracks.length>=32){setStatus("Limite de 32 pistes atteinte.");return;}const t=blankTrack("Piste "+(state.current.tracks.length+1)),next=[...state.current.tracks,t];state.current.tracks=next;state.current.selected=t.id;setTracks(next);setSelected(t.id);}
 const idle=mode==="idle"&&!busy&&!voiceStarting&&!scoreBusy,duration=Math.max(1,score?.duration||0,...tracks.map(t=>t.duration),elapsed);
 return <main className={"voice-studio "+(advancedMode?"":"simple-studio")}><header><div><h1>Pianow <i>•°</i></h1><p>{inputId?(inputs.find(p=>p.id===inputId)?.name||"MIDI connecté"):"Multipiste piano"}</p></div><div className="header-controls">{(voice||voiceStarting)&&<button className={voice?"active":""} aria-label="Couper le micro" title={lastCommand||"Commande vocale active"} onClick={toggleVoice}>Micro</button>}<button aria-label="Configuration USB audio et MIDI" className="gear" onClick={()=>{cancelLearn();triggerEngine.current?.reset();settingsRef.current=!settings;setSettings(!settings);}}>⚙</button></div></header>
 {settings&&<section className="voice-settings">
 <div className="section-head"><h2>Configuration</h2><button onClick={()=>{cancelLearn();settingsRef.current=false;setSettings(false);}}>Fermer</button></div>
 <h3>MIDI</h3><button disabled={!idle} onClick={()=>void connect()}>Connecter USB MIDI</button><select aria-label="Entrée MIDI" disabled={!idle} value={inputId} onChange={e=>selectMidi(e.target.value)}><option value="">Entrée MIDI</option>{inputs.map(p=><option key={p.id} value={p.id}>{p.name||p.id}</option>)}</select>
 <h3>Audio USB</h3><button disabled={!idle} onClick={()=>void scan()}>Détecter les sorties audio</button><select aria-label="Sortie audio" disabled={!idle} value={sink} onChange={e=>void route(e.target.value)}><option value="">Sortie système</option>{outputs.filter(p=>p.deviceId).map(p=><option key={p.deviceId} value={p.deviceId}>{p.label||p.deviceId}</option>)}</select>
 <p>Le son de la synthèse MIDI peut être envoyé à la sortie USB si le navigateur et le piano le permettent. Le micro de commande est choisi par le navigateur.</p>
 <h3>FX · transitions automatiques</h3>
 {keys.map(k=><div className="fx-config" key={k}><strong>{k==="reverb"?"Reverb":k==="delay"?"Delay":"Glitch"}</strong><label>Intensité par défaut : {Math.round(fxConfig[k].level*100)} %<input type="range" min=".05" max="1" step=".05" value={fxConfig[k].level} onChange={e=>updateFxConfig(k,"level",+e.target.value)}/></label>{(["in","out"] as const).map(field=><label key={field}>{field==="in"?"Fade in":"Fade out"} : {fxConfig[k][field].toFixed(2)} s<input aria-label={k+" fade "+field} type="range" min=".02" max="3" step=".02" value={fxConfig[k][field]} onChange={e=>updateFxConfig(k,field,+e.target.value)}/></label>)}</div>)}
 <label>Tempo<input type="number" min="40" max="240" value={bpm} disabled={!idle||tracks.some(t=>t.events.length>0)} onChange={e=>{const n=+e.target.value;if(n>=40&&n<=240){setBpm(n);live.current?.stop();live.current=null;}}}/></label>
 <details><summary>Commande vocale (facultative)</summary><p>La reconnaissance standard du navigateur peut utiliser Internet et transmettre le micro à son service. Le son du micro n’entre jamais dans le mixage.</p><button className={voice?"active":""} onClick={toggleVoice}>{voice||voiceStarting?"Couper le micro":"Activer la voix"}</button><p>{phrases.join(" · ")}</p><label>Respiration MIDI : {gap} ms<input type="range" min="0" max="600" step="20" value={gap} onChange={e=>setGap(+e.target.value)}/></label><label>Seuil de vélocité : {threshold}<input type="range" min="0" max="127" value={threshold} onChange={e=>setThreshold(+e.target.value)}/></label></details>
 {advancedMode&&<details open={advanced} onToggle={e=>setAdvanced(e.currentTarget.open)}><summary>Scénarios et déclencheurs avancés (facultatif)</summary><TriggerWorkshop rules={rules} change={changeRules} score={score} peaks={wave} importScore={f=>void importAudio(f)} removeScore={()=>void removeAudio()} updateScore={m=>void updateAudio(m)} disabled={!idle} armed={armed} arm={arm} learn={learn} cancelLearn={cancelLearn}/></details>}
 <button disabled={!idle} onClick={()=>download(new Blob([JSON.stringify({tracks,bpm,fxConfig},null,2)],{type:"application/json"}),"Pianow.json")}>Sauvegarder le projet</button><a href="?legacy=1">Diagnostic audio USB</a></section>}
 {advancedMode&&<section className="voice-attention"><div className={"orb "+(voice&&attention&&!settings?"awake":"")} aria-hidden="true"/><div><h2>{voiceStarting?"Connexion…":voice?(settings?"Micro actif · configuration":attention?"Je t’écoute":"Je t’écoute dans les respirations"):"Commande vocale"}</h2><p>{lastCommand?"Dernière : "+lastCommand:"Joue. Parle. Improvise."}</p></div><button className={voice?"active":""} onClick={toggleVoice}>{voice||voiceStarting?"Couper le micro":"Activer la voix"}</button><p className="voice-privacy">Reconnaissance du navigateur : Internet peut être nécessaire. Le micro n’est jamais enregistré dans le projet ou le WAV.</p><details className="voice-help"><summary>Que puis-je dire ?</summary><p>{phrases.join(" · ")}</p><p>Par exemple : « Coupe le delay », « Reverb 80 », « Plus de reverb ».</p></details></section>}
 <section className="voice-tracks"><div className="section-head"><h2>Pistes</h2><span className={mode==="record"?"record-time":""}>{mode==="record"?"REC · ":mode==="play"?"LECTURE · ":""}{elapsed.toFixed(1)} s</span><button disabled={!idle} onClick={add}>+ Piste</button></div>{tracks.map(t=><article key={t.id} className={selected===t.id?"chosen":""}><div className="track-top"><button disabled={!idle} onClick={()=>setSelected(t.id)}>{t.name}</button><span>{t.duration.toFixed(1)} s</span><button disabled={!idle} aria-label={"Silence "+t.name} onClick={()=>setTracks(ts=>ts.map(x=>x.id===t.id?{...x,muted:!x.muted}:x))}>{t.muted?"Muet":"Son"}</button><button disabled={!idle} aria-label={"Dupliquer "+t.name} onClick={()=>{const c={...t,id:crypto.randomUUID(),name:t.name+" copie",events:[...t.events]};setTracks(ts=>[...ts,c]);setSelected(c.id);}}>⧉</button><button disabled={!idle||tracks.length===1} aria-label={"Supprimer "+t.name} onClick={()=>{if(!confirm("Supprimer "+t.name+" ?"))return;const next=tracks.filter(x=>x.id!==t.id);setTracks(next);if(selected===t.id)setSelected(next[0].id);}}>×</button></div><div className="lane">{mode!=="idle"&&<span className="playhead" style={{left:Math.min(100,elapsed/duration*100)+"%"}}/>}<div className={"clip "+(mode==="record"&&selected===t.id?"recording-clip":"")} style={{width:Math.min(100,100*(mode==="record"&&selected===t.id?elapsed:t.duration)/duration)+"%"}}>{(mode==="record"&&selected===t.id?(rec.current?.events||[]):t.events).filter(e=>"midi"in e&&((e.midi[0]&240)===144)&&e.midi[2]>0).slice(0,200).map((e,i)=><i key={i} style={{left:(e.t/Math.max(.001,mode==="record"&&selected===t.id?elapsed:t.duration)*100)+"%"}}/>)}</div></div><input aria-label={"Volume "+t.name} disabled={!idle} type="range" min="0" max="1" step=".05" value={t.volume} onChange={e=>{const v=+e.target.value;setTracks(ts=>ts.map(x=>x.id===t.id?{...x,volume:v}:x));}}/></article>)}</section>
 <section className="fx-bank" aria-label="Effets du piano"><div className="section-head"><h2>FX</h2><span>Jeu / prise active</span><button className="plain-button" disabled={!keys.some(k=>fx[k]>0)} onClick={()=>{for(const k of keys)apply(k,0);}}>Naturel</button></div><div className="voice-effects">{keys.map(k=><article key={k}><button className={fx[k]>0?"active":""} onClick={()=>void ready().then(()=>apply(k,fxRef.current[k]?0:fxConfigRef.current[k].level))}>{k==="reverb"?"Reverb":k==="delay"?"Delay":"Glitch"}</button><small>{Math.round(fx[k]*100)} %</small><input aria-label={k+" intensité"} type="range" min="0" max="1" step=".05" value={fx[k]} onChange={e=>{const v=+e.target.value;void ready().then(()=>apply(k,v));}}/></article>)}</div></section>
 <section className="voice-transport"><button className="record" disabled={!idle} onClick={()=>{if(state.current.tracks.find(t=>t.id===state.current.selected)?.events.length){if(state.current.tracks.length>=32){setStatus("Limite de pistes atteinte.");return;}add();}void record();}}>● {mode==="record"?"En cours":"Enregistrer"}</button><button disabled={!idle||(!score&&!tracks.some(t=>t.events.length))} onClick={()=>void play()}>▶ Lire</button><button onClick={()=>stop()}>■ Stop</button><button disabled={!idle||busy||(!score?.include&&!tracks.some(t=>t.events.length))} onClick={()=>void exportWav()}>{busy?"Rendu…":"WAV"}</button>{advancedMode&&<button disabled={!idle} onClick={()=>download(new Blob([JSON.stringify({tracks,bpm,rules,score,fxConfig},null,2)],{type:"application/json"}),"Pianow.json")}>Projet</button>}</section><p role="status" className="voice-status">{status}{voice&&lastCommand?" · "+lastCommand:""}</p></main>;
}
