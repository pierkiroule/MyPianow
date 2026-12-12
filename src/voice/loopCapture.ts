import {layerFrames} from "./morphoLoop";
import type {LoopSet} from "./morphoLoop";
export async function captureLoop(ctx:AudioContext,input:AudioNode,p:LoopSet,index:number,signal:AbortSignal,onSchedule:(at:number)=>void,onStart:()=>void,delayMs=0){
 await ctx.audioWorklet.addModule(import.meta.env.BASE_URL+"morpho-loop-capture.worklet.js");if(signal.aborted||document.hidden||ctx.state!=="running")throw Error("Capture annulée.");
 const rate=ctx.sampleRate,n=layerFrames(p,index,rate),out=ctx.createBuffer(2,n,rate),node=new AudioWorkletNode(ctx,"morpho-loop-capture",{numberOfInputs:1,numberOfOutputs:1,channelCount:2,channelCountMode:"explicit",outputChannelCount:[2]}),silent=ctx.createGain();silent.gain.value=0;input.connect(node);node.connect(silent).connect(ctx.destination);
 try{return await new Promise<AudioBuffer>((resolve,reject)=>{let offset=0,done=false,timer:ReturnType<typeof setTimeout>;const id=crypto.randomUUID();
 const finish=(error?:Error)=>{if(done)return;done=true;clearTimeout(timer);signal.removeEventListener("abort",cancel);document.removeEventListener("visibilitychange",hidden);node.port.onmessage=null;node.port.postMessage({type:"stop"});if(error)reject(error);else if(offset!==n)reject(Error("Capture audio incomplète."));else resolve(out);};
 const cancel=()=>finish(Error("Capture annulée.")),hidden=()=>{if(document.hidden)cancel();};signal.addEventListener("abort",cancel,{once:true});document.addEventListener("visibilitychange",hidden);node.onprocessorerror=()=>finish(Error("Capture audio interrompue."));
 node.port.onmessage=e=>{const d=e.data;if(d.id!==id)return;if(d.started)onStart();if(d.channels){const count=d.channels[0].length;if(offset+count>n){finish(Error("Capture invalide."));return;}for(let c=0;c<2;c++)out.getChannelData(c).set(d.channels[c],offset);offset+=count;}if(d.done)finish();};
 const countIn=4*60/p.bpm+.12,start=Math.ceil((ctx.currentTime+countIn)*rate),frame=start+Math.round(Math.max(0,Math.min(500,delayMs))*rate/1000);timer=setTimeout(()=>finish(Error("Capture audio interrompue.")),(n/rate+countIn+3)*1000);
 try{node.port.postMessage({type:"start",id,frame,frames:n});onSchedule(start/rate);}catch(e){finish(e instanceof Error?e:Error(String(e)));}
 });}finally{try{input.disconnect(node);}catch{}node.disconnect();silent.disconnect();}
}
