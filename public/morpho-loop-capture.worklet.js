// Sample-accurate capture of a single piano/FX layer, not the accompaniment bus.
class MorphoLoopCapture extends AudioWorkletProcessor{
 constructor(){super();this.take=null;this.port.onmessage=e=>{const m=e.data;if(m.type==="start"&&!this.take&&Number.isInteger(m.frame)&&Number.isInteger(m.frames)&&m.frames>0&&m.frames<=sampleRate*48){this.take={id:m.id,start:m.frame,total:m.frames,written:0,n:0,parts:[new Float32Array(4096),new Float32Array(4096)]};}else if(m.type==="stop"){this.take=null;}};}
 flush(t){if(!t.n)return;const channels=t.parts.map(a=>a.slice(0,t.n));this.port.postMessage({id:t.id,channels},channels.map(a=>a.buffer));t.n=0;}
 process(inputs,outputs){const out=outputs[0];if(!out?.length)return true;const t=this.take;if(!t)return true;const a=inputs[0];for(let i=0;i<out[0].length;i++){if(currentFrame+i<t.start)continue;if(!t.written)this.port.postMessage({id:t.id,started:true});const l=a?.[0]?.[i]||0,r=a?.[1]?.[i]??l;t.parts[0][t.n]=l;t.parts[1][t.n]=r;t.n++;t.written++;if(t.n===4096)this.flush(t);if(t.written>=t.total){this.flush(t);this.take=null;this.port.postMessage({id:t.id,done:true});break;}}return true;}
}
registerProcessor("morpho-loop-capture",MorphoLoopCapture);
