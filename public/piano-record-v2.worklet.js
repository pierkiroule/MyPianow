// Linked stereo look-ahead limiter. Capture and monitor receive the same PCM.
class PianowRecord extends AudioWorkletProcessor {
 static get parameterDescriptors(){return [
  {name:"width",defaultValue:1,minValue:0,maxValue:1.5,automationRate:"k-rate"},
  {name:"ceiling",defaultValue:Math.pow(10,-2/20),minValue:.1,maxValue:1,automationRate:"k-rate"}
 ];}
 constructor(options){super();this.fast=options?.processorOptions?.lookahead===false;this.take=null;this.gain=1;this.release=Math.exp(-1/(.12*sampleRate));
  this.delay=Math.max(1,Math.round(sampleRate*.005));this.left=new Float32Array(this.delay);this.right=new Float32Array(this.delay);this.index=0;
  // Monotonic queue: peak of the entire look-ahead window in amortized O(1).
  this.capacity=this.delay+2;this.peaks=new Float32Array(this.capacity);this.indices=new Float64Array(this.capacity);this.head=0;this.tail=0;this.frame=0;this.meterFrames=0;this.meterPeak=0;this.reduction=0;
  this.port.onmessage=e=>{
   const m=e.data;
   if(m.type==="start"&&!this.take){this.take={id:m.id,n:0,total:0,parts:[new Float32Array(8192),new Float32Array(8192)],limit:Math.floor(sampleRate*Math.max(.1,Math.min(600,Number.isFinite(m.seconds)?m.seconds:180))),stopAfter:0,stopReason:""};this.port.postMessage({id:m.id,started:true,at:currentTime});}
   if(m.type==="stop"&&this.take?.id===m.id){if(m.reason)this.finish(m.reason);else if(this.fast)this.finish("");else{this.take.stopAfter=this.delay;this.take.stopReason="";}}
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
   const a=mid+side,b=mid-side,peak=Math.max(Math.abs(a),Math.abs(b)),frame=this.frame++;
   while(this.head!==this.tail&&this.indices[this.head]<frame-this.delay)this.head=(this.head+1)%this.capacity;
   while(this.head!==this.tail){const prev=(this.tail+this.capacity-1)%this.capacity;if(this.peaks[prev]>peak)break;this.tail=prev;}
   this.peaks[this.tail]=peak;this.indices[this.tail]=frame;this.tail=(this.tail+1)%this.capacity;
   const max=this.fast?peak:this.peaks[this.head],target=max>ceiling?ceiling/max:1;
   this.gain=Math.min(target,1-(1-this.gain)*this.release);
   const x=this.fast?a*this.gain:this.left[this.index]*this.gain,y=this.fast?b*this.gain:this.right[this.index]*this.gain;
   this.left[this.index]=a;this.right[this.index]=b;this.index=(this.index+1)%this.delay;
   out[0][i]=x;if(out[1])out[1][i]=y;
   this.meterPeak=Math.max(this.meterPeak,Math.abs(x),Math.abs(y));this.reduction=Math.max(this.reduction,-20*Math.log10(Math.max(1e-8,this.gain)));
   if(++this.meterFrames>=sampleRate/10){this.port.postMessage({meter:true,peak:this.meterPeak,reduction:this.reduction});this.meterFrames=0;this.meterPeak=0;this.reduction=0;}
   const t=this.take;if(!t)continue;
   t.parts[0][t.n]=x;t.parts[1][t.n]=y;t.n++;t.total++;
   if(t.n===8192)this.flush();
   if(t.total>=t.limit)this.finish("Durée maximale atteinte");else if(t.stopAfter>0&&--t.stopAfter===0)this.finish(t.stopReason);
  }return true;
 }
}
registerProcessor("pianow-record-v2",PianowRecord);
