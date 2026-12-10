import {impulse} from "../engine/dsp/effects";
export type LiveFx={bass:number;mid:number;treble:number;felt:number;reverb:number;delay:number;width:number;ceiling:number};
export const neutral=():LiveFx=>({bass:0,mid:0,treble:0,felt:0,reverb:0,delay:0,width:100,ceiling:-1});
export const limits:Record<keyof LiveFx,[number,number]>={bass:[-9,9],mid:[-9,9],treble:[-9,9],felt:[0,100],reverb:[0,100],delay:[0,100],width:[0,150],ceiling:[-12,-1]};
export function cleanFx(input:Partial<LiveFx>):LiveFx{const out=neutral();for(const key of Object.keys(out) as (keyof LiveFx)[]){const v=input?.[key];if(typeof v==="number"&&Number.isFinite(v))out[key]=Math.max(limits[key][0],Math.min(limits[key][1],v));}return out;}
export class LiveRack{
 readonly input:GainNode;readonly output:AudioWorkletNode;readonly meter:AnalyserNode;readonly monitor:GainNode;
 private bass:BiquadFilterNode;private mid:BiquadFilterNode;private treble:BiquadFilterNode;private felt:BiquadFilterNode;private feltCut:BiquadFilterNode;
 private room:GainNode;private echo:GainNode;private feedback:GainNode;private nodes:AudioNode[]=[];
 constructor(private ctx:AudioContext,initial:LiveFx){
  const gain=(v:number)=>{const n=ctx.createGain();n.gain.value=v;this.nodes.push(n);return n;};
  const eq=(type:BiquadFilterType,f:number)=>{const n=ctx.createBiquadFilter();n.type=type;n.frequency.value=f;n.Q.value=.707;this.nodes.push(n);return n;};
  this.input=gain(1);this.bass=eq("lowshelf",150);this.mid=eq("peaking",850);this.treble=eq("highshelf",3500);this.felt=eq("highshelf",1800);
  // A second shelf adds a softer upper register; both are identity at felt=0.
  this.feltCut=eq("highshelf",5200);
  const sum=gain(1);
  this.input.connect(this.bass).connect(this.mid).connect(this.treble).connect(this.felt).connect(this.feltCut);
  this.feltCut.connect(sum);
  const conv=ctx.createConvolver();conv.buffer=impulse(ctx);this.nodes.push(conv);
  this.room=gain(0);this.feltCut.connect(conv).connect(this.room).connect(sum);
  const delay=ctx.createDelay(1);delay.delayTime.value=.36;this.nodes.push(delay);
  this.echo=gain(0);this.feedback=gain(0);this.feltCut.connect(delay);delay.connect(this.echo).connect(sum);delay.connect(this.feedback).connect(delay);
  this.output=new AudioWorkletNode(ctx,"pianow-record-v1",{numberOfInputs:1,numberOfOutputs:1,channelCount:2,channelCountMode:"explicit",outputChannelCount:[2]});this.nodes.push(this.output);
  this.meter=ctx.createAnalyser();this.meter.fftSize=1024;this.nodes.push(this.meter);
  this.monitor=gain(0);sum.connect(this.output).connect(this.meter).connect(this.monitor).connect(ctx.destination);
  this.update(initial,true);
 }
 update(values:LiveFx,immediate=false){
  const fx=cleanFx(values),now=this.ctx.currentTime;
  const set=(p:AudioParam,v:number,smooth=.045)=>{p.cancelScheduledValues(now);if(immediate)p.setValueAtTime(v,now);else p.setTargetAtTime(v,now,smooth);};
  set(this.bass.gain,fx.bass);set(this.mid.gain,fx.mid);set(this.treble.gain,fx.treble);
  set(this.felt.gain,-fx.felt*.1);set(this.feltCut.gain,-fx.felt*.08);
  set(this.room.gain,fx.reverb*.004,.12);set(this.echo.gain,fx.delay*.003,.09);set(this.feedback.gain,fx.delay*.004,.09);
  set(this.output.parameters.get("width")!,fx.width/100);set(this.output.parameters.get("ceiling")!,10**(fx.ceiling/20));
 }
 monitoring(on:boolean){this.monitor.gain.setTargetAtTime(on?.75:0,this.ctx.currentTime,.025);}
 dispose(){this.output.port.onmessage=null;this.output.onprocessorerror=null;for(const n of this.nodes)n.disconnect();}
}
