import {iterateRecordingChunks} from "./recordingStore";
import type {Recording} from "./recordingStore";
type Reply={ack?:boolean;blob?:Blob;error?:string};
export async function exportRecordingMp3(t:Recording,onProgress?:(fraction:number)=>void){
 const worker=new Worker(new URL("../audio/mp3Stream.worker.ts",import.meta.url),{type:"module"});
 function exchange(message:unknown,transfer:Transferable[]=[]){return new Promise<Reply>((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error("Encodage MP3 interrompu. Le WAV reste disponible.")),30000);
  worker.onmessage=(e:MessageEvent<Reply>)=>{clearTimeout(timer);e.data.error?reject(Error(e.data.error)):resolve(e.data);};
  worker.onerror=e=>{clearTimeout(timer);reject(Error(e.message||"Erreur encodeur MP3."));};worker.postMessage(message,transfer);
 });}
 try{await exchange({type:"init",rate:t.rate});let frames=0;for await(const channels of iterateRecordingChunks(t)){const n=channels[0].length;const copy=channels.map(c=>new Float32Array(c));await exchange({type:"block",channels:copy},copy.map(c=>c.buffer));frames+=n;onProgress?.(frames/t.frames);}const result=await exchange({type:"end"});if(!result.blob)throw Error("MP3 incomplet.");return result.blob;}finally{worker.terminate();}
}
