export type LiveColour={tone:number;space:number;echo:number;drive:number};
export const defaultColour:LiveColour={tone:100,space:0,echo:0,drive:0};
export class TwinLive{
 readonly input:GainNode;
 private nodes:AudioNode[]=[];
 private tone:BiquadFilterNode;private wet:GainNode;private echo:GainNode;private feedback:GainNode;private shaper:WaveShaperNode;private dry:GainNode;private grit:GainNode;
 constructor(private ctx:AudioContext,output:AudioNode,colour:LiveColour){
  const gain=(v:number)=>{const n=ctx.createGain();n.gain.value=v;this.nodes.push(n);return n;};
  this.input=gain(1);this.tone=ctx.createBiquadFilter();this.nodes.push(this.tone);this.tone.type="lowpass";this.tone.Q.value=.15;
  this.dry=gain(1);this.grit=gain(0);this.shaper=ctx.createWaveShaper();this.nodes.push(this.shaper);
  const curve=new Float32Array(4096);for(let i=0;i<curve.length;i++)curve[i]=Math.tanh((i/(curve.length-1)*2-1)*3)/Math.tanh(3);this.shaper.curve=curve;
  const sum=gain(1);this.input.connect(this.tone);this.tone.connect(this.dry).connect(sum);this.tone.connect(this.shaper).connect(this.grit).connect(sum);sum.connect(output);
  this.wet=gain(0);this.wet.connect(output);
  for(const [seconds,level] of [[.031,.22],[.049,.19],[.073,.16],[.113,.13],[.179,.1],[.263,.08]]){const tap=ctx.createDelay(.4),g=gain(level);tap.delayTime.value=seconds;this.nodes.push(tap);sum.connect(tap).connect(g).connect(this.wet);}
  const delay=ctx.createDelay(1);this.nodes.push(delay);delay.delayTime.value=.34;this.echo=gain(0);this.feedback=gain(0);sum.connect(delay).connect(this.echo).connect(output);delay.connect(this.feedback).connect(delay);this.update(colour,true);
 }
 update(c:LiveColour,immediate=false){const t=this.ctx.currentTime,set=(p:AudioParam,v:number)=>{p.cancelScheduledValues(t);if(immediate)p.setValueAtTime(v,t);else p.setTargetAtTime(v,t,.025);};
  const tone=Math.max(0,Math.min(1,c.tone/100)),drive=Math.max(0,Math.min(1,c.drive/100));
  set(this.tone.frequency,Math.min(this.ctx.sampleRate*.49,350*60**tone));set(this.wet.gain,Math.max(0,Math.min(.7,c.space*.007)));set(this.echo.gain,Math.max(0,Math.min(.5,c.echo*.005)));set(this.feedback.gain,Math.max(0,Math.min(.35,c.echo*.0035)));set(this.dry.gain,1-drive*.7);set(this.grit.gain,drive*.5);
 }
 dispose(){for(const n of this.nodes)n.disconnect();this.nodes=[];}
}
export function audioLatency(ctx:AudioContext,lookaheadMs:number){
 const base=Number.isFinite(ctx.baseLatency)?ctx.baseLatency*1000:undefined,output=Number.isFinite(ctx.outputLatency)?ctx.outputLatency*1000:undefined;
 return {base,output,lookaheadMs,total:base!==undefined&&output!==undefined?base+output+lookaheadMs:undefined,rate:ctx.sampleRate};
}
