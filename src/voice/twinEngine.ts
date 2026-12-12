import {openDB,type DBSchema} from "idb";

export type TwinRecipe="felt"|"lofi"|"reverse"|"crystal"|"mechanics";
export type TwinBank={id:string;name:string;created:number;notes:number[];velocities:number[];seconds:number;channel:number;source:string;recipe?:TwinRecipe;amount?:number;parent?:string};
export type TwinSlot={note:number;velocity:number;sustain:boolean};
export type TwinSample=TwinSlot&{id:string;bank:string;rate:number;pcm:Int16Array};
interface Schema extends DBSchema{banks:{key:string;value:TwinBank};samples:{key:string;value:TwinSample;indexes:{bank:string}}}
let db:ReturnType<typeof openDB<Schema>>|undefined;
const database=()=>db??=openDB<Schema>("morpho-twin-v1",1,{upgrade(d){d.createObjectStore("banks",{keyPath:"id"});d.createObjectStore("samples",{keyPath:"id"}).createIndex("bank","bank");}});
export const banks=async()=> (await (await database()).getAll("banks")).sort((a,b)=>b.created-a.created);
export const saveBank=async(b:TwinBank)=>{await (await database()).put("banks",b);};
export const slots=(b:TwinBank):TwinSlot[]=>[false,true].flatMap(sustain=>b.velocities.flatMap(velocity=>b.notes.map(note=>({note,velocity,sustain}))));
export const sampleId=(bank:string,s:TwinSlot)=>[bank,s.note,s.velocity,+s.sustain].join(":");
export const keys=async(bank:string)=>new Set(await (await database()).getAllKeysFromIndex("samples","bank",bank));
export const getSample=async(bank:string,s:TwinSlot)=>{const a=await (await database()).get("samples",sampleId(bank,s));if(!a)throw Error("Échantillon manquant.");return a;};
export const putSample=async(s:TwinSample)=>{await (await database()).put("samples",s);};
export async function deleteBank(id:string){const d=await database(),tx=d.transaction(["banks","samples"],"readwrite");let c=await tx.objectStore("samples").index("bank").openCursor(id);while(c){await c.delete();c=await c.continue();}await tx.objectStore("banks").delete(id);await tx.done;}
export function newBank(name:string,quality:"test"|"express"|"full",source:string,channel:number):TwinBank{
 const notes=quality==="test"?[48,60,72,84]:quality==="full"?Array.from({length:88},(_,i)=>21+i):Array.from(new Set([...Array.from({length:22},(_,i)=>21+i*4),108]));
 return {id:crypto.randomUUID(),name:name.trim().slice(0,70)||"Mon piano",created:Date.now(),notes,velocities:quality==="test"?[48,100]:[32,76,116],seconds:quality==="test"?2:4,channel,source};
}
export function selectSlot(b:TwinBank,note:number,velocity:number,sustain:boolean):TwinSlot{
 const nearest=(values:number[],target:number)=>values.reduce((a,v)=>Math.abs(v-target)<Math.abs(a-target)?v:a);
 return {note:nearest(b.notes,note),velocity:nearest(b.velocities,velocity),sustain};
}
export function packSample(channels:Float32Array[],rate:number,bank:string,slot:TwinSlot):TwinSample{
 let peak=0,first=-1,noisePower=0;const n=channels[0].length,baseline=Math.min(n,Math.round(rate*.08));
 for(let i=0;i<baseline;i++)noisePower+=(channels[0][i]**2+channels[1][i]**2)/2;
 const noise=Math.sqrt(noisePower/Math.max(1,baseline));
 for(let i=baseline;i<n;i++)peak=Math.max(peak,Math.abs(channels[0][i]),Math.abs(channels[1][i]));
 if(!Number.isFinite(peak)||peak<Math.max(.0005,noise*5))throw Error("Aucun son distinct du bruit détecté. Vérifie le timbre, le canal MIDI et l’entrée audio.");
 if(peak>=.995)throw Error("Entrée saturée. Baisse le niveau de capture.");
 const threshold=Math.max(.00025,peak*.003,noise*5);
 for(let i=baseline;i<n;i++)if(Math.max(Math.abs(channels[0][i]),Math.abs(channels[1][i]))>=threshold){first=i;break;}
 if(first<0)throw Error("Attaque non détectée.");
 const start=Math.max(0,first-Math.round(rate*.003)),pcm=new Int16Array((n-start)*2);
 for(let i=start;i<n;i++){const fade=Math.min(1,(n-i)/Math.max(1,rate*.03));for(let c=0;c<2;c++)pcm[(i-start)*2+c]=Math.round(Math.max(-1,Math.min(1,channels[c][i]*fade))*32767);}
 return {...slot,id:sampleId(bank,slot),bank,rate,pcm};
}
const abortError=()=>new DOMException("Interrompu. Les notes déjà capturées sont conservées.","AbortError");
export function assertActive(signal:AbortSignal){if(signal.aborted||document.hidden)throw abortError();}
export function wait(ms:number,signal:AbortSignal){return new Promise<void>((resolve,reject)=>{if(signal.aborted){reject(abortError());return;}const cancel=()=>{clearTimeout(timer);reject(abortError());};const timer=setTimeout(()=>{signal.removeEventListener("abort",cancel);resolve();},ms);signal.addEventListener("abort",cancel,{once:true});});}
export async function scanNote(ctx:AudioContext,input:AudioNode,out:MIDIOutput,b:TwinBank,slot:TwinSlot,signal:AbortSignal){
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
   node.port.onmessage=e=>{const d=e.data;if(d.id!==id)return;try{assertActive(signal);if(out.state!=="connected"||ctx.state!=="running")throw Error("Connexion interrompue.");if(d.started&&!started){started=true;noteStart=setTimeout(()=>{try{assertActive(signal);out.send([0xb0|channel,64,slot.sustain?127:0]);out.send([0x90|channel,slot.note,slot.velocity]);noteOff=setTimeout(()=>{try{out.send([0x80|channel,slot.note,0]);}catch{}},slot.sustain?450:Math.max(600,b.seconds*1000-850));}catch(e){finish(e);}},150);}
    if(d.channels){const count=d.channels[0].length;if(offset+count>n)throw Error("Bloc audio invalide.");for(let c=0;c<2;c++)channels[c].set(d.channels[c],offset);offset+=count;}if(d.done)finish();
   }catch(e){finish(e);}};
   try{assertActive(signal);node.port.postMessage({type:"start",id,frame:Math.ceil((ctx.currentTime+.12)*rate),frames:n});}catch(e){finish(e);}
  });
  return packSample(channels,rate,b.id,slot);
 }finally{reset();try{input.disconnect(node);}catch{}node.disconnect();silent.disconnect();node.port.close();}
}
export const recipeNames:Record<TwinRecipe,string>={felt:"Velours · feutré",lofi:"Cassette · lo-fi",reverse:"Miroir · inversé",crystal:"Cristal · octave",mechanics:"Atelier · mécanique"};
export function forgeSample(s:TwinSample,bank:string,recipe:TwinRecipe,amount:number):TwinSample{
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
type Voice={source:AudioBufferSourceNode;gain:GainNode;started:number;released:boolean};
export class TwinPlayer{
 private cache=new Map<string,AudioBuffer>();private pending=new Map<string,Promise<AudioBuffer>>();private voices=new Map<string,Voice>();private tails=new Set<Voice>();private requests=new Map<string,number>();private released=new Set<string>();private sustain=new Set<number>();private soft=new Set<number>();private seq=0;private disposed=false;private bytes=0;
 constructor(private ctx:AudioContext,private output:AudioNode,private bank:TwinBank,private onError:(message:string)=>void){}
 private async buffer(s:TwinSlot){const id=sampleId(this.bank.id,s),old=this.cache.get(id);if(old){this.cache.delete(id);this.cache.set(id,old);return old;}let p=this.pending.get(id);if(!p){p=getSample(this.bank.id,s).then(a=>{if(this.disposed)throw Error("Instrument fermé.");const b=this.ctx.createBuffer(2,a.pcm.length/2,a.rate);for(let c=0;c<2;c++){const ch=b.getChannelData(c);for(let i=0;i<ch.length;i++)ch[i]=a.pcm[i*2+c]/32768;}const bytes=b.length*8;while(this.bytes+bytes>96*1024*1024&&this.cache.size){const key=this.cache.keys().next().value!;this.bytes-=this.cache.get(key)!.length*8;this.cache.delete(key);}this.cache.set(id,b);this.bytes+=bytes;return b;}).finally(()=>this.pending.delete(id));this.pending.set(id,p);}return p;}
 async warm(progress:(n:number,total:number)=>void,signal:AbortSignal){const list=slots(this.bank).sort((a,b)=>Math.abs(b.note-60)-Math.abs(a.note-60));let done=0;for(const s of list){assertActive(signal);if(list.length>180&&Math.abs(s.note-60)>12)continue;await this.buffer(s);progress(++done,list.length);} }
 private release(key:string,fast=false){const v=this.voices.get(key);this.voices.delete(key);this.requests.delete(key);this.released.delete(key);if(!v)return;const t=this.ctx.currentTime;v.gain.gain.cancelScheduledValues(t);v.gain.gain.setTargetAtTime(0,t,fast?.012:.045);try{v.source.stop(t+(fast?.06:.22));}catch{}v.released=true;}
 async noteOn(ch:number,note:number,velocity:number){if(this.disposed)return;const key=ch+":"+note;this.release(key,true);const token=++this.seq;this.requests.set(key,token);const actualVelocity=this.soft.has(ch)?Math.max(1,Math.round(velocity*.8)):velocity;const slot=selectSlot(this.bank,note,actualVelocity,this.sustain.has(ch));try{const b=await this.buffer(slot);if(this.disposed||this.requests.get(key)!==token||this.ctx.state!=="running")return;
  if(this.tails.size>=48){const old=[...this.tails].sort((a,b)=>a.started-b.started)[0];for(const [k,v] of this.voices)if(v===old){this.voices.delete(k);this.requests.delete(k);this.released.delete(k);}try{old.source.stop();}catch{}}
  const source=this.ctx.createBufferSource(),gain=this.ctx.createGain();source.buffer=b;source.playbackRate.value=2**((note-slot.note)/12);gain.gain.value=Math.max(.12,Math.min(1.65,(actualVelocity/slot.velocity)**.75))*.6;source.connect(gain).connect(this.output);const v={source,gain,started:this.ctx.currentTime,released:false};this.voices.set(key,v);this.tails.add(v);source.onended=()=>{this.tails.delete(v);source.disconnect();gain.disconnect();if(this.voices.get(key)===v){this.voices.delete(key);this.requests.delete(key);this.released.delete(key);}};source.start();
 }catch(e){if(!this.disposed)this.onError((e as Error).message);}}
 message(data:number[]){const [s,p,v]=data,kind=s&240,ch=s&15,key=ch+":"+p;if(kind===144&&v>0){void this.noteOn(ch,p,v);}else if(kind===128||kind===144){if(this.sustain.has(ch))this.released.add(key);else this.release(key);}else if(kind===176&&p===64){if(v>=64)this.sustain.add(ch);else{this.sustain.delete(ch);for(const k of [...this.released])if(k.startsWith(ch+":"))this.release(k);}}else if(kind===176&&p===67){if(v>=64)this.soft.add(ch);else this.soft.delete(ch);}else if(kind===176&&(p===120||p===123||p===121))this.panic();}
 panic(){this.requests.clear();this.released.clear();this.sustain.clear();this.soft.clear();this.voices.clear();for(const v of this.tails)try{v.source.stop();}catch{}this.tails.clear();}
 dispose(){this.disposed=true;this.panic();this.cache.clear();this.bytes=0;}
}
