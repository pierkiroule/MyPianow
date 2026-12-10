// Capture exact audio-clock frames. Never emit input into the output graph.
class PianowLoopCapture extends AudioWorkletProcessor {
 constructor(){super();this.take=null;this.port.onmessage=e=>{
  const m=e.data;
  if(m.type==="start"){
   if(!Number.isSafeInteger(m.start)||!Number.isSafeInteger(m.end)||m.end<=m.start||m.end-m.start>sampleRate*30||currentFrame>m.start){
    this.port.postMessage({id:m.id,error:"Démarrage audio trop tardif. Réessaie."});return;
   }
   this.take={id:m.id,start:m.start,end:m.end,parts:[new Float32Array(4096),new Float32Array(4096)],n:0,total:0};
   this.port.postMessage({id:m.id,armed:true});
  }
  if(m.type==="finish"&&this.take?.id===m.id){
   if(m.end<currentFrame){this.port.postMessage({id:m.id,error:"Fin de capture reçue trop tard."});this.take=null;return;}
   this.take.end=Math.min(this.take.end,m.end);
  }
  if(m.type==="cancel"&&this.take?.id===m.id)this.take=null;
 };}
 flush(t){if(!t.n)return;const channels=t.parts.map(a=>a.slice(0,t.n));this.port.postMessage({id:t.id,channels},channels.map(a=>a.buffer));t.n=0;}
 process(inputs,outputs){
  for(const a of outputs[0])a.fill(0);
  const t=this.take;if(!t)return true;
  const input=inputs[0],size=outputs[0][0]?.length||128;
  const start=Math.max(0,t.start-currentFrame),end=Math.min(size,t.end-currentFrame);
  if(end>start&&(!input?.[0]||input[0].length<end)){
   this.port.postMessage({id:t.id,error:"Signal USB interrompu. Prise annulée."});this.take=null;return true;
  }
  for(let i=start;i<end;i++){
   for(let c=0;c<2;c++)t.parts[c][t.n]=input[c]?.[i]??input[0][i];
   t.n++;t.total++;if(t.n===4096)this.flush(t);
  }
  if(currentFrame+size>=t.end){this.flush(t);this.port.postMessage({id:t.id,done:true,frames:t.total});this.take=null;}
  return true;
 }
}
registerProcessor("pianow-loop-capture",PianowLoopCapture);
