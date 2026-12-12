import {useEffect,useRef,useState} from "react";
import {banks,saveBank,loadMaterial,slots,sampleId,keys,getSample,selectSlot,putSample,deleteBank,newBank,scanNote,wait,assertActive,forgeSample,recipeNames,TwinPlayer} from "./twinEngine";
import type {TwinBank,TwinRecipe,TwinSample} from "./twinEngine";
import {makeGrainMaterial,prepareGrains} from "./twinGrains";
import type {GrainMaterial} from "./twinGrains";
import {beginRecording,appendRecording,endRecording,recordingWav,checkStorage} from "./recordingStore";
import type {Recording} from "./recordingStore";
import {captureLock} from "../engine/audio/devices";
import {download} from "../lib/wav";
import "./twin.css";

type Tab="scan"|"forge"|"play";
type Quality="test"|"express"|"full";
type Job="scan"|"forge"|"load"|"connect"|"preview";
type Progress={done:number;total:number;label:string};
type Take={meta:Recording;queue:Promise<void>;pending:number;failed:boolean;release:()=>void;id:string;timer?:ReturnType<typeof setTimeout>;closing:boolean};
type ContextWithSink=AudioContext&{setSinkId?:(id:string)=>Promise<void>};
const errorText=(e:unknown)=>e instanceof Error?e.message:String(e);
const noteLabel=(n:number)=>["Do","Do♯","Ré","Ré♯","Mi","Fa","Fa♯","Sol","Sol♯","La","La♯","Si"][n%12]+(Math.floor(n/12)-1);
const defaultProgress={done:0,total:0,label:""};
const randomPatina=()=>crypto.getRandomValues(new Uint32Array(1))[0];
function preferred<T extends {id:string;name?:string|null}>(ports:T[],id:string){return ports.find(p=>p.id===id)?.id||ports.find(p=>/yamaha|clavinova|roland|kawai|casio|piano|usb/i.test(p.name||""))?.id|| (ports.length===1?ports[0].id:"");}

