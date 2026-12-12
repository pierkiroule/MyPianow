export type AcousticProbe={noise:number;first:number;second:number;firstHeard:boolean;secondHeard:boolean;source:string};
export type IdentityReply={manufacturer:string;family:string;model:string;revision:string};
const hex=(xs:number[])=>xs.map(n=>n.toString(16).padStart(2,"0").toUpperCase()).join(" ");
export function decodeIdentity(data:number[]):IdentityReply|null{
 if(data[0]!==240||data[1]!==126||data[3]!==6||data[4]!==2||data.at(-1)!==247)return null;
 const n=data[5]===0?3:1,p=5+n;if(data.length!==p+9)return null;
 const id=data.slice(5,p),known:Record<number,string>={65:"Roland",66:"Korg",67:"Yamaha",68:"Casio",64:"Kawai"};
 return {manufacturer:n===1?known[id[0]]||hex(id):hex(id),family:hex(data.slice(p,p+2)),model:hex(data.slice(p+2,p+4)),revision:hex(data.slice(p+4,p+8))};
}
export async function identityProbe(input:MIDIInput,output:MIDIOutput,signal:AbortSignal):Promise<IdentityReply|null>{
 if(typeof navigator.requestMIDIAccess!=="function")throw Error("Web MIDI indisponible.");
 const access=await navigator.requestMIDIAccess({sysex:true});
 const i=access.inputs.get(input.id),o=access.outputs.get(output.id);if(!i||!o)throw Error("Les ports SysEx n’ont pas été retrouvés.");
 await i.open();await o.open();if(signal.aborted)return null;
 return new Promise((resolve,reject)=>{let timer:ReturnType<typeof setTimeout>;
 const finish=(r:IdentityReply|null)=>{clearTimeout(timer);i.removeEventListener("midimessage",receive);signal.removeEventListener("abort",cancel);resolve(r);};
 const receive=(e:MIDIMessageEvent)=>{const r=decodeIdentity(Array.from(e.data||[]));if(r)finish(r);};
 const cancel=()=>finish(null);timer=setTimeout(()=>finish(null),1700);i.addEventListener("midimessage",receive);signal.addEventListener("abort",cancel,{once:true});
 try{o.send([240,126,127,6,1,247]);}catch(e){finish(null);reject(e);}
 });
}
const sleep=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));
export async function acousticProbe(out:MIDIOutput,primary:number,echo:number,signal:AbortSignal,deviceId?:string):Promise<AcousticProbe>{
 if(!navigator.mediaDevices?.getUserMedia)throw Error("Capture audio indisponible.");
 const ctx=new AudioContext(),resume=ctx.resume();void resume.catch(()=>{});
 let stream:MediaStream|undefined,source:MediaStreamAudioSourceNode|undefined,analyser:AnalyserNode|undefined;
 const check=()=>{if(signal.aborted||document.hidden||out.state!=="connected")throw Error("Sondage interrompu.");};
 try{stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false,...(deviceId?{deviceId:{exact:deviceId}}:{})}});check();await resume;source=ctx.createMediaStreamSource(stream);analyser=ctx.createAnalyser();analyser.fftSize=2048;source.connect(analyser);
 const samples=new Float32Array(analyser.fftSize);const windowRms=async(ms:number)=>{const end=performance.now()+ms;let best=0;while(performance.now()<end){check();analyser!.getFloatTimeDomainData(samples);let sum=0;for(const x of samples)sum+=x*x;best=Math.max(best,Math.sqrt(sum/samples.length));await sleep(35);}return best;};
 await sleep(200);const noise=await windowRms(350);
 const tone=async(ch:number,n:number)=>{check();out.send([144+ch,n,62]);try{return await windowRms(380);}finally{try{out.send([128+ch,n,64]);}catch{}}};
 const first=await tone(primary,60);await sleep(800);const second=await tone(echo,67);const threshold=Math.max(.0015,noise*3);
 return {noise,first,second,firstHeard:first>threshold,secondHeard:second>threshold,source:stream.getAudioTracks()[0]?.label||"Entrée audio"};
 }finally{source?.disconnect();analyser?.disconnect();stream?.getTracks().forEach(t=>t.stop());await ctx.close().catch(()=>{});}
}
