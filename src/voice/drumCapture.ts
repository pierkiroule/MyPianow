import type {LiveRack} from "./liveRack";
import {isLoopUsb} from "./looperUsb";
import type {DrumSample} from "./drumEngine";
export async function phoneMicrophones(){
 const list=()=>navigator.mediaDevices.enumerateDevices();
 let devices=await list();
 if(!devices.some(d=>d.kind==="audioinput"&&d.label)){
  const probe=await navigator.mediaDevices.getUserMedia({video:false,audio:true});
  try{devices=await list();}finally{probe.getTracks().forEach(t=>t.stop());}
 }
 return devices.filter(d=>d.kind==="audioinput"&&d.deviceId&&d.deviceId!=="default"&&d.deviceId!=="communications"&&d.label&&!isLoopUsb(d));
}
export async function capturePad(ctx:AudioContext,slot:number,rack:LiveRack|null,mic:string|null,signal:AbortSignal,onReady:()=>void):Promise<DrumSample>{
 let stream:MediaStream|undefined,source:AudioNode|undefined,node:AudioWorkletNode|undefined,silent:GainNode|undefined,owned=false;
 try{
  if(signal.aborted)throw new DOMException("Annulé","AbortError");
  if(mic!==null){
   if(!mic)throw Error("Choisis un microphone.");
   const devices=await navigator.mediaDevices.enumerateDevices(),d=devices.find(x=>x.deviceId===mic&&x.kind==="audioinput");
   if(!d||isLoopUsb(d)||!d.label)throw Error("Microphone non identifié.");
   stream=await navigator.mediaDevices.getUserMedia({video:false,audio:{deviceId:{exact:mic},echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
   const track=stream.getAudioTracks()[0];if(!track||track.getSettings().deviceId!==mic||isLoopUsb({deviceId:mic,label:track.label}))throw Error("Microphone demandé non confirmé.");
   source=ctx.createMediaStreamSource(stream);owned=true;
  }else{if(!rack)throw Error("Connecte le piano USB.");source=rack.pianoTap;}
  await ctx.audioWorklet.addModule(import.meta.env.BASE_URL+"piano-record-v2.worklet.js");
  node=new AudioWorkletNode(ctx,"pianow-record-v2",{numberOfInputs:1,numberOfOutputs:1,channelCount:2,channelCountMode:"explicit",outputChannelCount:[2]});
  if(mic===null&&rack){for(const key of ["width","ceiling"])node.parameters.get(key)!.value=rack.output.parameters.get(key)!.value;}
  silent=ctx.createGain();silent.gain.value=0;source.connect(node);node.connect(silent).connect(ctx.destination);
  if(signal.aborted)throw new DOMException("Annulé","AbortError");
  const worklet=node,id=crypto.randomUUID();
  return await new Promise<DrumSample>((resolve,reject)=>{
   let finished=false,started=false,timer:ReturnType<typeof setTimeout>,watch:ReturnType<typeof setTimeout>;
   const parts:Float32Array[][]=[];let frames=0;
   const limit=Math.floor(ctx.sampleRate*8);
   const cleanup=()=>{clearTimeout(timer);clearTimeout(watch);signal.removeEventListener("abort",stop);document.removeEventListener("visibilitychange",hidden);stream?.getAudioTracks()[0]?.removeEventListener("ended",fail);worklet.port.onmessage=null;};
   const end=(error?:Error)=>{if(finished)return;finished=true;cleanup();if(error){reject(error);return;}const n=Math.min(frames,limit);if(n<ctx.sampleRate*.08){reject(Error("Sample trop court."));return;}const channels=[new Float32Array(n),new Float32Array(n)];let at=0;for(const p of parts){const count=Math.min(n-at,p[0].length);if(count<=0)break;for(let c=0;c<2;c++)channels[c].set(p[c].subarray(0,count),at);at+=count;}let peak=0;for(const c of channels)for(const v of c)peak=Math.max(peak,Math.abs(v));if(peak<.0005){reject(Error("Aucun signal détecté."));return;}resolve({slot,name:mic===null?"Piano FX":"Micro",rate:ctx.sampleRate,channels});};
   const stop=()=>{if(!started){end(Error("Capture annulée."));return;}worklet.port.postMessage({type:"stop",id});clearTimeout(timer);clearTimeout(watch);watch=setTimeout(()=>end(Error("Capture interrompue.")),2000);};
   const fail=()=>end(Error("Source audio interrompue."));
   const hidden=()=>{if(document.hidden)fail();};
   signal.addEventListener("abort",stop,{once:true});document.addEventListener("visibilitychange",hidden);stream?.getAudioTracks()[0]?.addEventListener("ended",fail,{once:true});
   worklet.onprocessorerror=fail;
   worklet.port.onmessage=e=>{const d=e.data;if(d.id!==id)return;if(d.started){started=true;onReady();clearTimeout(watch);timer=setTimeout(stop,8000);watch=setTimeout(fail,11000);}if(d.channels){parts.push(d.channels);frames+=d.channels[0].length;}if(d.done)end(d.reason?Error(d.reason):undefined);};
   watch=setTimeout(fail,2000);worklet.port.postMessage({type:"start",id});
  });
 }finally{
  if(source&&node)try{source.disconnect(node);}catch{}
  if(owned)source?.disconnect();node?.disconnect();silent?.disconnect();stream?.getTracks().forEach(t=>t.stop());
 }
}