export default function TwinStudio({onClose,initialTab="scan"}:{onClose:()=>void;initialTab?:Tab}){
 const [tab,setTab]=useState<Tab>(initialTab),[items,setItems]=useState<TwinBank[]>([]),[counts,setCounts]=useState<Record<string,number>>({}),[selected,setSelected]=useState(""),[name,setName]=useState("Mon piano"),[quality,setQuality]=useState<Quality>("test"),[channel,setChannel]=useState(1);
 const [previewNote,setPreviewNote]=useState(60),[previewVelocity,setPreviewVelocity]=useState(76),[previewSustain,setPreviewSustain]=useState(false),[scanSeconds,setScanSeconds]=useState(2),[scanFx,setScanFx]=useState<TwinRecipe|"none">("none"),[scanAmount,setScanAmount]=useState(85),[previewSample,setPreviewSample]=useState<TwinSample|null>(null),[previewLevel,setPreviewLevel]=useState<number|null>(null),[previewApproved,setPreviewApproved]=useState(""),[patinaSeed,setPatinaSeed]=useState(randomPatina),[forgePatinaSeed,setForgePatinaSeed]=useState(randomPatina);
 const [material,setMaterial]=useState<GrainMaterial|null>(null),[grainSize,setGrainSize]=useState(55),[density,setDensity]=useState(6);
 const [ins,setIns]=useState<MIDIInput[]>([]),[outs,setOuts]=useState<MIDIOutput[]>([]),[midiIn,setMidiIn]=useState(""),[midiOut,setMidiOut]=useState(""),[audioInputs,setAudioInputs]=useState<MediaDeviceInfo[]>([]),[audioOutputs,setAudioOutputs]=useState<MediaDeviceInfo[]>([]),[audioIn,setAudioIn]=useState(""),[sink,setSink]=useState("");
 const [recipe,setRecipe]=useState<TwinRecipe>("felt"),[amount,setAmount]=useState(75),[derivedName,setDerivedName]=useState(""),[job,setJob]=useState<Job|null>(null),[progress,setProgress]=useState<Progress>(defaultProgress),[status,setStatus]=useState("Choisis un instrument ou crée ta première banque."),[confirmed,setConfirmed]=useState(false),[outputTested,setOutputTested]=useState(false),[calibrated,setCalibrated]=useState(""),[localOff,setLocalOff]=useState(false),[playing,setPlaying]=useState(false),[recording,setRecording]=useState(false),[volume,setVolume]=useState(65),[lastTake,setLastTake]=useState<Recording|null>(null),[peak,setPeak]=useState(0);
 const ctx=useRef<ContextWithSink|null>(null),access=useRef<MIDIAccess|null>(null),portIn=useRef<MIDIInput|null>(null),portOut=useRef<MIDIOutput|null>(null),mic=useRef<MediaStream|null>(null),player=useRef<TwinPlayer|null>(null),master=useRef<AudioWorkletNode|null>(null),gain=useRef<GainNode|null>(null),silence=useRef<ConstantSourceNode|null>(null),take=useRef<Take|null>(null),abort=useRef<AbortController|null>(null),alive=useRef(true),operation=useRef(false),playRef=useRef(false),recordStarting=useRef(false),generation=useRef(0),finishPromise=useRef<Promise<void>|null>(null),volumeRef=useRef(volume);
 const calibrationKey=[midiOut,audioIn,channel,previewNote,previewVelocity,previewSustain,scanSeconds].join("|"),approvalKey=[calibrationKey,scanFx,scanAmount,scanFx==="patina"||scanFx==="grains"?patinaSeed:0,scanFx==="grains"?[material?.id,grainSize,density].join(":"):""].join("|"),current=items.find(b=>b.id===selected),complete=(b:TwinBank)=>counts[b.id]===slots(b).length,completeBanks=items.filter(complete);
 async function refresh(prefer?:string){const list=await banks(),pairs=await Promise.all(list.map(async b=>[b.id,(await keys(b.id)).size] as const));if(!alive.current)return;setItems(list);setCounts(Object.fromEntries(pairs));setSelected(old=>prefer&&list.some(b=>b.id===prefer)?prefer:list.some(b=>b.id===old)?old:list[0]?.id||"");}
 function notice(message:string){if(alive.current)setStatus(message);}
 async function ready(){let a=ctx.current;if(!a||a.state==="closed"){a=new AudioContext({latencyHint:"interactive"}) as ContextWithSink;ctx.current=a;}if(a.state!=="running")await a.resume();if(a.state!=="running")throw Error("Audio suspendu. Réessaie depuis Chrome.");return a;}
 async function applySink(a:ContextWithSink){if(a.setSinkId)await a.setSinkId(sink);if(a!==ctx.current||!alive.current)throw Error("Sortie audio interrompue.");}
 function updatePorts(a:MIDIAccess){const i=[...a.inputs.values()].filter(p=>p.state==="connected"),o=[...a.outputs.values()].filter(p=>p.state==="connected");if(!alive.current)return;setIns(i);setOuts(o);setMidiIn(old=>preferred(i,old));setMidiOut(old=>preferred(o,old));if(portIn.current&&portIn.current.state!=="connected"||portOut.current&&portOut.current.state!=="connected"){abort.current?.abort();stopPlay("Connexion MIDI interrompue. Rétablis Local Control ON si nécessaire.");}}
 async function discoverAudio(authorize:boolean){if(!navigator.mediaDevices)throw Error("Audio USB indisponible sur ce navigateur.");if(authorize){const s=await navigator.mediaDevices.getUserMedia({audio:true});s.getTracks().forEach(t=>t.stop());}const all=await navigator.mediaDevices.enumerateDevices();if(!alive.current)return;const inputs=all.filter(d=>d.kind==="audioinput"&&d.deviceId&&d.deviceId!=="default"&&d.deviceId!=="communications");setAudioInputs(inputs);setAudioOutputs(all.filter(d=>d.kind==="audiooutput"&&d.deviceId&&d.deviceId!=="default"&&d.deviceId!=="communications"));setAudioIn(old=>inputs.some(d=>d.deviceId===old)?old:inputs.find(d=>/yamaha|clavinova|roland|kawai|casio|piano|usb/i.test(d.label))?.deviceId||"");}
 async function connect(){if(operation.current||playRef.current)return;setCalibrated("");operation.current=true;setJob("connect");try{if(!navigator.requestMIDIAccess)throw Error("Web MIDI absent : utilise Chrome ou Edge.");const a=await navigator.requestMIDIAccess({sysex:false});if(!alive.current)return;access.current=a;a.onstatechange=()=>updatePorts(a);updatePorts(a);await discoverAudio(false).catch(()=>{});notice("Sélectionne les ports MIDI. Pour scanner, autorise aussi l’entrée audio.");}catch(e){notice(errorText(e));}finally{operation.current=false;if(alive.current)setJob(null);}}
 async function authorize(){if(operation.current||playRef.current)return;setCalibrated("");operation.current=true;setJob("connect");try{await discoverAudio(true);notice("Choisis explicitement l’entrée USB de ton piano, pas le microphone du téléphone.");}catch(e){notice(errorText(e));}finally{operation.current=false;if(alive.current)setJob(null);}}
 async function run(kind:Job,task:(signal:AbortSignal)=>Promise<void>){if(operation.current||playRef.current||take.current)return;operation.current=true;const ac=new AbortController();abort.current=ac;setJob(kind);setProgress(defaultProgress);let lock:WakeLockSentinel|undefined;try{if((kind==="scan"||kind==="forge")&&navigator.wakeLock){void navigator.wakeLock.request("screen").then(l=>{if(abort.current===ac&&!ac.signal.aborted)lock=l;else void l.release();}).catch(()=>{});}await task(ac.signal);}catch(e){notice(errorText(e));}finally{if(abort.current===ac)abort.current=null;operation.current=false;void lock?.release().catch(()=>{});if(alive.current){setJob(null);await refresh().catch(e=>notice(errorText(e)));}}}
 async function calibrate(){
  const out=access.current?.outputs.get(midiOut);if(!out||!audioIn){notice("Sélectionne la sortie MIDI et l’entrée audio.");return;}
  if(!confirm("Morpho va jouer "+noteLabel(previewNote)+". Relâche les touches et les pédales. Vérifie que le timbre entendu est celui que tu veux échantillonner."))return;
  setCalibrated("");setPreviewSample(null);setPreviewLevel(null);setPreviewApproved("");await run("preview",async signal=>{
   const a=await ready();assertActive(signal);const unlock=await captureLock();let input:MediaStreamAudioSourceNode|undefined;let stream:MediaStream|undefined;
   try{await out.open();portOut.current=out;assertActive(signal);await a.audioWorklet.addModule(import.meta.env.BASE_URL+"morpho-loop-capture.worklet.js");
    stream=await navigator.mediaDevices.getUserMedia({audio:{deviceId:{exact:audioIn},echoCancellation:false,noiseSuppression:false,autoGainControl:false,channelCount:{ideal:2}}});mic.current=stream;assertActive(signal);const track=stream.getAudioTracks()[0];if(!track)throw Error("Entrée audio absente.");track.onended=()=>abort.current?.abort();input=a.createMediaStreamSource(stream);
    setProgress({done:0,total:1,label:"Capture de "+noteLabel(previewNote)});const b={...newBank("Test","test","",channel),seconds:scanSeconds},sample=await scanNote(a,input,out,b,{note:previewNote,velocity:previewVelocity,sustain:previewSustain},signal);assertActive(signal);
    let p=0;for(const x of sample.pcm)p=Math.max(p,Math.abs(x)/32768);
    setPreviewSample(sample);setPreviewLevel(20*Math.log10(p));setCalibrated(calibrationKey);setProgress({done:1,total:1,label:"Signal détecté"});notice("Capture réussie. Écoute l’original puis sa transformation. Tu peux modifier l’effet sans rejouer la note.");
   }finally{input?.disconnect();stream?.getTracks().forEach(t=>{t.onended=null;t.stop();});if(mic.current===stream)mic.current=null;portOut.current=null;unlock();}
  });
 }
 async function importMatter(file?:File){
  if(!file)return;
  if(file.size>32*1024*1024){notice("Fichier trop volumineux. Choisis un extrait de 30 secondes maximum.");return;}
  await run("preview",async signal=>{const decoder=new OfflineAudioContext(2,1,24000),audio=await decoder.decodeAudioData(await file.arrayBuffer());assertActive(signal);
   const m=makeGrainMaterial(audio,file.name);const pool=prepareGrains(m,grainSize);setMaterial(m);setPreviewApproved("");notice(m.name+" · "+pool.starts.length+" découpes audibles disponibles. Écoute maintenant la patine.");
  });
 }
 async function bankMatter(b:TwinBank,existing?:TwinBank){
  if(b.recipe!=="grains")return undefined;
  const m=existing?await loadMaterial(b.id):material;if(!m)throw Error("Importe d’abord un extrait audio de matière.");return m;
 }
 async function playPcm(s:Pick<TwinSample,"pcm"|"rate">,signal:AbortSignal){
  const a=await ready();assertActive(signal);await applySink(a);assertActive(signal);
  const b=a.createBuffer(2,s.pcm.length/2,s.rate);for(let c=0;c<2;c++){const ch=b.getChannelData(c);for(let i=0;i<ch.length;i++)ch[i]=s.pcm[i*2+c]/32768;}
  const source=a.createBufferSource(),g=a.createGain();source.buffer=b;g.gain.value=.65;source.connect(g).connect(a.destination);
  const stop=()=>{try{source.stop();}catch{}source.disconnect();g.disconnect();};
  signal.addEventListener("abort",stop,{once:true});try{assertActive(signal);source.start();await wait(Math.ceil(b.duration*1000)+80,signal);assertActive(signal);}finally{signal.removeEventListener("abort",stop);stop();}
 }
 function previewPcm(processed:boolean){
  if(!previewSample||calibrated!==calibrationKey)return null;
  if(!processed||scanFx==="none")return previewSample;
  const pool=scanFx==="grains"&&material?prepareGrains(material,grainSize):undefined;
  return forgeSample(previewSample,"preview",scanFx,scanAmount/100,patinaSeed,pool,density);
 }
 async function audition(processed:boolean){
  await run("preview",async signal=>{const a=await ready();assertActive(signal);if(a.state!=="running")throw Error("Audio suspendu.");const sample=previewPcm(processed);if(!sample)return;
   notice(processed&&scanFx!=="none"?"Écoute · "+recipeNames[scanFx]+" à "+scanAmount+" %":"Écoute · capture originale");await playPcm(sample,signal);if(processed||scanFx==="none")setPreviewApproved(approvalKey);
  });
 }
 async function auditionForge(processed:boolean){
  if(!current||!complete(current))return;
  await run("preview",async signal=>{await ready();assertActive(signal);const slot=selectSlot(current,60,76,false),sample=await getSample(current.id,slot);assertActive(signal);
   const pool=processed&&recipe==="grains"&&material?prepareGrains(material,grainSize):undefined;
   const result=processed?forgeSample(sample,"preview",recipe,amount/100,forgePatinaSeed,pool,density):sample;
   notice("Écoute · "+(processed?recipeNames[recipe]:"Original")+" · "+noteLabel(slot.note));await playPcm(result,signal);
  });
 }
 function exportPreview(){
  let s:TwinSample|null;try{s=previewPcm(true);}catch(e){notice(errorText(e));return;}if(!s)return;const bytes=s.pcm.length*2,buffer=new ArrayBuffer(44+bytes),v=new DataView(buffer);
  const label=(at:number,x:string)=>{for(let i=0;i<x.length;i++)v.setUint8(at+i,x.charCodeAt(i));};
  label(0,"RIFF");v.setUint32(4,36+bytes,true);label(8,"WAVE");label(12,"fmt ");v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,2,true);v.setUint32(24,s.rate,true);v.setUint32(28,s.rate*4,true);v.setUint16(32,4,true);v.setUint16(34,16,true);label(36,"data");v.setUint32(40,bytes,true);for(let i=0;i<s.pcm.length;i++)v.setInt16(44+i*2,s.pcm[i],true);
  download(new Blob([buffer],{type:"audio/wav"}),"Twin-"+s.note+"-"+scanFx+".wav");
 }
 async function scan(existing?:TwinBank){
  if(!midiOut||!audioIn||calibrated!==calibrationKey||(!existing&&previewApproved!==approvalKey)){notice("Capture et écoute d’abord le résultat de la préécoute.");return;}
  const out=access.current?.outputs.get(midiOut);if(!out){notice("Connecte d’abord le MIDI.");return;}
  const source=(out.name||out.id)+" · "+(audioInputs.find(x=>x.deviceId===audioIn)?.label||audioIn);
  if(existing&&(existing.source!==source||existing.channel!==channel)){notice("Rebranche le même instrument, la même entrée audio et choisis le canal "+existing.channel+" pour reprendre le scan.");return;}
  const b: TwinBank=existing||{...newBank(name,quality,source,channel),seconds:scanSeconds,...(scanFx==="none"?{}:{recipe:scanFx,amount:scanAmount/100,patinaSeed:scanFx==="patina"||scanFx==="grains"?patinaSeed:undefined,materialName:scanFx==="grains"?material?.name:undefined,grainMs:scanFx==="grains"?grainSize:undefined,grainDensity:scanFx==="grains"?density:undefined})};
  if(!confirm("Le piano va jouer seul. Choisis le timbre voulu, vérifie le canal MIDI de réception, relâche les touches et les pédales. Ne joue pas pendant le scan. "+(existing?"Reprends avec exactement le même timbre et niveau.":"L’audio capturé reste sur cet appareil.")+" "+(b.recipe?"Transformation intégrée : "+recipeNames[b.recipe]+" · "+Math.round((b.amount??.75)*100)+" %. ":"")+"Continuer ?"))return;
  await run("scan",async signal=>{
   const a=await ready();assertActive(signal);const unlock=await captureLock();let input:MediaStreamAudioSourceNode|undefined;let stream:MediaStream|undefined;
   try{const m=await bankMatter(b,existing),pool=m?prepareGrains(m,b.grainMs??55):undefined;await out.open();portOut.current=out;assertActive(signal);await a.audioWorklet.addModule(import.meta.env.BASE_URL+"morpho-loop-capture.worklet.js");
    const present=await keys(b.id),plan=slots(b),remaining=plan.filter(s=>!present.has(sampleId(b.id,s))),quota=await navigator.storage?.estimate?.();const required=remaining.length*b.seconds*a.sampleRate*4+(m?.pcm.byteLength||0);
    if(quota?.quota!==undefined&&quota.usage!==undefined&&quota.quota-quota.usage<required*1.1)throw Error("Espace local insuffisant : environ "+Math.ceil(required/1048576)+" Mo nécessaires.");
    stream=await navigator.mediaDevices.getUserMedia({audio:{deviceId:{exact:audioIn},echoCancellation:false,noiseSuppression:false,autoGainControl:false,channelCount:{ideal:2}}});mic.current=stream;assertActive(signal);
    const track=stream.getAudioTracks()[0];if(!track)throw Error("Entrée audio absente.");track.onended=()=>abort.current?.abort();input=a.createMediaStreamSource(stream);await saveBank(b,m);await refresh(b.id);void navigator.storage?.persist?.().catch(()=>{});
    let done=present.size;for(const slot of remaining){assertActive(signal);setProgress({done,total:plan.length,label:noteLabel(slot.note)+" · vélocité "+slot.velocity+(slot.sustain?" · sustain":" · normal")});
     const s=await scanNote(a,input,out,b,slot,signal);assertActive(signal);await putSample(b.recipe?forgeSample(s,b.id,b.recipe,b.amount??.75,b.patinaSeed,pool,b.grainDensity):s);done++;setCounts(prev=>({...prev,[b.id]:done}));setProgress({done,total:plan.length,label:"Note conservée"});if(done<plan.length)await wait(500,signal);
    }notice("Instrument créé : "+b.name+". Tu peux le jouer ou le métamorphoser.");setTab("forge");setSelected(b.id);
   }finally{input?.disconnect();stream?.getTracks().forEach(t=>{t.onended=null;t.stop();});if(mic.current===stream)mic.current=null;portOut.current=null;unlock();}
  });
 }
 async function forge(existing?:TwinBank){
  const original=existing?items.find(b=>b.id===existing.parent):current;if(!original||!complete(original)){notice("Choisis une banque originale complète.");return;}
  const b=existing||{...original,id:crypto.randomUUID(),name:derivedName.trim().slice(0,70)||recipeNames[recipe],created:Date.now(),recipe,amount:amount/100,parent:original.id,patinaSeed:recipe==="patina"||recipe==="grains"?forgePatinaSeed:undefined,materialName:recipe==="grains"?material?.name:undefined,grainMs:recipe==="grains"?grainSize:undefined,grainDensity:recipe==="grains"?density:undefined};
  if(!b.recipe)return;
  await run("forge",async signal=>{const m=await bankMatter(b,existing),pool=m?prepareGrains(m,b.grainMs??55):undefined;const plan=slots(b),present=await keys(b.id),remaining=plan.filter(s=>!present.has(sampleId(b.id,s))),quota=await navigator.storage?.estimate?.();
   const example=await getSample(original.id,plan[0]);const required=remaining.length*b.seconds*example.rate*4+(m?.pcm.byteLength||0);if(quota?.quota!==undefined&&quota.usage!==undefined&&quota.quota-quota.usage<required*1.1)throw Error("Espace local insuffisant pour la nouvelle banque.");
   await saveBank(b,m);await refresh(b.id);let done=present.size;for(const slot of remaining){assertActive(signal);const sample=await getSample(original.id,slot);const next=forgeSample(sample,b.id,b.recipe!,b.amount??.75,b.patinaSeed,pool,b.grainDensity);assertActive(signal);await putSample(next);done++;setCounts(prev=>({...prev,[b.id]:done}));setProgress({done,total:plan.length,label:noteLabel(slot.note)+" · "+b.name});await wait(0,signal);}
   notice("Instrument métamorphosé : "+b.name+". L’original est intact.");setSelected(b.id);setTab("play");
  });
 }
 async function testOutput(){if(operation.current||playRef.current)return;setConfirmed(false);setOutputTested(false);operation.current=true;setJob("connect");try{const a=await ready();await applySink(a);const o=a.createOscillator(),g=a.createGain(),t=a.currentTime;o.frequency.value=523.25;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.035,t+.02);g.gain.linearRampToValueAtTime(0,t+.25);o.connect(g).connect(a.destination);o.onended=()=>{o.disconnect();g.disconnect();};o.start(t);o.stop(t+.26);setOutputTested(true);notice("As-tu entendu le bip dans la sortie souhaitée ? Si oui, coche la confirmation.");}catch(e){notice(errorText(e));}finally{operation.current=false;if(alive.current)setJob(null);}}
 async function finishTake(interrupted=false){const t=take.current;if(!t)return;if(t.closing)return finishPromise.current||undefined;t.closing=true;clearTimeout(t.timer);take.current=null;
  const promise=(async()=>{try{await t.queue;const result=await endRecording(t.meta,interrupted||t.failed);if(alive.current){setLastTake(result.frames?result:null);notice(result.frames?"Prise sauvegardée dans Créations · "+(result.frames/result.rate).toFixed(1)+" s.":"Aucun audio enregistré.");}}catch(e){notice(errorText(e));}finally{t.release();finishPromise.current=null;if(alive.current)setRecording(false);}})();finishPromise.current=promise;return promise;
 }
 function stopRecording(){const t=take.current;if(!t)return;master.current?.port.postMessage({type:"stop",id:t.id});clearTimeout(t.timer);t.timer=setTimeout(()=>void finishTake(true),1500);}
 function stopPlay(message="Jeu arrêté. Rétablis Local Control ON sur le piano avant de revenir au mode natif."){
  ++generation.current;abort.current?.abort();playRef.current=false;if(portIn.current)portIn.current.onmidimessage=null;portIn.current=null;player.current?.dispose();player.current=null;
  if(take.current)void finishTake(true);master.current?.disconnect();master.current?.port.close();master.current=null;try{silence.current?.stop();}catch{}silence.current?.disconnect();silence.current=null;gain.current?.disconnect();gain.current=null;if(alive.current){setPlaying(false);setLocalOff(false);setPeak(0);notice(message);}
 }
 async function startPlay(){
  if(!current||!complete(current)||!localOff||!confirmed||!midiIn){notice("Choisis une banque complète, confirme Local Control OFF et la sortie audio.");return;}
  const b=current,port=access.current?.inputs.get(midiIn);if(!port){notice("Entrée MIDI absente.");return;}
  await run("load",async signal=>{const gen=++generation.current,a=await ready();assertActive(signal);await applySink(a);await a.audioWorklet.addModule(import.meta.env.BASE_URL+"piano-record-v2.worklet.js");await port.open();assertActive(signal);
   const g=a.createGain(),zero=a.createConstantSource(),node=new AudioWorkletNode(a,"pianow-record-v2",{numberOfInputs:1,numberOfOutputs:1,channelCount:2,channelCountMode:"explicit",outputChannelCount:[2]});g.gain.value=volumeRef.current/100;zero.offset.value=0;zero.connect(g);zero.start();g.connect(node).connect(a.destination);
   const p=new TwinPlayer(a,g,b,notice);try{await p.warm((done,total)=>{if(alive.current)setProgress({done,total,label:"Préparation des échantillons · registre central prioritaire"});},signal);assertActive(signal);if(gen!==generation.current||port.state!=="connected")throw Error("Connexion MIDI interrompue.");
    player.current=p;master.current=node;gain.current=g;silence.current=zero;portIn.current=port;playRef.current=true;port.onmidimessage=e=>{if(playRef.current&&!document.hidden)p.message(Array.from(e.data||[]));};
    node.port.onmessage=e=>{const d=e.data;if(d.meter){if(alive.current)setPeak(d.peak);return;}const t=take.current;if(!t||d.id!==t.id)return;if(d.started){clearTimeout(t.timer);t.timer=undefined;}if(d.channels){if(t.pending>=16){t.failed=true;stopRecording();return;}t.pending++;t.queue=t.queue.then(async()=>{if(!t.failed)t.meta=await appendRecording(t.meta,d.channels);}).catch(err=>{t.failed=true;notice(errorText(err));stopRecording();}).finally(()=>t.pending--);}if(d.done)void finishTake(!!d.reason&&d.reason!=="Durée maximale atteinte");};
    node.onprocessorerror=()=>stopPlay("Moteur audio interrompu. Rétablis Local Control ON.");a.onstatechange=()=>{if(playRef.current&&a.state!=="running")stopPlay("Moteur audio suspendu. Relance le jeu.");};
    setPlaying(true);notice("Joue sur le clavier. Seul l’instrument virtuel est envoyé vers la sortie sélectionnée.");
   }catch(e){p.dispose();try{zero.stop();}catch{}zero.disconnect();g.disconnect();node.disconnect();node.port.close();throw e;}
  });
 }
 async function startRecording(){if(!playRef.current||take.current||recordStarting.current||finishPromise.current||!ctx.current||!master.current)return;recordStarting.current=true;const gen=generation.current,a=ctx.current,node=master.current;let release:(()=>void)|undefined;
  try{release=await captureLock();await checkStorage(a.sampleRate,180);if(!playRef.current||gen!==generation.current||node!==master.current)throw Error("Jeu interrompu.");const meta=await beginRecording(a.sampleRate,"Morpho Twin",{name:current?.name+" · Impro"});if(!playRef.current||gen!==generation.current||node!==master.current){await endRecording(meta,true);throw Error("Jeu interrompu.");}
   take.current={meta,queue:Promise.resolve(),pending:0,failed:false,release,id:meta.id,closing:false,timer:setTimeout(()=>void finishTake(true),2500)};release=undefined;node.port.postMessage({type:"start",id:meta.id,seconds:180});setRecording(true);notice("Enregistrement du même signal que celui envoyé aux enceintes.");
  }catch(e){notice(errorText(e));}finally{recordStarting.current=false;release?.();}
 }
 useEffect(()=>{alive.current=true;void refresh().catch(e=>notice(errorText(e)));void discoverAudio(false).catch(()=>{});const hidden=(event:Event)=>{if(document.hidden||event.type==="pagehide"){abort.current?.abort();stopPlay("Pause de sécurité. Relance le jeu et vérifie Local Control OFF.");mic.current?.getTracks().forEach(t=>t.stop());}};
  const changed=()=>{if(playRef.current||abort.current){abort.current?.abort();stopPlay("Périphérique audio modifié. Vérifie les connexions.");}if(alive.current){setConfirmed(false);setOutputTested(false);setCalibrated("");}void discoverAudio(false).catch(()=>{});};
  document.addEventListener("visibilitychange",hidden);window.addEventListener("pagehide",hidden);navigator.mediaDevices?.addEventListener("devicechange",changed);
  return()=>{alive.current=false;abort.current?.abort();stopPlay();mic.current?.getTracks().forEach(t=>t.stop());if(access.current)access.current.onstatechange=null;document.removeEventListener("visibilitychange",hidden);window.removeEventListener("pagehide",hidden);navigator.mediaDevices?.removeEventListener("devicechange",changed);void ctx.current?.close();};
 },[]);
 useEffect(()=>{if(!playing||!navigator.wakeLock)return;let active=true,lock:WakeLockSentinel|undefined;void navigator.wakeLock.request("screen").then(l=>{if(active)lock=l;else void l.release();}).catch(()=>{});return()=>{active=false;void lock?.release().catch(()=>{});};},[playing]);
 const locked=!!job||playing||recording;
 const grainControls=<div className="twin-card twin-grains"><label>Importer une matière audio<input type="file" accept="audio/*,.wav,.mp3,.ogg,.m4a,.flac,.aac" disabled={locked} onChange={e=>{const file=e.target.files?.[0];e.target.value="";void importMatter(file);}}/></label><small>Extrait de 30 secondes maximum · formats décodés par le navigateur · stockage local.</small>{material&&<><strong>{material.name}</strong><small>{(material.pcm.length/2/material.rate).toFixed(1)} s · source stéréo</small><button disabled={locked} onClick={()=>void run("preview",async signal=>{notice("Écoute de la matière source");await playPcm(material,signal);})}>▶ Écouter la matière</button></>}<label>Durée des grains · {grainSize} ms<input type="range" min="15" max="180" step="5" value={grainSize} disabled={locked} onChange={e=>{setGrainSize(+e.target.value);setPreviewApproved("");}}/></label><label>Densité · {density} grains/s<input type="range" min="1" max="18" value={density} disabled={locked} onChange={e=>{setDensity(+e.target.value);setPreviewApproved("");}}/></label><small>Les fragments sont choisis parmi les zones audibles, distribués aléatoirement puis fondus dans la note.</small></div>;
 const planned=quality==="test"?16:quality==="express"?138:528,previewReady=!!previewSample&&calibrated===calibrationKey;
 return <main className="voice-studio simple-studio recorder-studio twin-studio">
  <header><div><h1>Morpho Twin <i>•°</i></h1><p>Atelier de lutherie numérique</p></div><button className="gear" disabled={locked} onClick={()=>{if(!localOff||confirm("Rétablis Local Control ON sur ton piano avant de revenir au moteur natif. Continuer ?"))onClose();}} aria-label="Retour au piano natif">‹</button></header>
  <nav className="twin-tabs" aria-label="Atelier Twin">{([{id:"scan",label:"Scanner"},{id:"forge",label:"Fabriquer"},{id:"play",label:"Jouer"}] as const).map(t=><button key={t.id} disabled={locked} aria-current={tab===t.id?"page":undefined} className={tab===t.id?"active":""} onClick={()=>setTab(t.id)}>{t.label}</button>)}</nav>
  <section className="twin-card">
   <h2>{tab==="scan"?"Construis ton instrument":tab==="forge"?"Métamorphose ton piano":"Joue ton instrument"}</h2>
   <p>{tab==="scan"?"Le piano joue seul. Morpho capture les notes, les nuances et le sustain par USB.":tab==="forge"?"Les effets sont inscrits dans les échantillons. L’instrument original reste intact.":"MIDI uniquement : aucun retour de l’entrée audio. La banque locale remplace le moteur natif."}</p>
   {items.length>0&&<label>Instrument<select value={selected} disabled={locked} onChange={e=>{setSelected(e.target.value);setLocalOff(false);}}>{items.map(b=><option key={b.id} value={b.id}>{b.name} · {complete(b)?"prêt":(counts[b.id]||0)+"/"+slots(b).length}</option>)}</select></label>}
   {current&&<small>{current.notes.length} notes sources · {current.velocities.length} nuances · normal + sustain {current.recipe?"· "+recipeNames[current.recipe]:""}{current.materialName?" · "+current.materialName:""}</small>}
  </section>
  {(tab==="scan"||tab==="play")&&<section className="twin-card">
   <h3>Connexion</h3><button disabled={locked} onClick={()=>void connect()}>{access.current?"Actualiser les ports MIDI":"Connecter le MIDI"}</button>
   {tab==="scan"?<><label>Sortie MIDI vers le piano<select disabled={locked} value={midiOut} onChange={e=>{setMidiOut(e.target.value);setCalibrated("");}}><option value="">Choisir</option>{outs.map(p=><option key={p.id} value={p.id}>{p.name||p.id}</option>)}</select></label><button disabled={locked} onClick={()=>void authorize()}>Autoriser / détecter l’audio USB</button><label>Entrée audio du piano<select disabled={locked} value={audioIn} onChange={e=>{setAudioIn(e.target.value);setCalibrated("");}}><option value="">Choisir explicitement</option>{audioInputs.map(d=><option key={d.deviceId} value={d.deviceId}>{d.label||"Entrée audio "+d.deviceId.slice(0,8)}</option>)}</select></label><label>Canal de réception MIDI<select disabled={locked} value={channel} onChange={e=>{setChannel(+e.target.value);setCalibrated("");}}>{Array.from({length:16},(_,i)=><option key={i+1}>{i+1}</option>)}</select></label></>:<>
    <label>Clavier MIDI<select disabled={locked} value={midiIn} onChange={e=>{setMidiIn(e.target.value);setLocalOff(false);}}><option value="">Choisir</option>{ins.map(p=><option key={p.id} value={p.id}>{p.name||p.id}</option>)}</select></label>
    <label>Sortie audio<select disabled={locked} value={sink} onChange={e=>{setSink(e.target.value);setConfirmed(false);setOutputTested(false);}}><option value="">Sortie média système (USB si sélectionnée)</option>{audioOutputs.map(d=><option key={d.deviceId} value={d.deviceId}>{d.label||"Sortie USB"}</option>)}</select></label>
    <button disabled={locked} onClick={()=>void testOutput()}>Tester la sortie · bip</button>
    <label className="twin-check"><input type="checkbox" disabled={locked||!outputTested} checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>Le son sort bien de la sortie choisie.</label>
    <label className="twin-check"><input type="checkbox" disabled={locked} checked={localOff} onChange={e=>setLocalOff(e.target.checked)}/>J’ai coupé Local Control sur le piano. Les touches n’émettent plus le son natif.</label>
    <small>Si Local Control OFF est indisponible, utilise un clavier maître ou une écoute séparée. Réactive Local Control ON après le jeu. Aucun réglage propriétaire n’est envoyé automatiquement.</small>
   </>}
  </section>}
  {tab==="scan"&&<section className="twin-card">
   <h3>1 · Préécoute et matière</h3><p>Capture une note réelle, façonne le son et écoute le résultat avant de fabriquer toute la banque.</p>
   <label>Note à tester<select value={previewNote} disabled={locked} onChange={e=>{setPreviewNote(+e.target.value);setPreviewApproved("");}}>{[36,48,60,72,84,96].map(n=><option key={n} value={n}>{noteLabel(n)}</option>)}</select></label>
   <label>Vélocité · {previewVelocity}<input type="range" min="1" max="127" value={previewVelocity} disabled={locked} onChange={e=>{setPreviewVelocity(+e.target.value);setPreviewApproved("");}}/></label>
   <label className="twin-check"><input type="checkbox" checked={previewSustain} disabled={locked} onChange={e=>{setPreviewSustain(e.target.checked);setPreviewApproved("");}}/>Sustain activé</label>
   <label>Durée de capture par note<select value={scanSeconds} disabled={locked} onChange={e=>{setScanSeconds(+e.target.value);setPreviewApproved("");}}>{[2,4,6,8,12].map(n=><option key={n} value={n}>{n} secondes</option>)}</select></label>
   <button disabled={locked||!midiOut||!audioIn} onClick={()=>void calibrate()}>{previewReady?"Recapturer la note":"Capturer la note test"}</button>
   <label>Matière à intégrer<select value={scanFx} disabled={locked} onChange={e=>{setScanFx(e.target.value as TwinRecipe|"none");setPreviewApproved("");}}><option value="none">Original · sans transformation</option>{Object.entries(recipeNames).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
   {scanFx!=="none"&&<label>Intensité · {scanAmount}%<input type="range" min="0" max="100" value={scanAmount} disabled={locked} onChange={e=>{setScanAmount(+e.target.value);setPreviewApproved("");}}/></label>}
   {scanFx==="grains"&&grainControls}
   {scanFx==="grains"&&<button disabled={locked} onClick={()=>{setPatinaSeed(randomPatina());setPreviewApproved("");}}>Nouveau tirage de grains</button>}
   {scanFx==="patina"&&<><small>Marteaux feutrés, microcraquements, frottements et léger flottement de hauteur. Chaque note reçoit un tirage différent, gravé dans son échantillon.</small><button disabled={locked} onClick={()=>{setPatinaSeed(randomPatina());setPreviewApproved("");}}>Nouvelle patine aléatoire</button></>}
   {previewReady&&<><small>Signal capturé : {previewLevel?.toFixed(1)} dBFS · {((previewSample?.pcm.length||0)/2/(previewSample?.rate||1)).toFixed(2)} s</small>
   <div className="twin-tabs"><button disabled={locked} onClick={()=>void audition(false)}>▶ Original</button><button disabled={locked||scanFx==="grains"&&!material} onClick={()=>void audition(true)}>▶ Résultat</button><button disabled={locked||scanFx==="grains"&&!material} onClick={exportPreview}>WAV</button></div>
   <small>{previewApproved===approvalKey?"Préécoute effectuée · prêt à scanner":"Écoute le résultat avant de lancer le scan."}</small></>}
   <small>La matière est calculée lors du scan, jamais pendant le jeu. Une banque transformée ne contient pas la version brute ; choisis Original pour conserver une banque source réutilisable.</small>
  </section>}
  {tab==="scan"&&<section className="twin-card">
   <h3>2 · Nouveau scan</h3><label>Nom du timbre<input value={name} disabled={locked} onChange={e=>setName(e.target.value)}/></label>
   <label>Qualité<select disabled={locked} value={quality} onChange={e=>{const q=e.target.value as Quality;setQuality(q);setScanSeconds(q==="test"?2:4);setPreviewApproved("");}}><option value="test">Découverte · 4 notes, 2 nuances</option><option value="express">Express · 23 notes, 3 nuances</option><option value="full">Complet · 88 notes, 3 nuances</option></select></label>
   <small>{planned} échantillons · environ {Math.ceil(planned*(scanSeconds+.7)/60)} min hors interruptions · environ {Math.ceil(planned*scanSeconds*48000*4/1048576)} Mo maximum à 48 kHz · stéréo PCM16.</small>
   <button className="rec-primary" disabled={locked||!midiOut||!audioIn||calibrated!==calibrationKey||previewApproved!==approvalKey||scanFx==="grains"&&!material} onClick={()=>void scan()}>Scanner automatiquement</button>
   {current&&!complete(current)&&!current.parent&&<button disabled={locked||!midiOut||!audioIn||calibrated!==calibrationKey} onClick={()=>void scan(current)}>Reprendre le scan · {current.name}</button>}
   <details><summary>Avant de scanner</summary><p>Choisis le timbre et vérifie qu’il est bien joué par le canal MIDI sélectionné. Ne joue pas pendant le scan. Coupe Audio Loopback si le piano le propose. Le scan n’envoie aucun retour audio. Les captures sont privées : vérifie les droits de ton instrument avant toute redistribution.</p></details>
  </section>}
  {tab==="forge"&&<section className="twin-card">
   <h3>Matière sonore</h3><label>Transformation<select disabled={locked} value={recipe} onChange={e=>setRecipe(e.target.value as TwinRecipe)}>{Object.entries(recipeNames).map(([id,label])=><option value={id} key={id}>{label}</option>)}</select></label>
   <label>Intensité · {amount}%<input type="range" min="0" max="100" value={amount} disabled={locked} onChange={e=>setAmount(+e.target.value)}/></label><label>Nom du nouvel instrument<input value={derivedName} placeholder={recipeNames[recipe]} disabled={locked} onChange={e=>setDerivedName(e.target.value)}/></label>
   {recipe==="grains"&&grainControls}
   {recipe==="grains"&&<button disabled={locked} onClick={()=>setForgePatinaSeed(randomPatina())}>Nouveau tirage de grains</button>}
   {current&&complete(current)&&<div className="twin-tabs"><button disabled={locked} onClick={()=>void auditionForge(false)}>▶ Original</button><button disabled={locked||recipe==="grains"&&!material} onClick={()=>void auditionForge(true)}>▶ Résultat</button></div>}
   {recipe==="patina"&&<><small>Patine aléatoire distincte pour chaque note, conservée à la reprise de fabrication.</small><button disabled={locked} onClick={()=>setForgePatinaSeed(randomPatina())}>Nouveau tirage de patine</button></>}
   <button className="rec-primary" disabled={locked||!current||!complete(current)||recipe==="grains"&&!material} onClick={()=>void forge()}>Fabriquer l’instrument</button>
   {current?.parent&&!complete(current)&&<button disabled={locked} onClick={()=>void forge(current)}>Reprendre la fabrication</button>}
   <small>Le grain mécanique est synthétisé et intégré à chaque note. Les effets ne sont pas recalculés pendant le jeu.</small>
  </section>}
  {tab==="play"&&<section className="twin-card">
   <h3>Impro Twin</h3>{!completeBanks.length&&<p>Crée d’abord une banque complète dans Scanner.</p>}
   <label>Volume · {volume}%<input type="range" min="0" max="100" value={volume} onChange={e=>{const n=+e.target.value;setVolume(n);volumeRef.current=n;if(gain.current&&ctx.current)gain.current.gain.setTargetAtTime(n/100,ctx.current.currentTime,.02);}}/></label>
   {playing?<><div className="rec-meter"><span style={{width:Math.min(100,peak*100)+"%"}}/></div><button className={"rec-primary "+(recording?"recording":"")} onClick={()=>recording?stopRecording():void startRecording()}>{recording?"■ Arrêter l’enregistrement":"● Enregistrer mon improvisation"}</button><button disabled={recording} onClick={()=>stopPlay()}>Arrêter le jeu</button></>:<button className="rec-primary" disabled={locked||!current||!complete(current)||!midiIn||!confirmed||!localOff} onClick={()=>void startPlay()}>Jouer maintenant</button>}
   {lastTake&&<button disabled={recording} onClick={()=>void recordingWav(lastTake).then(b=>download(b,(lastTake.name||"Morpho Twin")+".wav")).catch(e=>notice(errorText(e)))}>Exporter la dernière prise · WAV</button>}
   <small>Polyphonie jusqu’à 48 voix · sustain et pédale douce simulés. Les échantillons non préchargés peuvent introduire un délai. Le sustain est simulé ; les captures de durée finie ne reproduisent pas toutes les résonances du piano d’origine.</small>
  </section>}
  {job&&<section className="twin-card" aria-live="polite"><h3>{job==="preview"?"Préécoute":job==="scan"?"Scan en cours":job==="forge"?"Fabrication":job==="load"?"Préparation":"Connexion"}</h3>{progress.total>0&&<><progress max={progress.total} value={progress.done}/><strong>{progress.done} / {progress.total}</strong><p>{progress.label}</p></>}{job!=="connect"&&<button onClick={()=>abort.current?.abort()}>Interrompre</button>}<small>Garde cette page ouverte. Les échantillons validés sont sauvegardés au fur et à mesure.</small></section>}
  {current&&!locked&&<details className="twin-card"><summary>Gérer la banque</summary><p>{counts[current.id]||0} échantillons stockés sur cet appareil. Une suppression n’affecte pas les banques déjà fabriquées.</p><button onClick={()=>{if(confirm("Supprimer définitivement "+current.name+" et ses échantillons locaux ?"))void run("forge",async()=>{await deleteBank(current.id);notice("Banque supprimée.");});}}>Supprimer cet instrument</button></details>}
  <p role="status" className="voice-status">{status}</p>
 </main>;
}
