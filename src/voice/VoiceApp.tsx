import {useEffect,useRef,useState} from "react";
import {blankTrack,PianoBus,master,schedule,Lookahead,validMidi} from "./engine";
import type {Event,FX,Track} from "./engine";
import {encodeWav,download} from "../lib/wav";
import "./voice.css";
import {quietWindow} from "./commands";
import {VoiceLab,readProfile,saveProfile,trained,resolveMapping,addExample,isTransport} from "./voiceLab";
import type {VoiceProfile,VoiceEntry,Stage} from "./voiceLab";
import VoiceWorkshop from "./VoiceWorkshop";

const keys:FX[]=["reverb","delay","glitch"];
const initialFx={reverb:0,delay:0,glitch:0};
const store="mypianow-voice-v1";
const TAIL=4;
function load():{tracks:Track[];bpm:number}{try{const p=JSON.parse(localStorage.getItem(store)||"null");if(Array.isArray(p?.tracks)&&p.tracks.length&&Number.isFinite(p.bpm)&&p.bpm>=40&&p.bpm<=240&&p.tracks.every((t:Track)=>typeof t.id==="string"&&typeof t.name==="string"&&Array.isArray(t.events)&&Number.isFinite(t.duration)&&t.duration>=0&&Number.isFinite(t.volume)))return p;}catch{/* empty project */}return {tracks:[blankTrack("Piste 1")],bpm:100};}
export default function VoiceApp(){
 const [initial]=useState(load),[tracks,setTracks]=useState(initial.tracks),[bpm,setBpm]=useState(initial.bpm),[selected,setSelected]=useState(initial.tracks[0].id),[settings,setSettings]=useState(false);
 const [mode,setMode]=useState<"idle"|"record"|"play">("idle"),[status,setStatus]=useState("Prêt à jouer"),[fx,setFx]=useState(initialFx),[elapsed,setElapsed]=useState(0),[busy,setBusy]=useState(false);
 const [inputs,setInputs]=useState<MIDIInput[]>([]),[inputId,setInputId]=useState(""),[outputs,setOutputs]=useState<MediaDeviceInfo[]>([]),[sink,setSink]=useState("");
 const [training,setTraining]=useState(""),[voiceStarting,setVoiceStarting]=useState(false),[microphones,setMicrophones]=useState<MediaDeviceInfo[]>([]),[micId,setMicId]=useState("");
 const [voice,setVoice]=useState(false),[attention,setAttention]=useState(false),[threshold,setThreshold]=useState(35),[gap,setGap]=useState(180),[lastCommand,setLastCommand]=useState("");
 const audio=useRef<AudioContext|null>(null),output=useRef<AudioNode|null>(null),live=useRef<PianoBus|null>(null),playbacks=useRef<PianoBus[]>([]),access=useRef<MIDIAccess|null>(null),port=useRef<MIDIInput|null>(null);
 const rec=useRef<{id:string;start:number;events:Event[]}|null>(null),start=useRef(0),timer=useRef<number|undefined>(undefined);
 const schedulers=useRef<Lookahead[]>([]),schedulerTimer=useRef<number|undefined>(undefined),transition=useRef(false),voicePending=useRef(false),lastSpeech=useRef({text:"",at:-Infinity}),recentNotes=useRef<{time:number;velocity:number}[]>([]);
 const [profile,setProfile]=useState(readProfile);
 const profileRef=useRef(profile),settingsRef=useRef(settings),capturePending=useRef(false),voiceEpoch=useRef(0),dispatching=useRef(false);
 settingsRef.current=settings;
 const keyword=useRef<VoiceLab|null>(null),listening=useRef(false),fxRef=useRef(initialFx),state=useRef({tracks,bpm,selected,mode,threshold,gap,busy});
 state.current={tracks,bpm,selected,mode,threshold,gap,busy};
 useEffect(()=>{try{localStorage.setItem(store,JSON.stringify({tracks,bpm}));}catch{setStatus("Stockage local saturé : exporte ton projet.");}},[tracks,bpm]);
 useEffect(()=>{const id=window.setInterval(()=>{setAttention(canListen());if(rec.current||state.current.mode==="play")setElapsed(Math.max(0,(audio.current?.currentTime||0)-start.current));},80);return()=>{clearInterval(id);clearInterval(schedulerTimer.current);clearTimeout(timer.current);voiceEpoch.current++;listening.current=false;keyword.current?.stop();keyword.current=null;if(port.current)port.current.onmidimessage=null;if(access.current)access.current.onstatechange=null;live.current?.stop();playbacks.current.forEach(b=>b.stop());void audio.current?.close();};},[]);
 useEffect(()=>{const interrupt=()=>{if(document.visibilityState==="hidden"){stopVoice();if(rec.current||state.current.mode==="play"){stop();setStatus("Session interrompue : transport arrêté, prise sauvegardée.");}}};document.addEventListener("visibilitychange",interrupt);window.addEventListener("pagehide",interrupt);return()=>{document.removeEventListener("visibilitychange",interrupt);window.removeEventListener("pagehide",interrupt);};},[]);
 function canListen(){const now=performance.now();recentNotes.current=recentNotes.current.filter(n=>now-n.time<state.current.gap);return quietWindow(recentNotes.current,now,state.current.gap,state.current.threshold);}
 async function ready(){if(!audio.current){audio.current=new AudioContext({latencyHint:"interactive"});output.current=master(audio.current);}if(audio.current.state!=="running")await audio.current.resume();if(!live.current)live.current=new PianoBus(audio.current,output.current!,state.current.bpm,0.8);return audio.current;}
 function midi(data:number[]){const ctx=audio.current;if(!ctx||ctx.state!=="running"||!live.current||!validMidi(data))return;const t=ctx.currentTime;if((data[0]&240)===144&&data[2]>0){recentNotes.current.push({time:performance.now(),velocity:data[2]});if(recentNotes.current.length>256)recentNotes.current.shift();}live.current.midi(data,t);if(rec.current)rec.current.events.push({t:Math.max(0,t-rec.current.start),midi:data});}
 function selectMidi(id:string){if(port.current?.id===id&&port.current.state==="connected")return;if(port.current){port.current.onmidimessage=null;for(let ch=0;ch<16;ch++){midi([176+ch,64,0]);midi([176+ch,123,0]);}}const p=access.current?.inputs.get(id);port.current=p||null;setInputId(id);if(p)p.onmidimessage=e=>{if(e.data)midi(Array.from(e.data));};}
 async function connect(){if(state.current.mode!=="idle")return;try{await ready();if(access.current)access.current.onstatechange=null;if(!navigator.requestMIDIAccess)throw Error("Web MIDI indisponible");access.current=await navigator.requestMIDIAccess({sysex:false});const refresh=()=>{const list=Array.from(access.current!.inputs.values()).filter(p=>p.state==="connected");setInputs(list);if(!list.some(p=>p.id===port.current?.id))selectMidi(list[0]?.id||"");};access.current.onstatechange=refresh;refresh();setStatus("MIDI : "+access.current.inputs.size+" entrée(s)");}catch(e){setStatus(String(e));}}
 async function scan(){try{await ready();const devices=await navigator.mediaDevices.enumerateDevices();setOutputs(devices.filter(d=>d.kind==="audiooutput"));setMicrophones(devices.filter(d=>d.kind==="audioinput"));}catch(e){setStatus(String(e));}}
 async function route(id:string){try{const ctx=await ready() as AudioContext&{setSinkId?:(id:string)=>Promise<void>};if(!ctx.setSinkId)throw Error("Sortie audio gérée par Android / le navigateur.");await ctx.setSinkId(id);setSink(id);}catch(e){setStatus(String(e));}}
 function apply(key:FX,v:number){const ctx=audio.current;if(!ctx||!live.current)return;fxRef.current={...fxRef.current,[key]:v};setFx(fxRef.current);live.current.fx(key,v);if(rec.current)rec.current.events.push({t:Math.max(0,ctx.currentTime-rec.current.start),fx:key,value:v});}
 function changeProfile(p:VoiceProfile){profileRef.current=p;setProfile(p);try{saveProfile(p);}catch{setStatus("Profil vocal en mémoire : stockage local indisponible.");}}
 async function perform(entry:VoiceEntry){
  if(!listening.current||settingsRef.current||capturePending.current||dispatching.current||state.current.busy)return;
  const now=performance.now();if(lastSpeech.current.text===entry.id&&now-lastSpeech.current.at<650)return;
  lastSpeech.current={text:entry.id,at:now};
  const ctx=audio.current;if(!ctx||ctx.state!=="running"||!live.current)return;
  dispatching.current=true;
  const epoch=voiceEpoch.current;
  try{
   const next=resolveMapping(entry.mapping,fxRef.current),t=ctx.currentTime;
   for(const key of keys)if(next[key]!==fxRef.current[key]){
    live.current.fx(key,next[key],t);
    if(rec.current)rec.current.events.push({t:Math.max(0,t-rec.current.start),fx:key,value:next[key]});
   }
   fxRef.current=next;setFx(next);setLastCommand(entry.word);
   for(const action of entry.mapping){
    if(!isTransport(action.fx))continue;
    if(epoch!==voiceEpoch.current||!listening.current||settingsRef.current)break;
    switch(action.fx){
     case "stop":stop();break;
     case "record":
      if(state.current.mode!=="idle"){setStatus("Déjà en lecture ou en enregistrement.");break;}
      if(state.current.tracks.find(t=>t.id===state.current.selected)?.events.length){setStatus("Choisis une piste vide ou utilise Superposer.");break;}
      await record();break;
     case "play":
      if(state.current.mode==="idle"&&state.current.tracks.some(t=>t.events.length))await play();
      else setStatus("Lecture indisponible : transport occupé ou projet vide.");
      break;
     case "addTrack":
      if(state.current.mode==="idle")add();else setStatus("Arrête le transport avant d’ajouter une piste.");
      break;
     case "overdub":{
      const preserved={...fxRef.current};
      if(state.current.mode!=="idle")stop();
      if(state.current.tracks.length>=32){setStatus("Limite de 32 pistes atteinte.");break;}
      add();fxRef.current=preserved;setFx(preserved);
      await record();break;
     }
    }
   }
  }catch(e){setStatus(String(e));}finally{dispatching.current=false;}
 }
 function stopVoice(){voiceEpoch.current++;listening.current=false;keyword.current?.stop();keyword.current=null;voicePending.current=false;capturePending.current=false;setVoice(false);setVoiceStarting(false);setTraining("");}
 async function openVoice(){
  if(keyword.current&&listening.current)return keyword.current;
  if(voicePending.current)return null;
  const epoch=++voiceEpoch.current;voicePending.current=true;setVoiceStarting(true);setStatus("Ouverture du microphone local…");
  let instance:VoiceLab|undefined;
  try{
   const ctx=await ready();if(epoch!==voiceEpoch.current)return null;
   instance=new VoiceLab({context:ctx,deviceId:micId,profile:()=>profileRef.current,canListen:()=>!settingsRef.current&&!capturePending.current&&canListen(),onCommand:(entry)=>void perform(entry),onError:(message)=>{if(keyword.current===instance){stopVoice();setStatus(message);}}});
   keyword.current=instance;await instance.start();if(epoch!==voiceEpoch.current||keyword.current!==instance)return null;
   listening.current=true;setVoice(true);setStatus("Micro local actif.");
   void navigator.mediaDevices.enumerateDevices().then(devices=>setMicrophones(devices.filter(d=>d.kind==="audioinput"))).catch(()=>{});
   return instance;
  }catch(e){if(epoch===voiceEpoch.current){stopVoice();setStatus(String(e));}return null;}
  finally{if(epoch===voiceEpoch.current){voicePending.current=false;setVoiceStarting(false);}}
 }
 async function toggleVoice(){
  if(voicePending.current||listening.current){stopVoice();return;}
  if(!profileRef.current.entries.some(trained)){setSettings(true);setStatus("Entraîne au moins une commande dans l’atelier vocal.");return;}
  await openVoice();
 }
 async function capture(id:string,stage:Stage){
  if(capturePending.current||state.current.mode!=="idle")return;
  capturePending.current=true;
  const target=()=>profileRef.current.entries.find(e=>e.id===id);
  const number=()=>stage==="background"?profileRef.current.background.length:target()?.[stage].length??0;
  const total=stage==="quiet"?3:5;
  const label=()=>stage==="background"?"piano seul":'« '+(target()?.word||"")+' »';
  const prepare=()=>setTraining((stage==="quiet"?"Prépare-toi dans le silence…":stage==="playing"?"Commence à jouer…":"Joue sans parler…")+" "+label()+" · "+(number()+1)+"/"+total);
  prepare();
  const instance=await openVoice();
  if(!instance||keyword.current!==instance||!capturePending.current){capturePending.current=false;setTraining("");return;}
  const epoch=voiceEpoch.current;
  const finish=(message:string)=>{capturePending.current=false;setTraining("");setStatus(message);};
  function next(){
   if(epoch!==voiceEpoch.current||keyword.current!==instance||!capturePending.current)return;
   if(stage!=="background"&&!target()){finish("Commande introuvable.");return;}
   if(number()>=total){finish("Série terminée : "+total+"/"+total+" exemples.");return;}
   prepare();
   const ok=instance!.train(stage,()=>setTraining((stage==="background"?"Continue à jouer sans parler.":"MAINTENANT — prononce "+label())+" · "+(number()+1)+"/"+total),(frames)=>{
    if(epoch!==voiceEpoch.current||!capturePending.current)return;
    if(!frames){finish("Exemple insuffisant ou trop bruité. Relance la série : les exemples validés sont conservés.");return;}
    changeProfile(addExample(profileRef.current,id,stage,frames));
    if(number()>=total){finish("Série terminée : "+total+"/"+total+" exemples.");return;}
    setTraining("Exemple validé · "+number()+"/"+total+" — prépare le suivant.");
    window.setTimeout(next,950);
   });
   if(!ok)finish("Micro non prêt. Réessaie.");
  }
  next();
 }
 function playOthers(ctx:AudioContext,skip?:string){for(const t of state.current.tracks){if(t.id===skip||t.muted||!t.events.length)continue;const bus=new PianoBus(ctx,output.current!,state.current.bpm,t.volume);playbacks.current.push(bus);schedulers.current.push(new Lookahead(bus,t,start.current));}const tick=()=>{for(const scheduler of schedulers.current)scheduler.tick(ctx.currentTime);};tick();clearInterval(schedulerTimer.current);schedulerTimer.current=window.setInterval(tick,25);}
 function stop(){state.current.mode="idle";clearInterval(schedulerTimer.current);schedulers.current=[];clearTimeout(timer.current);const ctx=audio.current;if(rec.current&&ctx){const r=rec.current,d=Math.max(0,ctx.currentTime-r.start);const events=[...r.events];for(let ch=0;ch<16;ch++){events.push({t:d,midi:[176+ch,64,0]},{t:d,midi:[176+ch,123,0]});}const next=state.current.tracks.map(t=>t.id===r.id?{...t,events,duration:d}:t);state.current.tracks=next;rec.current=null;setTracks(next);try{localStorage.setItem(store,JSON.stringify({tracks:next,bpm:state.current.bpm}));}catch{setStatus("Prise conservée en mémoire : exporte le projet.");}}playbacks.current.forEach(b=>b.stop());playbacks.current=[];live.current?.stop();live.current=null;fxRef.current={...initialFx};setFx(fxRef.current);setMode("idle");setElapsed(0);if(ctx&&output.current&&ctx.state==="running"&&document.visibilityState!=="hidden")live.current=new PianoBus(ctx,output.current,state.current.bpm,.8);}
 async function record(){if(transition.current||state.current.mode!=="idle")return;transition.current=true;try{const ctx=await ready();const t=state.current.tracks.find(t=>t.id===state.current.selected);if(!t||t.events.length)throw Error("Choisis une piste vide pour superposer sans effacer.");live.current?.stop();live.current=new PianoBus(ctx,output.current!,state.current.bpm,t.volume);start.current=ctx.currentTime;rec.current={id:t.id,start:start.current,events:[]};for(const k of keys){live.current.fx(k,fxRef.current[k],start.current);rec.current.events.push({t:0,fx:k,value:fxRef.current[k]});}playOthers(ctx,t.id);state.current.mode="record";setMode("record");setStatus("Enregistrement MIDI + gestes sonores");}catch(e){stop();setStatus(String(e));}finally{transition.current=false;}}
 async function play(){if(transition.current||state.current.mode!=="idle")return;transition.current=true;try{const ctx=await ready();start.current=ctx.currentTime+.05;playOthers(ctx);state.current.mode="play";setMode("play");const duration=Math.max(0,...state.current.tracks.map(t=>t.duration));timer.current=window.setTimeout(stop,(duration+TAIL+.05)*1000);}catch(e){stop();setStatus(String(e));}finally{transition.current=false;}}
 async function exportWav(){if(state.current.busy)return;state.current.busy=true;setBusy(true);try{const duration=Math.max(0,...tracks.map(t=>t.duration));if(!duration)throw Error("Enregistre une première piste.");if(duration>180)throw Error("Export mobile limité à 3 minutes pour protéger la mémoire.");const rate=44100,ctx=new OfflineAudioContext(2,Math.ceil((duration+TAIL)*rate),rate),out=master(ctx);for(const t of tracks)if(!t.muted){const bus=new PianoBus(ctx,out,bpm,t.volume);schedule(bus,t,0);}const rendered=await ctx.startRendering();download(await encodeWav({rate,channels:[rendered.getChannelData(0),rendered.getChannelData(1)]}),"Pianow.wav");setStatus("WAV exporté, sans voix.");}catch(e){setStatus(String(e));}finally{state.current.busy=false;setBusy(false);}}
 function add(){if(state.current.tracks.length>=32){setStatus("Limite de 32 pistes atteinte.");return;}const t=blankTrack("Piste "+(state.current.tracks.length+1)),next=[...state.current.tracks,t];state.current.tracks=next;state.current.selected=t.id;setTracks(next);setSelected(t.id);}
 const idle=mode==="idle"&&!busy&&!training&&!voiceStarting,duration=Math.max(1,...tracks.map(t=>t.duration),elapsed);
 return <main className="voice-studio"><header><div><small>STUDIO MAINS LIBRES · LOCAL</small><h1>Pianow <i>•°</i></h1><p>Les mains composent. La voix orchestre.</p></div><button aria-label="Configuration USB audio et MIDI" className="gear" onClick={()=>{if(settings&&capturePending.current)stopVoice();settingsRef.current=!settings;setSettings(!settings);}}>⚙</button></header>
 {settings&&<section className="voice-settings"><h2>Connexions</h2><button onClick={()=>void connect()}>Connecter USB MIDI</button><select value={inputId} onChange={e=>selectMidi(e.target.value)}><option value="">Entrée MIDI</option>{inputs.map(p=><option key={p.id} value={p.id}>{p.name||p.id}</option>)}</select><button onClick={()=>void scan()}>Détecter sorties audio et micros</button><select value={sink} onChange={e=>void route(e.target.value)}><option value="">Sortie système</option>{outputs.filter(p=>p.deviceId).map(p=><option key={p.deviceId} value={p.deviceId}>{p.label||p.deviceId}</option>)}</select><label>Micro des commandes<select value={micId} disabled={voice||voiceStarting} onChange={e=>setMicId(e.target.value)}><option value="">Micro système</option>{microphones.filter(m=>m.deviceId).map(m=><option key={m.deviceId} value={m.deviceId}>{m.label||"Micro "+m.deviceId.slice(0,6)}</option>)}</select></label><p>Choisis le micro du téléphone, pas l’entrée audio du piano. Aucun retour micro.</p><VoiceWorkshop profile={profile} change={changeProfile} training={training} disabled={mode!=="idle"||busy||voiceStarting} capture={(id,stage)=>void capture(id,stage)} cancel={stopVoice}/><label>Seuil MIDI relatif : {threshold}<input type="range" min="0" max="127" value={threshold} onChange={e=>setThreshold(+e.target.value)}/></label><label>Respiration : {gap} ms<input type="range" min="0" max="600" step="20" value={gap} onChange={e=>setGap(+e.target.value)}/></label><label>Tempo (fixé avant la prise)<input type="number" min="40" max="240" value={bpm} disabled={!idle||tracks.some(t=>t.events.length>0)} onChange={e=>{const n=+e.target.value;if(n>=40&&n<=240){setBpm(n);live.current?.stop();live.current=null;}}}/></label><a href="?legacy=1">Ouvrir l'ancien studio</a></section>}
 <section className="voice-attention"><div className={"orb "+(voice&&attention&&!settings?"awake":"")} aria-hidden="true"/><div><h2>{voiceStarting?"Ouverture du micro":training?"Apprendre ma voix":voice?(settings?"Micro · atelier":attention?"Je t’écoute":"Je t’écoute dans les respirations"):"Commande vocale"}</h2><p>{training|| (lastCommand?"Dernière : "+lastCommand:profile.entries.filter(trained).map(e=>e.word).join(" · ")||"Configure tes mots dans la roue dentée")}</p></div><button className={voice?"active":""} onClick={()=>void toggleVoice()}>{voice||voiceStarting?"Couper le micro":"Activer la voix"}</button></section>
 <section className="voice-effects">{keys.map(k=><article key={k}><button className={fx[k]>0?"active":""} onClick={()=>void ready().then(()=>apply(k,fxRef.current[k]?0:.65))}>{k==="reverb"?"Reverb":k==="delay"?"Delay":"Glitch"}</button><small>{k==="reverb"?"Espace":k==="delay"?"Temps":"Rythme"}</small><input aria-label={k+" intensité"} type="range" min="0" max="1" step=".05" value={fx[k]} onChange={e=>{const v=+e.target.value;void ready().then(()=>apply(k,v));}}/></article>)}</section>
 <section className="voice-tracks"><div className="section-head"><h2>Pistes</h2><span>{elapsed.toFixed(1)} s · {bpm} BPM</span><button disabled={!idle} onClick={add}>+ Piste</button></div>{tracks.map(t=><article key={t.id} className={selected===t.id?"chosen":""}><div className="track-top"><button disabled={!idle} onClick={()=>setSelected(t.id)}>{t.name}</button><span>{t.duration.toFixed(1)} s</span><button disabled={!idle} aria-label={"Silence "+t.name} onClick={()=>setTracks(ts=>ts.map(x=>x.id===t.id?{...x,muted:!x.muted}:x))}>{t.muted?"Muet":"Son"}</button><button disabled={!idle} aria-label={"Dupliquer "+t.name} onClick={()=>{const c={...t,id:crypto.randomUUID(),name:t.name+" copie",events:[...t.events]};setTracks(ts=>[...ts,c]);setSelected(c.id);}}>⧉</button><button disabled={!idle||tracks.length===1} aria-label={"Supprimer "+t.name} onClick={()=>{if(!confirm("Supprimer "+t.name+" ?"))return;const next=tracks.filter(x=>x.id!==t.id);setTracks(next);if(selected===t.id)setSelected(next[0].id);}}>×</button></div><div className="lane"><div className="clip" style={{width:Math.min(100,100*(mode==="record"&&selected===t.id?elapsed:t.duration)/duration)+"%"}}>{t.events.filter(e=>"midi"in e&&((e.midi[0]&240)===144)&&e.midi[2]>0).slice(0,200).map((e,i)=><i key={i} style={{left:(e.t/Math.max(.001,t.duration)*100)+"%"}}/>)}</div></div><input aria-label={"Volume "+t.name} disabled={!idle} type="range" min="0" max="1" step=".05" value={t.volume} onChange={e=>{const v=+e.target.value;setTracks(ts=>ts.map(x=>x.id===t.id?{...x,volume:v}:x));}}/></article>)}</section>
 <section className="voice-transport"><button disabled={!idle} onClick={()=>void ready().then(()=>setStatus("Audio prêt · tampon "+Math.round((audio.current?.baseLatency||0)*1000)+" ms (hors matériel)"))}>Audio</button><button className="record" disabled={!idle||!!tracks.find(t=>t.id===selected)?.events.length} onClick={()=>void record()}>● Enregistrer</button><button disabled={!idle||!tracks.some(t=>t.events.length)} onClick={()=>void play()}>▶ Lire</button><button onClick={stop}>■ Stop</button><button disabled={!idle||busy||!tracks.some(t=>t.events.length)} onClick={()=>void exportWav()}>{busy?"Rendu…":"WAV"}</button><button disabled={!idle} onClick={()=>download(new Blob([JSON.stringify({tracks,bpm},null,2)],{type:"application/json"}),"Pianow.json")}>Projet</button></section><p role="status" className="voice-status">{status}</p></main>;
}
