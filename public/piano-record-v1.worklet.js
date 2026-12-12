// Post-FX stereo processor and lossless PCM recorder. No microphone fallback.
class PianowRecord extends AudioWorkletProcessor {
 static get parameterDescriptors(){return [
  {name:"width",defaultValue:1,minValue:0,maxValue:1.5,automationRate:"k-rate"},
  {name:"ceiling",defaultValue:Math.pow(10,-1/20),minValue:.1,maxValue:1,automationRate:"k-rate"}
 ];}
 constructor(){super();this.take=null;this.gain=1;this.release=Math.exp(-1/(.08*sampleRate));
  this.port.onmessage=e=>{
   const m=e.data;
   if(m.type==="start"&&!this.take){this.take={id:m.id,n:0,total:0,parts:[new Float32Array(8192),new Float32Array(8192)],limit:Math.floor(sampleRate*180)};this.port.postMessage({id:m.id,started:true});}
   if(m.type==="stop"&&this.take?.id===m.id)this.finish(m.reason||"");
  };
 }
 flush(){const t=this.take;if(!t||!t.n)return;const channels=t.parts.map(a=>a.slice(0,t.n));this.port.postMessage({id:t.id,channels},channels.map(a=>a.buffer));t.n=0;}
 finish(reason){const t=this.take;if(!t)return;this.flush();this.take=null;this.port.postMessage({id:t.id,done:true,frames:t.total,reason});}
 process(inputs,outputs,params){
  const input=inputs[0],out=outputs[0];if(!out?.length)return true;
  const width=params.width[0],ceiling=params.ceiling[0],size=out[0].length;
  if(this.take&&!input?.[0])this.finish("Signal audio interrompu");
  for(let i=0;i<size;i++){
   const l=input?.[0]?.[i]||0,r=input?.[1]?.[i]??l;
   const mid=(l+r)*.5,side=(l-r)*.5*width;
   let a=mid+side,b=mid-side;
   const peak=Math.max(Math.abs(a),Math.abs(b)),target=peak>ceiling?ceiling/peak:1;
   this.gain=Math.min(target,1-(1-this.gain)*this.release);
   a*=this.gain;b*=this.gain;
   out[0][i]=a;if(out[1])out[1][i]=b;
   const t=this.take;if(!t)continue;
   t.parts[0][t.n]=a;t.parts[1][t.n]=b;t.n++;t.total++;
   if(t.n===8192)this.flush();
   if(t.total>=t.limit)this.finish("Durée maximale atteinte");
  }return true;
 }
}
registerProcessor("pianow-record-v1",PianowRecord);
