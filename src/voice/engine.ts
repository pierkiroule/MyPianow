import {impulse} from "../engine/dsp/effects";
export type FX = "reverb"|"delay"|"glitch";
export type Event = {t:number; midi:number[]} | {t:number; fx:FX; value:number; fade?:number};
export type Track = {id:string; name:string; events:Event[]; duration:number; volume:number; muted:boolean};
export const blankTrack=(name:string):Track=>({id:crypto.randomUUID(),name,events:[],duration:0,volume:0.8,muted:false});
const impulses=new WeakMap<BaseAudioContext,AudioBuffer>();
const waves=new WeakMap<BaseAudioContext,PeriodicWave>();
function pianoWave(ctx:BaseAudioContext){
  let wave=waves.get(ctx);
  if(!wave){wave=ctx.createPeriodicWave(new Float32Array(5),new Float32Array([0,1,.25,.11,.04]),{disableNormalization:true});waves.set(ctx,wave);}
  return wave;
}
export function validMidi(data:number[]){
  return data.length>=2&&data.length<=3&&Number.isInteger(data[0])&&data[0]>=128&&data[0]<240&&data.slice(1).every(n=>Number.isInteger(n)&&n>=0&&n<=127)&&((data[0]&224)===192?data.length===2:data.length===3);
}
export const FX_FADES:Record<FX,{in:number;out:number}>={reverb:{in:.45,out:1.2},delay:{in:.3,out:.9},glitch:{in:.12,out:.55}};
type Ramp={from:number;to:number;start:number;end:number};
export function rampValue(r:Ramp,t:number){return t<=r.start?r.from:t>=r.end?r.to:r.from+(r.to-r.from)*(t-r.start)/(r.end-r.start);}
export class SmoothParam{
 private last?:Ramp;
 constructor(private p:AudioParam,private initial:number){}
 to(value:number,t:number,duration:number){
  const from=this.last?rampValue(this.last,t):this.initial;
  // Truncate the previous ramp at its interpolated value, even in offline scheduling.
  this.p.cancelScheduledValues(t);
  if(this.last&&t<this.last.end)this.p.linearRampToValueAtTime(from,t);else this.p.setValueAtTime(from,t);
  this.p.linearRampToValueAtTime(value,t+duration);
  this.last={from,to:value,start:t,end:t+duration};
 }
}
export class PianoBus {
  input:GainNode; volume:GainNode;
  private wet:GainNode; private echo:GainNode; private feed:GainNode; private repeatInput:GainNode; private repeatFeedback:GainNode; private repeatWet:GainNode;
  private smooth=new Map<AudioParam,SmoothParam>();
  private targets:Record<FX,number>={reverb:0,delay:0,glitch:0};
  private voices=new Map<string,{gain:GainNode;osc:OscillatorNode[];start:number;held:boolean}>();
  private pedal=new Set<number>(); private nodes:AudioNode[]=[]; private active=new Set<OscillatorNode>(); private disposed=false;
  constructor(private ctx:BaseAudioContext,output:AudioNode,bpm:number,volume:number,wetOutput?:AudioNode){
    const g=(v:number)=>{const n=ctx.createGain();n.gain.value=v;this.nodes.push(n);return n;};
    this.input=g(1); this.volume=g(volume); this.volume.connect(output);
    this.input.connect(this.volume);
    const conv=ctx.createConvolver();let ir=impulses.get(ctx);if(!ir){ir=impulse(ctx);impulses.set(ctx,ir);}conv.buffer=ir;this.nodes.push(conv);
    this.wet=g(0);this.input.connect(conv).connect(this.wet).connect(this.volume);
    const delay=ctx.createDelay(2);delay.delayTime.value=60/bpm/2;this.nodes.push(delay);
    this.echo=g(0);this.feed=g(0);this.input.connect(delay);delay.connect(this.echo).connect(this.volume);delay.connect(this.feed).connect(delay);
    const repeat=ctx.createDelay(1);repeat.delayTime.value=60/bpm/4;this.nodes.push(repeat);
    this.repeatInput=g(1);this.repeatFeedback=g(0);this.repeatWet=g(0);
    this.input.connect(this.repeatInput).connect(repeat);repeat.connect(this.repeatFeedback).connect(repeat);repeat.connect(this.repeatWet).connect(this.volume);
    if(wetOutput){this.wet.connect(wetOutput);this.echo.connect(wetOutput);this.repeatWet.connect(wetOutput);}
  }
  fx(key:FX,value:number,t=this.ctx.currentTime,fade?:number){
    if(this.disposed||!Number.isFinite(value))return;
    const v=Math.max(0,Math.min(1,value)),previous=this.targets[key];if(v===previous)return;
    this.targets[key]=v;t=Math.max(this.ctx.currentTime,t);
    const duration=typeof fade==="number"&&Number.isFinite(fade)?Math.max(.02,Math.min(3,fade)):v>previous?FX_FADES[key].in:FX_FADES[key].out;
    const ramp=(p:AudioParam,n:number)=>{let smooth=this.smooth.get(p);if(!smooth){smooth=new SmoothParam(p,p.value);this.smooth.set(p,smooth);}smooth.to(n,t,duration);};
    if(key==="reverb")ramp(this.wet.gain,v*.65);
    if(key==="delay"){ramp(this.echo.gain,v*.7);ramp(this.feed.gain,v*.72);}
    if(key==="glitch"){
      // Hold the most recent fragment immediately, then fade only the audible level.
      if(v>0&&previous===0){
        this.repeatInput.gain.cancelScheduledValues(t);this.repeatInput.gain.setValueAtTime(0,t);
        this.repeatFeedback.gain.cancelScheduledValues(t);this.repeatFeedback.gain.setValueAtTime(.995,t);
      }
      ramp(this.repeatWet.gain,v*.8);
      // Keep the fragment alive through its entire fade-out.
      if(v===0){
        this.repeatFeedback.gain.cancelScheduledValues(t);this.repeatFeedback.gain.setValueAtTime(.995,t);this.repeatFeedback.gain.setValueAtTime(0,t+duration);
        this.repeatInput.gain.cancelScheduledValues(t);this.repeatInput.gain.setValueAtTime(0,t);this.repeatInput.gain.setValueAtTime(1,t+duration);
      }
    }
  }
  midi(data:number[],t=this.ctx.currentTime){
    if(this.disposed||!validMidi(data))return; const [status,n,vel]=data,kind=status&240,ch=status&15,key=ch+":"+n;
    if(kind===176){
      if(n===64){if(vel>=64)this.pedal.add(ch);else{this.pedal.delete(ch);for(const [k,v] of this.voices)if(k.startsWith(ch+":")&&!v.held)this.release(k,t);}}
      if(n===120||n===123){this.pedal.delete(ch);for(const k of this.voices.keys())if(k.startsWith(ch+":"))this.release(k,t);}
      return;
    }
    if(kind===128||(kind===144&&!vel)){const v=this.voices.get(key);if(v){v.held=false;if(!this.pedal.has(ch))this.release(key,t);}return;}
    if(kind!==144)return;
    this.release(key,t);
    if(this.voices.size>=32){const first=this.voices.keys().next().value;if(first!==undefined)this.release(first,t);}
    const gain=this.ctx.createGain(), f=440*2**((n-69)/12), level=.12*(vel/127)**1.5;
    gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(level,t+.007);gain.gain.exponentialRampToValueAtTime(Math.max(.0001,level*.22),t+.65);gain.gain.exponentialRampToValueAtTime(.0001,t+9);gain.connect(this.input);
    const o=this.ctx.createOscillator();o.setPeriodicWave(pianoWave(this.ctx));o.frequency.value=f;o.connect(gain);o.start(t);o.stop(t+10);this.active.add(o);o.onended=()=>{this.active.delete(o);o.disconnect();gain.disconnect();if(this.voices.get(key)?.osc[0]===o)this.voices.delete(key);};const osc=[o];
    this.voices.set(key,{gain,osc,start:t,held:true});
  }
  private release(key:string,t:number){const v=this.voices.get(key);if(!v)return;const at=Math.max(t,v.start+.009);const p=v.gain.gain;if(typeof p.cancelAndHoldAtTime==="function")p.cancelAndHoldAtTime(at);else p.cancelScheduledValues(at);p.setTargetAtTime(0,at,.07);for(const o of v.osc){try{o.stop(Math.min(v.start+10,at+.6));}catch{/* already ended */}}this.voices.delete(key);}
  event(e:Event,t:number){if("midi"in e)this.midi(e.midi,t);else this.fx(e.fx,e.value,t,e.fade);}
  stop(){if(this.disposed)return;this.disposed=true;for(const o of this.active){try{o.stop(this.ctx.currentTime);}catch{/* already ended */}}this.active.clear();this.voices.clear();this.pedal.clear();for(const node of this.nodes)node.disconnect();}
}
export function orderedEvents(track:Track):Event[]{
  const end=Number.isFinite(track.duration)?Math.max(0,track.duration):0;
  const events=track.events.filter(e=>Number.isFinite(e.t)&&e.t>=0&&e.t<=end&&("midi"in e?validMidi(e.midi):["reverb","delay","glitch"].includes(e.fx)&&Number.isFinite(e.value)));
  for(let ch=0;ch<16;ch++){events.push({t:end,midi:[176+ch,64,0]},{t:end,midi:[176+ch,123,0]});}
  events.push({t:end,fx:"glitch",value:0});
  return events.sort((a,b)=>a.t-b.t);
}
export function schedule(bus:PianoBus,track:Track,start:number){for(const e of orderedEvents(track))bus.event(e,start+e.t);}
// Audio-clock scheduling with bounded lookahead; no timer-driven note onset.
export class Lookahead {
 private cursor=0;private events:Event[];
 constructor(private bus:Pick<PianoBus,"event">,track:Track,private start:number){this.events=orderedEvents(track);}
 tick(now:number,horizon=.12){while(this.cursor<this.events.length&&this.start+this.events[this.cursor].t<=now+horizon){const e=this.events[this.cursor++];this.bus.event(e,Math.max(now,this.start+e.t));}}
 get done(){return this.cursor===this.events.length;}
}
export function master(ctx:BaseAudioContext){const n=ctx.createDynamicsCompressor();n.threshold.value=-16;n.ratio.value=8;n.knee.value=8;n.attack.value=.003;n.release.value=.15;n.connect(ctx.destination);return n;}
