import {openDB,type DBSchema} from "idb";
import {sprinkleGrains,prepareGrains} from "./twinGrains";
import type {GrainMaterial,GrainPool} from "./twinGrains";

export type TwinRecipe="felt"|"lofi"|"reverse"|"crystal"|"mechanics"|"patina"|"grains"|"fusion";
export type FusionLayer={id:string;recipe:Exclude<TwinRecipe,"fusion">|"instrument";amount:number;seed:number;materialId?:string;sourceBank?:string;grainMs?:number;grainDensity?:number};
export type TwinBank={id:string;name:string;created:number;notes:number[];velocities:number[];seconds:number;channel:number;source:string;recipe?:TwinRecipe;amount?:number;parent?:string;patinaSeed?:number;materialName?:string;grainMs?:number;grainDensity?:number;layers?:FusionLayer[];voice?:string;fidelity?:"hd";sampleMode?:"salamander"};
export type TwinSlot={note:number;velocity:number;sustain:boolean};
export type TwinSample=TwinSlot&{id:string;bank:string;rate:number;pcm:Int16Array;capturedVelocity?:number};
interface Schema extends DBSchema{attacks:{key:string;value:{id:string;bank:string;rate:number;pcm:Int16Array};indexes:{bank:string}};banks:{key:string;value:TwinBank};samples:{key:string;value:TwinSample;indexes:{bank:string}};materials:{key:string;value:GrainMaterial};harvest:{key:string;value:GrainMaterial}}
let db:ReturnType<typeof openDB<Schema>>|undefined;
const database=()=>db??=openDB<Schema>("morpho-twin-v1",4,{upgrade(d,old){if(old<1){d.createObjectStore("banks",{keyPath:"id"});d.createObjectStore("samples",{keyPath:"id"}).createIndex("bank","bank");}if(old<2)d.createObjectStore("materials");if(old<3)d.createObjectStore("harvest",{keyPath:"id"});if(old<4)d.createObjectStore("attacks",{keyPath:"id"}).createIndex("bank","bank");}});
export const banks=async()=> (await (await database()).getAll("banks")).sort((a,b)=>b.created-a.created);
export const harvest=async()=>await (await database()).getAll("harvest");
export const saveHarvest=async(m:GrainMaterial)=>{await (await database()).put("harvest",m);};
export const loadMaterial=async(bank:string)=> (await (await database()).get("materials",bank));
export const saveBank=async(b:TwinBank,material?:GrainMaterial)=>{const d=await database(),tx=d.transaction(["banks","materials"],"readwrite");if(b.recipe==="grains"){if(material)await tx.objectStore("materials").put(material,b.id);else if(!await tx.objectStore("materials").get(b.id))throw Error("Matière source manquante.");}await tx.objectStore("banks").put(b);await tx.done;};
export const slots=(b:TwinBank):TwinSlot[]=> (b.sampleMode==="salamander"?[false]:[false,true]).flatMap(sustain=>b.velocities.flatMap(velocity=>b.notes.map(note=>({note,velocity,sustain}))));
export const sampleId=(bank:string,s:TwinSlot)=>[bank,s.note,s.velocity,+s.sustain].join(":");
export const keys=async(bank:string)=>new Set(await (await database()).getAllKeysFromIndex("samples","bank",bank));
export const getSample=async(bank:string,s:TwinSlot)=>{const a=await (await database()).get("samples",sampleId(bank,s));if(!a)throw Error("Échantillon manquant.");return a;};
const ATTACK_SECONDS=.30;
function attackOf(s:TwinSample){return {id:s.id,bank:s.bank,rate:s.rate,pcm:s.pcm.slice(0,Math.min(s.pcm.length,Math.round(s.rate*ATTACK_SECONDS)*2))};}
export const putSample=async(s:TwinSample)=>{const d=await database(),tx=d.transaction(["samples","attacks"],"readwrite");await tx.objectStore("samples").put(s);await tx.objectStore("attacks").put(attackOf(s));await tx.done;};
async function getAttack(bank:string,s:TwinSlot){const d=await database(),id=sampleId(bank,s),old=await d.get("attacks",id);if(old)return old;const a=attackOf(await getSample(bank,s));await d.put("attacks",a);return a;}
export function newHdBank(name:string,source:string,channel:number):TwinBank{return {...newBank(name,"full",source,channel),notes:Array.from({length:88},(_,i)=>21+i),velocities:[32,64,96,120],seconds:8,fidelity:"hd"};}
export async function deleteBank(id:string){const d=await database(),tx=d.transaction(["banks","samples","materials","attacks"],"readwrite");let c=await tx.objectStore("samples").index("bank").openCursor(id);while(c){await c.delete();c=await c.continue();}let a=await tx.objectStore("attacks").index("bank").openCursor(id);while(a){await a.delete();a=await a.continue();}await tx.objectStore("banks").delete(id);await tx.objectStore("materials").delete(id);await tx.done;}
export function newBank(name:string,quality:"test"|"express"|"full",source:string,channel:number):TwinBank{
 const notes=quality==="test"?[48,60,72,84]:quality==="full"?Array.from({length:88},(_,i)=>21+i):Array.from(new Set([...Array.from({length:22},(_,i)=>21+i*4),108]));
 return {id:crypto.randomUUID(),name:name.trim().slice(0,70)||"Mon piano",created:Date.now(),notes,velocities:quality==="test"?[48,100]:[32,76,116],seconds:quality==="test"?2:4,channel,source};
}
export function selectSlot(b:TwinBank,note:number,velocity:number,sustain:boolean):TwinSlot{
 const nearest=(values:number[],target:number)=>values.reduce((a,v)=>Math.abs(v-target)<Math.abs(a-target)?v:a);
 return {note:nearest(b.notes,note),velocity:nearest(b.velocities,velocity),sustain:b.sampleMode==="salamander"?false:sustain};
}
export class CaptureClippingError extends Error{constructor(){super("Saturation USB réelle. Réduis le niveau audio USB du piano, puis reprends la capture.");this.name="CaptureClippingError";}}
export function packSample(channels:Float32Array[],rate:number,bank:string,slot:TwinSlot):TwinSample{
 let peak=0,first=-1,noisePower=0;const n=channels[0].length,baseline=Math.min(n,Math.round(rate*.08));
 for(let i=0;i<baseline;i++)noisePower+=(channels[0][i]**2+channels[1][i]**2)/2;
 const noise=Math.sqrt(noisePower/Math.max(1,baseline));
 for(let i=baseline;i<n;i++)peak=Math.max(peak,Math.abs(channels[0][i]),Math.abs(channels[1][i]));
 if(!Number.isFinite(peak)||peak<Math.max(.0005,noise*5))throw Error("Aucun son distinct du bruit détecté. Vérifie le timbre, le canal MIDI et l’entrée audio.");
 // A high peak is not necessarily clipping. Detect repeated full-scale samples or out-of-range floats.
 for(const ch of channels){let run=0,hits=0;for(let i=baseline;i<n;i++){const value=Math.abs(ch[i]);if(value>1.0001)throw new CaptureClippingError();if(value>=.9999){hits++;if(++run>=3)throw new CaptureClippingError();}else run=0;}if(hits>=8)throw new CaptureClippingError();}
 const trim=peak>.95?.95/peak:1;
 const threshold=Math.max(.00025,peak*.003,noise*5);
 for(let i=baseline;i<n;i++)if(Math.max(Math.abs(channels[0][i]),Math.abs(channels[1][i]))>=threshold){first=i;break;}
 if(first<0)throw Error("Attaque non détectée.");
 const start=Math.max(0,first-Math.round(rate*.003)),pcm=new Int16Array((n-start)*2);
 for(let i=start;i<n;i++){const fade=Math.min(1,(n-i)/Math.max(1,rate*.03));for(let c=0;c<2;c++)pcm[(i-start)*2+c]=Math.round(Math.max(-1,Math.min(1,channels[c][i]*fade*trim))*32767);}
 return {...slot,id:sampleId(bank,slot),bank,rate,pcm};
}
export const SALAMANDER_ID="salamander-grand-v1-8";
export const SALAMANDER_CREDIT="Salamander Grand Piano V3 — Alexander Holm (Yamaha C5), CC BY 3.0";
export const SALAMANDER_SOURCE="https://github.com/d-buckner/salamander-piano";
export const SALAMANDER_LICENSE="https://creativecommons.org/licenses/by/3.0/";
const SALAMANDER_LAYERS=[1,3,5,7,9,11,13,16];
const SALAMANDER_VELOCITIES=SALAMANDER_LAYERS.map(v=>Math.round((v-.5)*127/16));
export function salamanderBank():TwinBank{return {id:SALAMANDER_ID,name:"Salamander Grand",created:Date.now(),notes:Array.from({length:30},(_,i)=>21+3*i),velocities:SALAMANDER_VELOCITIES.slice(),seconds:18,channel:1,source:SALAMANDER_CREDIT,fidelity:"hd",sampleMode:"salamander"};}
export function salamanderFilename(slot:TwinSlot){const index=SALAMANDER_VELOCITIES.indexOf(slot.velocity);if(index<0||slot.note<21||slot.note>108||(slot.note-21)%3!==0||slot.sustain)throw Error("Échantillon Salamander invalide.");return ["C","Cs","D","Ds","E","F","Fs","G","Gs","A","As","B"][slot.note%12]+(Math.floor(slot.note/12)-1)+"v"+SALAMANDER_LAYERS[index]+".ogg";}
async function fetchSalamander(file:string,signal:AbortSignal){
 const sources=["https://d-buckner.github.io/salamander-piano/","https://cdn.jsdelivr.net/gh/d-buckner/salamander-piano@main/","https://raw.githubusercontent.com/d-buckner/salamander-piano/main/"];
 let error:unknown;
 for(const base of sources){assertActive(signal);const ac=new AbortController(),cancel=()=>ac.abort(),timeout=setTimeout(cancel,30000);signal.addEventListener("abort",cancel,{once:true});try{const response=await fetch(base+file,{signal:ac.signal,mode:"cors",cache:"default",credentials:"omit"});if(!response.ok)throw Error("HTTP "+response.status);const data=await response.arrayBuffer();if(data.byteLength<100||String.fromCharCode(...new Uint8Array(data,0,4))!=="OggS")throw Error("Fichier OGG invalide.");return data;}catch(e){error=e;}finally{clearTimeout(timeout);signal.removeEventListener("abort",cancel);}}
 assertActive(signal);throw Error("Impossible de télécharger "+file+" : "+(error instanceof Error?error.message:String(error))+". Vérifie Internet puis reprends l’installation.");
}
export async function installSalamander(signal:AbortSignal,progress:(done:number,total:number,label:string)=>void){
 const existing=(await banks()).find(b=>b.id===SALAMANDER_ID),b=existing||salamanderBank(),plan=slots(b),present=await keys(b.id),remaining=plan.filter(s=>!present.has(sampleId(b.id,s)));
 assertActive(signal);await saveBank(b);void navigator.storage?.persist?.().catch(()=>{});
 const decoder=new OfflineAudioContext(2,1,48000);let done=plan.length-remaining.length;
 progress(done,plan.length,"Vérification de la banque locale");
 for(const slot of remaining){assertActive(signal);const filename=salamanderFilename(slot);progress(done,plan.length,"Téléchargement · "+filename);
  const bytes=await fetchSalamander(filename,signal);assertActive(signal);const audio=await decoder.decodeAudioData(bytes);assertActive(signal);
  if(audio.numberOfChannels!==2||audio.duration<.1)throw Error("Échantillon stéréo invalide : "+filename);
  const frames=Math.min(audio.length,Math.round(audio.sampleRate*b.seconds)),pcm=new Int16Array(frames*2),fadeFrames=Math.round(audio.sampleRate*.1);
  const left=audio.getChannelData(0),right=audio.getChannelData(1);let peak=0;for(let i=0;i<frames;i++)peak=Math.max(peak,Math.abs(left[i]),Math.abs(right[i]));
  if(!Number.isFinite(peak)||peak<.00001)throw Error("Échantillon silencieux ou invalide : "+filename);
  // Preserve relative dynamics; only trim when float decoding exceeds PCM16 range.
  const scale=peak>1?1/peak:1;for(let i=0;i<frames;i++){const fade=frames<audio.length?Math.min(1,(frames-i)/Math.max(1,fadeFrames)):1;pcm[i*2]=Math.round(Math.max(-1,Math.min(1,left[i]*scale*fade))*32767);pcm[i*2+1]=Math.round(Math.max(-1,Math.min(1,right[i]*scale*fade))*32767);}
  const quota=await navigator.storage?.estimate?.();if(quota?.quota!==undefined&&quota.usage!==undefined&&quota.quota-quota.usage<pcm.byteLength*1.2+1000000)throw Error("Stockage local insuffisant. Libère de l’espace, puis reprends l’installation.");
  assertActive(signal);await putSample({...slot,bank:b.id,id:sampleId(b.id,slot),rate:audio.sampleRate,pcm});progress(++done,plan.length,"Échantillon enregistré");
 }
 const checked=await keys(b.id);if(!plan.every(s=>checked.has(sampleId(b.id,s))))throw Error("Banque incomplète. Reprends l’installation.");return b;
}
const abortError=()=>new DOMException("Interrompu. Les notes déjà capturées sont conservées.","AbortError");
export function assertActive(signal:AbortSignal){if(signal.aborted||document.hidden)throw abortError();}
export function wait(ms:number,signal:AbortSignal){return new Promise<void>((resolve,reject)=>{if(signal.aborted){reject(abortError());return;}const cancel=()=>{clearTimeout(timer);reject(abortError());};const timer=setTimeout(()=>{signal.removeEventListener("abort",cancel);resolve();},ms);signal.addEventListener("abort",cancel,{once:true});});}
async function captureNote(ctx:AudioContext,input:AudioNode,out:MIDIOutput,b:TwinBank,slot:TwinSlot,signal:AbortSignal,velocity:number){
 assertActive(signal);if(out.state!=="connected"||ctx.state!=="running")throw Error("Connexion interrompue.");
 const rate=ctx.sampleRate,n=Math.round(b.seconds*rate),channels=[new Float32Array(n),new Float32Array(n)],channel=b.channel-1;
 const node=new AudioWorkletNode(ctx,"morpho-loop-capture",{numberOfInputs:1,numberOfOutputs:1,channelCount:2,channelCountMode:"explicit",outputChannelCount:[2]});
 const silent=ctx.createGain();silent.gain.value=0;input.connect(node);node.connect(silent).connect(ctx.destination);
 let noteStart:ReturnType<typeof setTimeout>|undefined,noteOff:ReturnType<typeof setTimeout>|undefined,started=false;
 const reset=()=>{clearTimeout(noteStart);clearTimeout(noteOff);try{out.send([0x80|channel,slot.note,0]);out.send([0xb0|channel,64,0]);out.send([0xb0|channel,123,0]);}catch{}};
 try{
  await new Promise<void>((resolve,reject)=>{let offset=0,done=false;const finish=(error?:unknown)=>{if(done)return;done=true;clearTimeout(timeout);signal.removeEventListener("abort",cancel);node.port.onmessage=null;reset();if(error)reject(error);else if(offset!==n)reject(Error("Capture incomplète."));else resolve();};
   const cancel=()=>finish(abortError()),timeout=setTimeout(()=>finish(Error("Capture USB sans réponse.")),(b.seconds+4)*1000);
   signal.addEventListener("abort",cancel,{once:true});node.onprocessorerror=()=>finish(Error("Capture audio interrompue."));
   const id=crypto.randomUUID();
   node.port.onmessage=e=>{const d=e.data;if(d.id!==id)return;try{assertActive(signal);if(out.state!=="connected"||ctx.state!=="running")throw Error("Connexion interrompue.");if(d.started&&!started){started=true;noteStart=setTimeout(()=>{try{assertActive(signal);out.send([0xb0|channel,64,slot.sustain?127:0]);out.send([0x90|channel,slot.note,velocity]);noteOff=setTimeout(()=>{try{out.send([0x80|channel,slot.note,0]);}catch{}},slot.sustain?450:Math.max(600,b.seconds*1000-850));}catch(e){finish(e);}},150);}
    if(d.channels){const count=d.channels[0].length;if(offset+count>n)throw Error("Bloc audio invalide.");for(let c=0;c<2;c++)channels[c].set(d.channels[c],offset);offset+=count;}if(d.done)finish();
   }catch(e){finish(e);}};
   try{assertActive(signal);node.port.postMessage({type:"start",id,frame:Math.ceil((ctx.currentTime+.12)*rate),frames:n});}catch(e){finish(e);}
  });
  return {...packSample(channels,rate,b.id,slot),capturedVelocity:velocity};
 }finally{reset();try{input.disconnect(node);}catch{}node.disconnect();silent.disconnect();node.port.close();}
}
export async function scanNote(ctx:AudioContext,input:AudioNode,out:MIDIOutput,b:TwinBank,slot:TwinSlot,signal:AbortSignal,onRetry?:(velocity:number)=>void):Promise<TwinSample>{
 const velocities=[slot.velocity,Math.max(1,Math.round(slot.velocity*.85)),Math.max(1,Math.round(slot.velocity*.7)),Math.max(1,Math.round(slot.velocity*.55))].filter((v,i,a)=>a.indexOf(v)===i);
 for(let i=0;i<velocities.length;i++){assertActive(signal);try{return await captureNote(ctx,input,out,b,slot,signal,velocities[i]);}catch(e){if(!(e instanceof CaptureClippingError)||b.fidelity==="hd"||i===velocities.length-1)throw e;onRetry?.(velocities[i+1]);await wait(700,signal);}}
 throw new CaptureClippingError();
}
export const recipeNames:Record<TwinRecipe,string>={felt:"Velours · feutré",lofi:"Cassette · lo-fi",reverse:"Miroir · inversé",crystal:"Cristal · octave",mechanics:"Atelier · mécanique",patina:"Patine · poussière, bois et feutre",grains:"Patine · matière importée",fusion:"Fusion · plusieurs matières"};
// Organic texture baked offline. A bank seed gives repeatable previews and
// resumable scans, while the note, velocity and pedal give distinct grains.
export function patinaPcm(s:TwinSample,amount:number,bankSeed=0):Int16Array{
 const a=Math.max(0,Math.min(1,amount)),n=s.pcm.length/2,rate=s.rate,pcm=new Int16Array(s.pcm.length);
 if(!a)return s.pcm.slice();
 let seed=(Math.imul(s.note+1,73856093)^Math.imul(s.velocity+1,19349663)^(s.sustain?83492791:0)^bankSeed)>>>0;
 const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 type Grain={at:number;frames:number;level:number;pan:number;kind:number;freq:number;phase:number};
 const grains:Grain[]=[];
 function grain(at:number,kind:number,level:number){
  const seconds=kind===0?.025+rnd()*.035:kind===1?.003+rnd()*.012:.04+rnd()*.11;
  grains.push({at:Math.max(0,Math.floor(at)),frames:Math.max(1,Math.floor(seconds*rate)),level,pan:rnd()*.9+.05,kind,freq:kind===0?180+rnd()*450:kind===1?1500+rnd()*3500:350+rnd()*600,phase:rnd()*Math.PI*2});
 }
 // Muted hammer and felt friction at the attack, sparse later wood/paper clicks.
 grain(rate*.003,0,.7);grain(rate*.014,2,.45);
 for(let t=.10+rnd()*.22;t<n/rate-.04;t+=.13+(-Math.log(Math.max(.00001,rnd())))/(.4+2.6*a))grain(t*rate,rnd()<.65?1:2,.15+rnd()*.4);
 grains.sort((x,y)=>x.at-y.at);
 const active:Grain[]=[];let cursor=0,lowL=0,lowR=0,noiseLow=0,prevNoise=0,env=0,readAt=0;
 const alpha=1-Math.exp(-2*Math.PI*Math.min(rate*.4,5000-3100*a)/rate),smooth=1-Math.exp(-1/(rate*.018));
 const phase=rnd()*Math.PI*2,phase2=rnd()*Math.PI*2;
 let peak=0;for(let i=0;i<s.pcm.length;i++)peak=Math.max(peak,Math.abs(s.pcm[i])/32768);
 const artifactScale=Math.min(.09,peak*.16)*a;
 for(let i=0;i<n;i++){
  const drift=a*(.0028*Math.sin(2*Math.PI*.65*i/rate+phase)+.0008*Math.sin(2*Math.PI*5.2*i/rate+phase2));
  readAt+=1+drift;const pos=Math.max(0,Math.min(n-1,readAt-1)),j=Math.floor(pos),k=Math.min(n-1,j+1),f=pos-j;
  const l=(s.pcm[j*2]*(1-f)+s.pcm[k*2]*f)/32768,r=(s.pcm[j*2+1]*(1-f)+s.pcm[k*2+1]*f)/32768;
  lowL+=alpha*(l-lowL);lowR+=alpha*(r-lowR);
  env+=smooth*(Math.max(Math.abs(l),Math.abs(r))-env);
  while(cursor<grains.length&&grains[cursor].at<=i)active.push(grains[cursor++]);
  const noise=2*rnd()-1;noiseLow+=.12*(noise-noiseLow);const high=noise-prevNoise;prevNoise=noise;
  let left=0,right=0;
  for(let g=active.length-1;g>=0;g--){
   const e=active[g],age=i-e.at;if(age>=e.frames){active.splice(g,1);continue;}
   const u=age/e.frames,shape=Math.sin(Math.PI*u)*Math.exp(-3*u),tone=Math.sin(2*Math.PI*e.freq*age/rate+e.phase);
   const texture=e.kind===0?.7*tone+.3*noiseLow:e.kind===1?.6*high+.4*tone:.85*noiseLow+.15*tone;
   const v=shape*e.level*texture;left+=v*Math.sqrt(1-e.pan);right+=v*Math.sqrt(e.pan);
  }
  const life=Math.min(1,env/Math.max(.0001,peak*.10)+(i<rate*.07?.35:0));
  const edge=Math.min(1,(i+1)/(rate*.0015),(n-i)/(rate*.025));
  const sat=(x:number)=>Math.tanh(x*(1+.35*a))/(1+.15*a);
  const x=sat(l*(1-a*.7)+lowL*a*.7)+left*artifactScale*life,y=sat(r*(1-a*.7)+lowR*a*.7)+right*artifactScale*life;
  pcm[i*2]=Math.round(Math.max(-1,Math.min(1,x*edge))*32767);pcm[i*2+1]=Math.round(Math.max(-1,Math.min(1,y*edge))*32767);
 }
 return pcm;
}
export function forgeSample(s:TwinSample,bank:string,recipe:TwinRecipe,amount:number,patinaSeed=0,pool?:GrainPool,density=6):TwinSample{
 if(recipe==="fusion")throw Error("Utilise le moteur de fusion.");
 if(recipe==="grains"){if(!pool)throw Error("Importe une matière audio.");return {...s,bank,id:sampleId(bank,s),pcm:sprinkleGrains(s,pool,amount,density,patinaSeed)};}
 if(recipe==="patina")return {...s,bank,id:sampleId(bank,s),pcm:patinaPcm(s,amount,patinaSeed)};
 const a=Math.max(0,Math.min(1,amount));if(a===0)return {...s,bank,id:sampleId(bank,s),pcm:s.pcm.slice()};const n=s.pcm.length/2,pcm=new Int16Array(s.pcm.length),rate=s.rate,alpha=1-Math.exp(-2*Math.PI*(1200+(1-a)*9500)/rate);
 let seed=(s.note*131+s.velocity*17+1)>>>0;
 for(let c=0;c<2;c++){let low=0,hold=0,prevNoise=0;const step=Math.max(1,Math.round(a*6)),bits=2**Math.round(15-a*8);
  for(let i=0;i<n;i++){const dry=s.pcm[i*2+c]/32768;let x=dry;
   if(recipe==="felt"){low+=alpha*(dry-low);x=dry*(1-a)+low*a;}
   if(recipe==="lofi"){if(i%step===0)hold=Math.round(Math.tanh(dry*(1+a*3))*bits)/bits;x=dry*(1-a)+hold*a;}
   if(recipe==="reverse")x=dry*(1-a)+s.pcm[(n-i-1)*2+c]/32768*a;
   if(recipe==="crystal")x=dry*(1-a*.22)+(i*2<n?s.pcm[i*4+c]/32768:0)*a*.35;
   if(recipe==="mechanics"){seed=(Math.imul(seed,1664525)+1013904223)>>>0;const noise=seed/2147483648-1;const click=(noise-prevNoise)*Math.exp(-i/(rate*.012));prevNoise=noise;x=dry+click*a*.018*(s.velocity/127);}
   const edge=Math.min(1,(i+1)/(rate*.0015),(n-i)/(rate*.025));pcm[i*2+c]=Math.round(Math.max(-1,Math.min(1,x*edge))*32767);
  }
 }
 return {...s,bank,id:sampleId(bank,s),pcm};
}
// Every destination sample is rendered once from its source note and its
// independent, persisted layer settings. No live processing is needed for them.
export type PreparedLayer={layer:FusionLayer;pool?:GrainPool;bank?:TwinBank};
export async function prepareFusion(layers:FusionLayer[]):Promise<PreparedLayer[]>{
 if(!layers.length||layers.length>3)throw Error("Choisis une à trois couches.");
 const d=await database(),result:PreparedLayer[]=[];
 for(const layer of layers){
  if(layer.recipe==="grains"){const m=layer.materialId?await d.get("harvest",layer.materialId):undefined;if(!m)throw Error("Matière récoltée introuvable.");result.push({layer,pool:prepareGrains(m,layer.grainMs??55)});}
  else if(layer.recipe==="instrument"){const b=layer.sourceBank?await d.get("banks",layer.sourceBank):undefined;if(!b||(await keys(b.id)).size!==slots(b).length)throw Error("Instrument de fusion incomplet ou absent.");result.push({layer,bank:b});}
  else result.push({layer});
 }
 return result;
}
export function blendSample(base:TwinSample,other:TwinSample,amount:number,bank:string):TwinSample{
 const a=Math.max(0,Math.min(1,amount)),pcm=base.pcm.slice(),n=pcm.length/2,sourceFrames=other.pcm.length/2;
 if(a===0||!sourceFrames)return {...base,bank,id:sampleId(bank,base),pcm};
 const ratio=other.rate/base.rate*2**((base.note-other.note)/12),velocity=Math.max(.4,Math.min(1.6,(base.velocity/other.velocity)**.75));
 for(let i=0;i<n;i++){const pos=i*ratio,j=Math.floor(pos),f=pos-j,k=Math.min(sourceFrames-1,j+1);const edge=Math.max(0,Math.min(1,(sourceFrames-pos)/Math.max(1,other.rate*.025),(n-i)/Math.max(1,base.rate*.025)));
  for(let c=0;c<2;c++){const wet=j<sourceFrames?(other.pcm[j*2+c]*(1-f)+other.pcm[k*2+c]*f)*velocity*edge:0;const v=base.pcm[i*2+c]*(1-a)+wet*a;pcm[i*2+c]=Math.max(-32768,Math.min(32767,Math.round(v)));}
 }
 return {...base,bank,id:sampleId(bank,base),pcm};
}
export async function fuseSample(source:TwinSample,bank:string,layers:PreparedLayer[]):Promise<TwinSample>{
 let sample=source;
 for(const {layer,pool,bank:other} of layers){
  if(!layer.amount)continue;
  if(layer.recipe==="instrument"){if(!other)throw Error("Instrument manquant.");const slot=selectSlot(other,source.note,source.velocity,source.sustain);sample=blendSample(sample,await getSample(other.id,slot),layer.amount/100,bank);}
  else sample=forgeSample(sample,bank,layer.recipe,layer.amount/100,layer.seed,pool,layer.grainDensity);
 }
 return {...sample,bank,id:sampleId(bank,source)};
}
type Voice={source:AudioBufferSourceNode;gain:GainNode;started:number;released:boolean;tail?:AudioBufferSourceNode;attackGain?:GainNode;tailGain?:GainNode;ratio:number};
export class TwinPlayer{
 private attacks=new Map<string,AudioBuffer>();private cache=new Map<string,AudioBuffer>();private pending=new Map<string,Promise<AudioBuffer>>();private voices=new Map<string,Voice>();private tails=new Set<Voice>();private requests=new Map<string,number>();private released=new Set<string>();private sustain=new Set<number>();private soft=new Set<number>();private seq=0;private disposed=false;private bytes=0;private warmSlots:TwinSlot[]=[];private fast=false;
 constructor(private ctx:AudioContext,private output:AudioNode,private bank:TwinBank,private onError:(message:string)=>void){}
 private pcmBuffer(a:{rate:number;pcm:Int16Array}){const b=this.ctx.createBuffer(2,a.pcm.length/2,a.rate);for(let c=0;c<2;c++){const ch=b.getChannelData(c);for(let i=0;i<ch.length;i++)ch[i]=a.pcm[i*2+c]/32768;}return b;}
 private async buffer(s:TwinSlot){const id=sampleId(this.bank.id,s),old=this.cache.get(id);if(old){this.cache.delete(id);this.cache.set(id,old);return old;}let p=this.pending.get(id);if(!p){p=getSample(this.bank.id,s).then(a=>{if(this.disposed)throw Error("Instrument fermé.");const b=this.ctx.createBuffer(2,a.pcm.length/2,a.rate);for(let c=0;c<2;c++){const ch=b.getChannelData(c);for(let i=0;i<ch.length;i++)ch[i]=a.pcm[i*2+c]/32768;}const bytes=b.length*8;while(this.bytes+bytes>96*1024*1024&&this.cache.size){const key=this.cache.keys().next().value!;this.bytes-=this.cache.get(key)!.length*8;this.cache.delete(key);}this.cache.set(id,b);this.bytes+=bytes;return b;}).finally(()=>this.pending.delete(id));this.pending.set(id,p);}return p;}
 async warm(progress:(n:number,total:number)=>void,signal:AbortSignal,fast=false){
  this.fast=fast&&this.bank.fidelity!=="hd";const plan=slots(this.bank);if(this.bank.fidelity==="hd"){let done=0;for(const s of plan){assertActive(signal);const a=await getAttack(this.bank.id,s);assertActive(signal);this.attacks.set(sampleId(this.bank.id,s),this.pcmBuffer(a));progress(++done,plan.length);}return {loaded:done,total:plan.length};}const example=await getSample(this.bank.id,plan[0]);assertActive(signal);
  const bytesPerSlot=Math.max(example.pcm.length*4,Math.ceil(this.bank.seconds*example.rate*8)),max=Math.max(2,Math.floor(92*1024*1024/bytesPerSlot));
  let list=plan;
  if(plan.length>max){const evenly=(values:number[],count:number)=>count>=values.length?values:count===1?[values[Math.floor(values.length/2)]]:Array.from({length:count},(_,i)=>values[Math.round(i*(values.length-1)/(count-1))]);
   // Prioritize keyboard coverage, then dynamics. Keep both pedal states.
   const vCount=Math.max(1,Math.min(this.bank.velocities.length,Math.floor(max/Math.max(8,Math.min(this.bank.notes.length,12)*2))));
   const notes=evenly(this.bank.notes,Math.max(1,Math.min(this.bank.notes.length,Math.floor(max/(2*vCount))))),velocities=evenly(this.bank.velocities,vCount);
   list=[false,true].flatMap(sustain=>velocities.flatMap(velocity=>notes.map(note=>({note,velocity,sustain}))));
  }
  let done=0;for(const s of list){assertActive(signal);await this.buffer(s);progress(++done,list.length);}
  this.warmSlots=list.filter(s=>this.cache.has(sampleId(this.bank.id,s)));
  if(!this.warmSlots.length)throw Error("Impossible de précharger la banque.");
  return {loaded:this.warmSlots.length,total:plan.length};
 }
 private readySlot(note:number,velocity:number,sustain:boolean){
  if(!this.fast)return selectSlot(this.bank,note,velocity,sustain);
  const candidates=this.warmSlots.filter(s=>s.sustain===sustain&&this.cache.has(sampleId(this.bank.id,s)));
  const list=candidates.length?candidates:this.warmSlots;
  return list.reduce((best,s)=>Math.abs(s.note-note)*256+Math.abs(s.velocity-velocity)<Math.abs(best.note-note)*256+Math.abs(best.velocity-velocity)?s:best);
 }
 private stopVoice(v:Voice,at=0){try{v.source.stop(at);}catch{}try{v.tail?.stop(at);}catch{}}
 private cleanupVoice(v:Voice,key:string){this.tails.delete(v);v.source.disconnect();v.tail?.disconnect();v.attackGain?.disconnect();v.tailGain?.disconnect();v.gain.disconnect();if(this.voices.get(key)===v){this.voices.delete(key);this.requests.delete(key);this.released.delete(key);}}
 private release(key:string,fast=false){const v=this.voices.get(key);this.voices.delete(key);this.requests.delete(key);this.released.delete(key);if(!v)return;const t=this.ctx.currentTime,note=Number(key.split(":")[1]),decay=fast?.012:this.bank.fidelity==="hd"?.065+(108-note)/88*.095:.045;v.gain.gain.cancelScheduledValues(t);v.gain.gain.setTargetAtTime(0,t,decay);v.released=true;this.stopVoice(v,t+decay*5);}
 async noteOn(ch:number,note:number,velocity:number){if(this.disposed)return;const key=ch+":"+note;this.release(key,true);const token=++this.seq;this.requests.set(key,token);const actualVelocity=this.soft.has(ch)?Math.max(1,Math.round(velocity*.8)):velocity;const slot=this.readySlot(note,actualVelocity,this.sustain.has(ch)),id=sampleId(this.bank.id,slot);try{
  const cached=this.cache.get(id),attack=this.attacks.get(id),b=cached||attack||await this.buffer(slot);if(this.disposed||this.requests.get(key)!==token||this.ctx.state!=="running")return;
  if(this.tails.size>=48){const old=[...this.tails].sort((a,b)=>a.started-b.started)[0];for(const [k,v] of this.voices)if(v===old){this.voices.delete(k);this.requests.delete(k);this.released.delete(k);}this.stopVoice(old);}
  const source=this.ctx.createBufferSource(),gain=this.ctx.createGain(),ratio=2**((note-slot.note)/12);source.buffer=b;source.playbackRate.value=ratio;gain.gain.value=Math.max(.08,Math.min(1.65,(actualVelocity/slot.velocity)**1.1))*.6;
  gain.connect(this.output);const v:Voice={source,gain,started:this.ctx.currentTime,released:false,ratio};this.voices.set(key,v);this.tails.add(v);
  if(!cached&&attack){const ag=this.ctx.createGain();v.attackGain=ag;source.connect(ag).connect(gain);source.onended=()=>{source.disconnect();ag.disconnect();if(!v.tail)this.cleanupVoice(v,key);};source.start(v.started);
   // All attacks are resident; stream the exact full sample and crossfade at the same playback position.
   void this.buffer(slot).then(full=>{if(this.disposed||v.released||this.voices.get(key)!==v||this.ctx.state!=="running")return;
    const now=this.ctx.currentTime,at=Math.max(now+.005,v.started+.01),offset=(at-v.started)*ratio,remain=b.duration/ratio-(at-v.started);
    if(remain<.012||offset>=full.duration){this.onError("Lecture disque trop lente : une fin de note a été tronquée.");return;}
    const tail=this.ctx.createBufferSource(),tg=this.ctx.createGain(),fade=Math.min(.025,remain*.8);tail.buffer=full;tail.playbackRate.value=ratio;tg.gain.setValueAtTime(0,at);tg.gain.linearRampToValueAtTime(1,at+fade);ag.gain.setValueAtTime(1,at);ag.gain.linearRampToValueAtTime(0,at+fade);tail.connect(tg).connect(gain);v.tail=tail;v.tailGain=tg;tail.onended=()=>this.cleanupVoice(v,key);tail.start(at,offset);
   }).catch(e=>{if(!this.disposed&&!v.released)this.onError((e as Error).message);});
  }else{source.connect(gain);source.onended=()=>this.cleanupVoice(v,key);source.start(v.started);}
 }catch(e){if(!this.disposed)this.onError((e as Error).message);}}
 message(data:number[]){const [s,p,v]=data,kind=s&240,ch=s&15,key=ch+":"+p;if(kind===144&&v>0){void this.noteOn(ch,p,v);}else if(kind===128||kind===144){if(this.sustain.has(ch))this.released.add(key);else this.release(key);}else if(kind===176&&p===64){if(v>=64)this.sustain.add(ch);else{this.sustain.delete(ch);for(const k of [...this.released])if(k.startsWith(ch+":"))this.release(k);}}else if(kind===176&&p===67){if(v>=64)this.soft.add(ch);else this.soft.delete(ch);}else if(kind===176&&(p===120||p===123||p===121))this.panic();}
 panic(){this.requests.clear();this.released.clear();this.sustain.clear();this.soft.clear();this.voices.clear();for(const v of this.tails)this.stopVoice(v);this.tails.clear();}
 dispose(){this.disposed=true;this.panic();this.cache.clear();this.attacks.clear();this.bytes=0;}
}
