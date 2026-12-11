import {impulse} from "../engine/dsp/effects";
export type LiveFx={inputDb:number;bass:number;mid:number;treble:number;felt:number;reverb:number;delay:number;width:number;ceiling:number};
export const neutral=():LiveFx=>({inputDb:-9,bass:0,mid:0,treble:0,felt:0,reverb:0,delay:0,width:100,ceiling:-2});
export const limits:Record<keyof LiveFx,[number,number]>={inputDb:[-24,0],bass:[-9,9],mid:[-9,9],treble:[-9,9],felt:[0,100],reverb:[0,100],delay:[0,100],width:[0,150],ceiling:[-12,-1]};
export function cleanFx(input:Partial<LiveFx>):LiveFx{const out=neutral();for(const key of Object.keys(out) as (keyof LiveFx)[]){const v=input?.[key];if(typeof v==="number"&&Number.isFinite(v))out[key]=Math.max(limits[key][0],Math.min(limits[key][1],v));}return out;}
export type MonitorMode="off"|"wet"|"full";
export class LiveRack{
 readonly input:GainNode;readonly drumInput:GainNode;readonly pianoTap:GainNode;readonly output:AudioWorkletNode;readonly inputMeters:AnalyserNode[];readonly monitor:GainNode;
 private bass:BiquadFilterNode;private mid:BiquadFilterNode;private treble:BiquadFilterNode;private felt:BiquadFilterNode;private feltCut:BiquadFilterNode;
 private drumMonitor:GainNode;private wetMonitor:GainNode;private monitorMode:MonitorMode="off";private drumAllowed=false;private wetLimiter:AudioWorkletNode;private pre:GainNode;private room:GainNode;private echo:GainNode;private feedback:GainNode;private nodes:AudioNode[]=[];private targets=new Map<AudioParam,number>();
 constructor(private ctx:AudioContext,initial:LiveFx){
  const gain=(v:number)=>{const n=ctx.createGain();n.gain.value=v;this.nodes.push(n);return n;};
  const eq=(type:BiquadFilterType,f:number)=>{const n=ctx.createBiquadFilter();n.type=type;n.frequency.value=f;n.Q.value=.707;this.nodes.push(n);return n;};
  this.input=gain(1);this.pre=gain(10**(-9/20));this.bass=eq("lowshelf",150);this.mid=eq("peaking",850);this.treble=eq("highshelf",3500);this.felt=eq("highshelf",1800);
  // A second shelf adds a softer upper register; both are identity at felt=0.
  this.feltCut=eq("highshelf",5200);
  const sum=gain(1),wet=gain(1);this.pianoTap=sum;this.drumInput=gain(1);this.drumMonitor=gain(0);
  this.input.connect(this.pre).connect(this.bass).connect(this.mid).connect(this.treble).connect(this.felt).connect(this.feltCut);
  this.feltCut.connect(sum);
  const conv=ctx.createConvolver();conv.buffer=impulse(ctx);this.nodes.push(conv);
  this.room=gain(0);this.feltCut.connect(conv).connect(this.room).connect(sum);this.room.connect(wet);
  const delay=ctx.createDelay(1);delay.delayTime.value=.36;this.nodes.push(delay);
  this.echo=gain(0);this.feedback=gain(0);this.feltCut.connect(delay);delay.connect(this.echo).connect(sum);this.echo.connect(wet);delay.connect(this.feedback).connect(delay);
  this.output=new AudioWorkletNode(ctx,"pianow-record-v2",{numberOfInputs:1,numberOfOutputs:1,channelCount:2,channelCountMode:"explicit",outputChannelCount:[2]});this.nodes.push(this.output);
  const split=ctx.createChannelSplitter(2);this.nodes.push(split);this.input.connect(split);this.inputMeters=[0,1].map(c=>{const n=ctx.createAnalyser();n.fftSize=2048;split.connect(n,c);this.nodes.push(n);return n;});
  this.monitor=gain(0);sum.connect(this.output).connect(this.monitor).connect(ctx.destination);
  // Drums are recorded by the master limiter even when piano monitoring is off.
  // The separate drum return is audible only when the processed master is muted.
  this.drumInput.connect(this.output);
  const drumLimiter=new AudioWorkletNode(ctx,"pianow-record-v2",{numberOfInputs:1,numberOfOutputs:1,channelCount:2,channelCountMode:"explicit",outputChannelCount:[2]});this.nodes.push(drumLimiter);
  drumLimiter.parameters.get("ceiling")!.value=10**(-2/20);
  this.drumInput.connect(drumLimiter).connect(this.drumMonitor).connect(ctx.destination);
  this.wetMonitor=gain(0);this.wetLimiter=new AudioWorkletNode(ctx,"pianow-record-v2",{numberOfInputs:1,numberOfOutputs:1,channelCount:2,channelCountMode:"explicit",outputChannelCount:[2]});this.nodes.push(this.wetLimiter);this.wetLimiter.parameters.get("ceiling")!.value=10**(-6/20);wet.connect(this.wetLimiter).connect(this.wetMonitor).connect(ctx.destination);
  this.update(initial,true);
 }
 update(values:LiveFx,immediate=false,fade?:number,force=false){
  const fx=cleanFx(values),now=this.ctx.currentTime;
  const set=(p:AudioParam,v:number,smooth=.045)=>{if(!immediate&&!force&&this.targets.get(p)===v)return;this.targets.set(p,v);if(immediate){p.cancelScheduledValues(now);p.setValueAtTime(v,now);return;}if(typeof p.cancelAndHoldAtTime==="function")p.cancelAndHoldAtTime(now);else{const current=p.value;p.cancelScheduledValues(now);p.setValueAtTime(current,now);}if(fade!==undefined)p.linearRampToValueAtTime(v,now+Math.max(.015,fade));else p.setTargetAtTime(v,now,smooth);};
  set(this.pre.gain,10**(fx.inputDb/20));set(this.bass.gain,fx.bass);set(this.mid.gain,fx.mid);set(this.treble.gain,fx.treble);
  set(this.felt.gain,-fx.felt*.1);set(this.feltCut.gain,-fx.felt*.08);
  set(this.room.gain,fx.reverb*.0025,.12);set(this.echo.gain,fx.delay*.0025,.09);set(this.feedback.gain,fx.delay*.003,.09);
  set(this.output.parameters.get("width")!,fx.width/100);set(this.output.parameters.get("ceiling")!,10**(fx.ceiling/20));
 }
 monitoring(mode:MonitorMode|boolean){const m=mode===true?"full":mode===false?"off":mode,t=this.ctx.currentTime;this.monitorMode=m;if(m==="off")this.drumAllowed=false;for(const [g,v] of [[this.monitor,m==="full"?.75:0],[this.wetMonitor,m==="wet"?.6:0],[this.drumMonitor,m!=="full"&&(m==="wet"||this.drumAllowed)?.65:0]] as const){g.gain.cancelScheduledValues(t);g.gain.setTargetAtTime(v,t,.015);}}
 emergencyMute(){this.monitorMode="off";this.drumAllowed=false;const t=this.ctx.currentTime;for(const n of [this.monitor,this.wetMonitor,this.drumMonitor]){n.gain.cancelScheduledValues(t);n.gain.setValueAtTime(0,t);}}
 // Drum audition while monitoring is disabled is explicitly authorized by the pad.
 drumAudition(on:boolean){this.drumAllowed=on;const t=this.ctx.currentTime;this.drumMonitor.gain.cancelScheduledValues(t);this.drumMonitor.gain.setTargetAtTime(on&&this.monitorMode!=="full"?.65:0,t,.015);}
 dispose(){this.emergencyMute();this.output.port.onmessage=null;this.output.onprocessorerror=null;for(const n of this.nodes)n.disconnect();}
}
