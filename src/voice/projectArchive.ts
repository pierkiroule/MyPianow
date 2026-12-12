import {iterateRecordingChunks,MAX_TAKE_SECONDS,beginRecording,appendRecording,endRecording,deleteRecording,checkStorage} from "./recordingStore";
import type {Recording} from "./recordingStore";
import {FX_KEYS,readScore,restoreScore,deleteScore,finalizeCheckpoint} from "./performance";
import type {Score} from "./performance";
import {limits} from "./liveRack";
import type {DrumSample} from "./drumEngine";
import {captureLock} from "../engine/audio/devices";
// Portable binary archive: length-prefixed UTF-8 manifest followed by planar
// Float32 little-endian PCM. No compression, executable content or server.
const MAGIC="PIANOW1\n",MAX_HEADER=8*1024*1024,MAX_FILE=1250*1024*1024;
type SampleInfo=Omit<DrumSample,"channels">&{channels:number;frames:number};
type ScoreInfo=Omit<Score,"samples">&{samples:SampleInfo[]};
type Header={version:1;take:Recording;audio:number[];score?:{original:ScoreInfo;draft:ScoreInfo}};
const finite=(v:unknown,min:number,max:number):v is number=>typeof v==="number"&&Number.isFinite(v)&&v>=min&&v<=max;
const integer=(v:unknown,min:number,max:number):v is number=>finite(v,min,max)&&Number.isInteger(v);
function sampleInfo(s:DrumSample):SampleInfo{return {slot:s.slot,name:s.name,rate:s.rate,channels:s.channels.length,frames:s.channels[0].length};}
function scoreInfo(s:Score):ScoreInfo{return {...s,samples:s.samples.map(sampleInfo)};}
function encode(ch:Float32Array){const b=new ArrayBuffer(ch.length*4),d=new DataView(b);for(let i=0;i<ch.length;i++)d.setFloat32(i*4,ch[i],true);return b;}
function textOk(v:unknown,max=120):v is string{return typeof v==="string"&&v.length<=max;}
function validateScore(s:ScoreInfo){
 if(!s||!finite(s.duration,0,MAX_TAKE_SECONDS)||!Array.isArray(s.notes)||s.notes.length>40000||!Array.isArray(s.controls)||s.controls.length>100000||!Array.isArray(s.drums)||s.drums.length>40000||!Array.isArray(s.samples)||s.samples.length>8||typeof s.midiComplete!=="boolean")throw Error("Partition invalide.");
 for(const n of s.notes)if(!n||!textOk(n.id)||!finite(n.at,0,s.duration)||!finite(n.duration,.001,MAX_TAKE_SECONDS)||!integer(n.pitch,0,127)||!integer(n.velocity,1,127)||!integer(n.channel,0,15))throw Error("Note MIDI invalide.");
 for(const e of s.controls){if(!e||!finite(e.at,0,s.duration)||!Array.isArray(e.data)||!integer(e.data[0],128,239)||![176,192,224].includes(e.data[0]&240)||e.data.length!==((e.data[0]&240)===192?2:3)||!e.data.slice(1).every(v=>integer(v,0,127))||((e.data[0]&240)===176&&e.data[1]>=120))throw Error("Contrôleur MIDI invalide.");}
 for(const h of s.drums)if(!h||!textOk(h.id)||!finite(h.at,0,s.duration)||!integer(h.slot,0,7)||!finite(h.volume,0,1))throw Error("Percussion invalide.");
 for(const k of FX_KEYS){const p=s.fx?.[k];if(!Array.isArray(p)||!p.length||p.length>20000||p.some((v,i)=>!v||!finite(v.at,0,MAX_TAKE_SECONDS+1)||!finite(v.value,...limits[k])||i>0&&v.at<p[i-1].at))throw Error("Automation invalide.");}
 const slots=new Set<number>();for(const a of s.samples){if(!a||!integer(a.slot,0,7)||slots.has(a.slot)||!textOk(a.name)||!integer(a.rate,8000,192000)||!integer(a.channels,1,2)||!integer(a.frames,1,a.rate*8))throw Error("Sample invalide.");slots.add(a.slot);}
 if(s.drumCaptureMs!==undefined&&!finite(s.drumCaptureMs,0,500))throw Error("Synchronisation du rythme invalide.");
 if((s.voice!==undefined&&!["native","cfx","bosendorfer","pop"].includes(s.voice))||(s.latencyMs!==undefined&&!finite(s.latencyMs,0,250)))throw Error("Profil de timbre invalide.");
}
export async function makeArchive(t:Recording){
 const audio:number[]=[],audioParts:BlobPart[]=[];for await(const c of iterateRecordingChunks(t)){audio.push(c[0].length);audioParts.push(new Blob(c.map(encode)));}const score=await readScore(t.id),header:Header={version:1,take:t,audio,score:score?{original:scoreInfo(score.original),draft:scoreInfo(score.draft)}:undefined};
 const manifest=new TextEncoder().encode(JSON.stringify(header));if(manifest.byteLength>MAX_HEADER)throw Error("Projet trop volumineux.");
 const prefix=new ArrayBuffer(12),v=new DataView(prefix);new Uint8Array(prefix).set(new TextEncoder().encode(MAGIC));v.setUint32(8,manifest.length,true);
 const parts:BlobPart[]=[prefix,manifest,...audioParts];if(score)for(const s of [score.original,score.draft])for(const a of s.samples)for(const ch of a.channels)parts.push(encode(ch));
 return new Blob(parts,{type:"application/octet-stream"});
}
export async function importArchive(file:Blob,captureAlreadyLocked=false){
 if(file.size<12||file.size>MAX_FILE)throw Error("Taille de sauvegarde invalide.");
 const prefix=await file.slice(0,12).arrayBuffer(),magic=new TextDecoder().decode(prefix.slice(0,8)),length=new DataView(prefix).getUint32(8,true);
 if(magic!==MAGIC||!length||length>MAX_HEADER||12+length>file.size)throw Error("Ce fichier n’est pas une sauvegarde Pianow.");
 let h:Header;try{h=JSON.parse(await file.slice(12,12+length).text());}catch{throw Error("Manifeste illisible.");}
 const t=h?.take;if(h?.version!==1||!t||!integer(t.rate,8000,192000)||!integer(t.frames,1,t.rate*MAX_TAKE_SECONDS)||!Array.isArray(h.audio)||!h.audio.length||h.audio.length>100000||h.audio.some(n=>!integer(n,1,8192))||h.audio.reduce((a,b)=>a+b,0)!==t.frames||!textOk(t.source,300)||!["ready","interrupted","recording"].includes(t.status)||t.name!==undefined&&!textOk(t.name,100))throw Error("Prise audio invalide.");
 if(h.score){validateScore(h.score.original);validateScore(h.score.draft);}
 let expected=12+length+t.frames*8;for(const s of h.score?[h.score.original,h.score.draft]:[])for(const a of s.samples)expected+=a.channels*a.frames*4;
 if(expected!==file.size)throw Error("Sauvegarde tronquée ou données inattendues.");
 await checkStorage(t.rate,t.frames/t.rate,Math.max(0,file.size-t.frames*8));const release=captureAlreadyLocked?()=>{}:await captureLock();let meta:Recording|undefined;let offset=12+length;
 async function channel(frames:number){const bytes=await file.slice(offset,offset+frames*4).arrayBuffer();offset+=frames*4;const view=new DataView(bytes),a=new Float32Array(frames);for(let i=0;i<frames;i++){const n=view.getFloat32(i*4,true);if(!finite(n,-8,8))throw Error("PCM invalide.");a[i]=n;}return a;}
 async function score(s:ScoreInfo):Promise<Score>{const samples:DrumSample[]=[];for(const a of s.samples){const channels:Float32Array[]=[];for(let i=0;i<a.channels;i++)channels.push(await channel(a.frames));samples.push({slot:a.slot,name:a.name,rate:a.rate,channels});}return {...s,samples};}
 try{
  meta=await beginRecording(t.rate,t.source,{name:t.name||"Création importée"});for(const n of h.audio)meta=await appendRecording(meta,[await channel(n),await channel(n)]);
  if(h.score)await restoreScore(meta.id,await score(h.score.original),await score(h.score.draft));if(offset!==file.size)throw Error("Sauvegarde incomplète.");return await endRecording(meta,t.status!=="ready");
 }catch(e){if(meta){await deleteRecording(meta.id).catch(()=>{});await deleteScore(meta.id).catch(()=>{});}throw e;}finally{release();}
}
export async function recoverProject(t:Recording){if(t.status==="interrupted")await finalizeCheckpoint(t.id);}
