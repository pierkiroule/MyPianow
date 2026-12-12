import {impulse} from "../engine/dsp/effects";
import {clampSyncMs} from "./syncClock";
export type LiveFx={inputDb:number;bass:number;mid:number;treble:number;felt:number;reverb:number;delay:number;width:number;ceiling:number};
export const neutral=():LiveFx=>({inputDb:-9,bass:0,mid:0,treble:0,felt:0,reverb:0,delay:0,width:100,ceiling:-2});
export const limits:Record<keyof LiveFx,[number,number]>={inputDb:[-24,0],bass:[-9,9],mid:[-9,9],treble:[-9,9],felt:[0,100],reverb:[0,100],delay:[0,100],width:[0,150],ceiling:[-12,-1]};
export function cleanFx(input:Partial<LiveFx>):LiveFx{const out=neutral();for(const key of Object.keys(out) as (keyof LiveFx)[]){const v=input?.[key];if(typeof v==="number"&&Number.isFinite(v))out[key]=Math.max(limits[key][0],Math.min(limits[key][1],v));}return out;}
export type MonitorMode="off"|"wet"|"full";
export class LiveRack{
 readonly input:GainNode;readonly drumInput:GainNode;readonly pianoTap:GainNode;readonly output:AudioWorkletNode;readonly inputMeters:AnalyserNode[];readonly monitor:GainNode;readonly returnMeter:AnalyserNode;readonly fxMeter:AnalyserNode;
 private bass:BiquadFilterNode;private mid:BiquadFilterNode;private treble:BiquadFilterNode;private felt:BiquadFilterNode;private feltCut:BiquadFilterNode;
 private drumMonitor:GainNode;private drumCaptureDelay:DelayNode;private wetMonitor:GainNode;private wetBoost:GainNode;private returnMix:GainNode;private returnLevel=1;private monitorMode:MonitorMode="off";private drumAllowed=false;private disposed=false;private probeStop:(()=>void)|null=null;private speakerStop:(()=>void)|null=null;private backing:AudioBufferSourceNode|null=null;private backingGain:GainNode;private wetLimiter:AudioWorkletNode;private reflections:GainNode;private pre:GainNode;private room:GainNode;private echo:GainNode;private feedback:GainNode;private nodes:AudioNode[]=[];private targets=new Map<AudioParam,number>();
 constructor(private ctx:AudioContext,initial:LiveFx){
  const gain=(v:number)=>{const n=ctx.createGain();n.gain.value=v;this.nodes.push(n);return n;};
  const eq=(type:BiquadFilterType,f:number)=>{const n=ctx.createBiquadFilter();n.type=type;n.frequency.value=f;n.Q.value=.707;this.nodes.push(n);return n;};
  this.returnMix=gain(.85);this.backingGain=gain(.7);this.backingGain.connect(this.returnMix);this.returnMeter=ctx.createAnalyser();this.returnMeter.fftSize=2048;this.nodes.push(this.returnMeter);this.returnMix.connect(this.returnMeter);this.returnMix.connect(ctx.destination);
  this.input=gain(1);this.pre=gain(10**(-9/20));this.bass=eq("lowshelf",150);this.mid=eq("peaking",850);this.treble=eq("highshelf",3500);this.felt=eq("highshelf",1800);
  // A second shelf adds a softer upper register; both are identity at felt=0.
  this.feltCut=eq("highshelf",5200);
  const sum=gain(1),wet=gain(1);this.pianoTap=sum;this.drumInput=gain(1);this.drumMonitor=gain(0);
  this.input.connect(this.pre).connect(this.bass).connect(this.mid).connect(this.treble).connect(this.felt).connect(this.feltCut);
  this.feltCut.connect(sum);
  const conv=ctx.createConvolver();conv.buffer=impulse(ctx);this.nodes.push(conv);
  this.room=gain(0);this.feltCut.connect(conv).connect(this.room).connect(sum);this.room.connect(wet);
  // The convolver tail can be subtle on a low USB input. Add distinct early
  // reflections to the same recorded and monitored effect, never a dry duplicate.
  this.reflections=gain(0);this.reflections.connect(sum);this.reflections.connect(wet);
  for(const [seconds,level] of [[.055,.45],[.103,.28],[.173,.18]]){const tap=ctx.createDelay(.3),g=gain(level);tap.delayTime.value=seconds;this.nodes.push(tap);this.feltCut.connect(tap).connect(g).connect(this.reflections);}
  const delay=ctx.createDelay(1);delay.delayTime.value=.36;this.nodes.push(delay);
  this.echo=gain(0);this.feedback=gain(0);this.feltCut.connect(delay);delay.connect(this.echo).connect(sum);this.echo.connect(wet);delay.connect(this.feedback).connect(delay);
  this.output=new AudioWorkletNode(ctx,"pianow-record-v2",{numberOfInputs:1,numberOfOutputs:1,channelCount:2,channelCountMode:"explicit",outputChannelCount:[2]});this.nodes.push(this.output);
  const split=ctx.createChannelSplitter(2);this.nodes.push(split);this.input.connect(split);this.inputMeters=[0,1].map(c=>{const n=ctx.createAnalyser();n.fftSize=2048;split.connect(n,c);this.nodes.push(n);return n;});
  this.monitor=gain(0);sum.connect(this.output).connect(this.monitor).connect(this.returnMix);
  // Drums are recorded by the master limiter even when piano monitoring is off.
  // The separate drum return is audible only when the processed master is muted.
  this.drumCaptureDelay=ctx.createDelay(.6);this.drumCaptureDelay.delayTime.value=0;this.nodes.push(this.drumCaptureDelay);this.drumInput.connect(this.drumCaptureDelay).connect(this.output);
  const drumLimiter=new AudioWorkletNode(ctx,"pianow-record-v2",{numberOfInputs:1,numberOfOutputs:1,channelCount:2,channelCountMode:"explicit",outputChannelCount:[2]});this.nodes.push(drumLimiter);
  drumLimiter.parameters.get("ceiling")!.value=10**(-2/20);
  this.drumInput.connect(drumLimiter).connect(this.drumMonitor).connect(this.returnMix);
  this.wetMonitor=gain(0);this.wetLimiter=new AudioWorkletNode(ctx,"pianow-record-v2",{numberOfInputs:1,numberOfOutputs:1,channelCount:2,channelCountMode:"explicit",outputChannelCount:[2]});this.nodes.push(this.wetLimiter);this.wetLimiter.parameters.get("ceiling")!.value=10**(-6/20);this.wetBoost=gain(4.5);wet.connect(this.wetBoost).connect(this.wetLimiter).connect(this.wetMonitor).connect(this.returnMix);this.fxMeter=ctx.createAnalyser();this.fxMeter.fftSize=2048;this.nodes.push(this.fxMeter);this.wetMonitor.connect(this.fxMeter);
  this.update(initial,true);
 }
 update(values:LiveFx,immediate=false,fade?:number,force=false){
  const fx=cleanFx(values),now=this.ctx.currentTime;
  const set=(p:AudioParam,v:number,smooth=.045)=>{if(!immediate&&!force&&this.targets.get(p)===v)return;this.targets.set(p,v);if(immediate){p.cancelScheduledValues(now);p.setValueAtTime(v,now);return;}if(typeof p.cancelAndHoldAtTime==="function")p.cancelAndHoldAtTime(now);else{const current=p.value;p.cancelScheduledValues(now);p.setValueAtTime(current,now);}if(fade!==undefined)p.linearRampToValueAtTime(v,now+Math.max(.015,fade));else p.setTargetAtTime(v,now,smooth);};
  set(this.pre.gain,10**(fx.inputDb/20));set(this.bass.gain,fx.bass);set(this.mid.gain,fx.mid);set(this.treble.gain,fx.treble);
  set(this.felt.gain,-fx.felt*.1);set(this.feltCut.gain,-fx.felt*.08);
  set(this.room.gain,fx.reverb*.006,.12);set(this.reflections.gain,fx.reverb*.0035,.12);set(this.echo.gain,fx.delay*.009,.09);set(this.feedback.gain,fx.delay*.003,.09);
  set(this.wetLimiter.parameters.get("width")!,fx.width/100);set(this.output.parameters.get("width")!,fx.width/100);set(this.output.parameters.get("ceiling")!,10**(fx.ceiling/20));
 }
 monitoring(mode:MonitorMode|boolean){const m=mode===true?"full":mode===false?"off":mode,t=this.ctx.currentTime;this.monitorMode=m;if(m==="off")this.drumAllowed=false;for(const [g,v] of [[this.monitor,m==="full"?.75:0],[this.wetMonitor,m==="wet"?.9:0],[this.drumMonitor,m!=="full"&&(m==="wet"||this.drumAllowed)?.65:0]] as const){g.gain.cancelScheduledValues(t);g.gain.setTargetAtTime(v,t,.015);}}
 setDrumCaptureOffset(ms:number){const t=this.ctx.currentTime;this.drumCaptureDelay.delayTime.cancelScheduledValues(t);this.drumCaptureDelay.delayTime.setValueAtTime(clampSyncMs(ms)/1000,t);}
 wetLevel(level:number){this.returnLevel=Math.max(.15,Math.min(1.5,level));const t=this.ctx.currentTime;this.wetBoost.gain.cancelScheduledValues(t);this.wetBoost.gain.setTargetAtTime(4.5*this.returnLevel,t,.03);}
 // Backing tracks are audible only in the monitor; never feed them into the capture bus.
 playBacking(buffer:AudioBuffer,at:number,onEnded?:()=>void){this.stopBacking();if(this.disposed||this.ctx.state!=="running")throw Error("Sortie audio indisponible.");const source=this.ctx.createBufferSource();source.buffer=buffer;source.connect(this.backingGain);this.backing=source;source.onended=()=>{source.disconnect();if(this.backing===source){this.backing=null;onEnded?.();}};source.start(Math.max(at,this.ctx.currentTime));}
 stopBacking(){const source=this.backing;this.backing=null;if(source){source.onended=null;try{source.stop();}catch{}source.disconnect();}}
 // A short quiet signal goes to precisely the same audio destination as the FX.
 // It is independent of the piano's MIDI/input and never enters the recording mix.
 async testSpeakers():Promise<boolean>{
  if(this.disposed||this.ctx.state!=="running"||this.probeStop||this.speakerStop)return false;
  const t=this.ctx.currentTime,tones=[440,659.25].map((hz,i)=>{const osc=this.ctx.createOscillator(),g=this.ctx.createGain(),start=t+.03+i*.27;osc.frequency.value=hz;g.gain.setValueAtTime(0,start);g.gain.linearRampToValueAtTime(.035,start+.025);g.gain.setValueAtTime(.035,start+.15);g.gain.linearRampToValueAtTime(0,start+.23);osc.connect(g);g.connect(this.returnMix);osc.start(start);osc.stop(start+.24);return {osc,g};});
  let cancelled=false;const stop=()=>{cancelled=true;for(const {osc,g} of tones){try{osc.stop();}catch{}osc.disconnect();g.disconnect();}};
  this.speakerStop=stop;
  try{await new Promise<void>(resolve=>setTimeout(resolve,620));return !cancelled&&!this.disposed&&!document.hidden&&this.ctx.state==="running";}finally{stop();this.speakerStop=null;}
 }
 // Advisory check: a quiet frequency-coded return must not appear at the raw USB input.
 // A negative result is not proof; a positive or uncertain result prevents monitoring.
 async checkLoopback():Promise<"clear"|"detected"|"uncertain">{
  if(this.disposed||this.ctx.state!=="running"||this.probeStop||this.speakerStop)return "uncertain";
  const meters=this.inputMeters,bin=137,frequency=this.ctx.sampleRate/meters[0].fftSize*bin;
  const old=meters.map(n=>n.smoothingTimeConstant),data=new Float32Array(meters[0].frequencyBinCount);
  let cancelled=false;const oscillator=this.ctx.createOscillator(),gain=this.ctx.createGain();
  const read=()=>{let peak=-Infinity;for(const m of meters){m.getFloatFrequencyData(data);for(let i=bin-1;i<=bin+1;i++)peak=Math.max(peak,data[i]);}return peak;};
  const delay=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
  const stop=()=>{cancelled=true;try{oscillator.stop();}catch{}try{oscillator.disconnect();gain.disconnect();}catch{}};
  this.probeStop=stop;
  try{
   meters.forEach(m=>m.smoothingTimeConstant=0);await delay(60);
   if(cancelled||this.disposed||document.hidden)return "uncertain";
   const baseline=read();if(baseline>-68)return "uncertain";
   oscillator.frequency.value=frequency;const t=this.ctx.currentTime;
   gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(.007,t+.025);gain.gain.setValueAtTime(.007,t+.32);gain.gain.linearRampToValueAtTime(0,t+.35);
   oscillator.connect(gain);gain.connect(this.ctx.destination);oscillator.start(t);oscillator.stop(t+.36);
   let detected=false;for(let i=0;i<8;i++){await delay(55);if(cancelled||this.disposed||document.hidden||this.ctx.state!=="running")return "uncertain";const level=read();if(level>-76&&level>baseline+15)detected=true;}
   return detected?"detected":"clear";
  }catch{return "uncertain";}finally{stop();meters.forEach((m,i)=>m.smoothingTimeConstant=old[i]);this.probeStop=null;}
 }
 emergencyMute(){this.stopBacking();this.probeStop?.();this.speakerStop?.();this.monitorMode="off";this.drumAllowed=false;const t=this.ctx.currentTime;for(const n of [this.monitor,this.wetMonitor,this.drumMonitor]){n.gain.cancelScheduledValues(t);n.gain.setValueAtTime(0,t);}}
 // Drum audition while monitoring is disabled is explicitly authorized by the pad.
 drumAudition(on:boolean){this.drumAllowed=on;const t=this.ctx.currentTime;this.drumMonitor.gain.cancelScheduledValues(t);this.drumMonitor.gain.setTargetAtTime(on&&this.monitorMode!=="full"?.65:0,t,.015);}
 dispose(){this.disposed=true;this.emergencyMute();this.output.port.onmessage=null;this.output.onprocessorerror=null;for(const n of this.nodes)n.disconnect();}
}
