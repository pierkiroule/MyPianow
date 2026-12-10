import {impulse} from "../engine/dsp/effects";
export type FX = "reverb"|"delay"|"glitch";
export type Event = {t:number; midi:number[]} | {t:number; fx:FX; value:number};
export type Track = {id:string; name:string; events:Event[]; duration:number; volume:number; muted:boolean};
export const blankTrack=(name:string):Track=>({id:crypto.randomUUID(),name,events:[],duration:0,volume:0.8,muted:false});
export class PianoBus {
  input:GainNode; volume:GainNode;
  private wet:GainNode; private echo:GainNode; private feed:GainNode; private repeatInput:GainNode; private repeatFeedback:GainNode; private repeatWet:GainNode;
  private voices=new Map<string,{gain:GainNode;osc:OscillatorNode[];start:number;held:boolean}>();
  private pedal=new Set<number>(); private nodes:AudioNode[]=[];
  constructor(private ctx:BaseAudioContext,output:AudioNode,bpm:number,volume:number){
    const g=(v:number)=>{const n=ctx.createGain();n.gain.value=v;this.nodes.push(n);return n;};
    this.input=g(1); this.volume=g(volume); this.volume.connect(output);
    this.input.connect(this.volume);
    const conv=ctx.createConvolver();conv.buffer=impulse(ctx);this.nodes.push(conv);
    this.wet=g(0);this.input.connect(conv).connect(this.wet).connect(this.volume);
    const delay=ctx.createDelay(2);delay.delayTime.value=60/bpm/2;this.nodes.push(delay);
    this.echo=g(0);this.feed=g(0);this.input.connect(delay);delay.connect(this.echo).connect(this.volume);delay.connect(this.feed).connect(delay);
    const repeat=ctx.createDelay(1);repeat.delayTime.value=60/bpm/4;this.nodes.push(repeat);
    this.repeatInput=g(1);this.repeatFeedback=g(0);this.repeatWet=g(0);
    this.input.connect(this.repeatInput).connect(repeat);repeat.connect(this.repeatFeedback).connect(repeat);repeat.connect(this.repeatWet).connect(this.volume);
  }
  fx(key:FX,value:number,t=this.ctx.currentTime){
    const v=Math.max(0,Math.min(1,value)); const ramp=(p:AudioParam,n:number)=>p.setTargetAtTime(n,t,.008);
    if(key==="reverb")ramp(this.wet.gain,v*.65);
    if(key==="delay"){ramp(this.echo.gain,v*.7);ramp(this.feed.gain,v*.72);}
    if(key==="glitch"){ramp(this.repeatInput.gain,v>0?0:1);ramp(this.repeatFeedback.gain,v>0?.995:0);ramp(this.repeatWet.gain,v*.8);}
  }
  midi(data:number[],t=this.ctx.currentTime){
    const [status,n,vel]=data,kind=status&240,ch=status&15,key=ch+":"+n;
    if(kind===176){
      if(n===64){if(vel>=64)this.pedal.add(ch);else{this.pedal.delete(ch);for(const [k,v] of this.voices)if(k.startsWith(ch+":")&&!v.held)this.release(k,t);}}
      if(n===120||n===123){for(const k of this.voices.keys())if(k.startsWith(ch+":"))this.release(k,t);}
      return;
    }
    if(kind===128||(kind===144&&!vel)){const v=this.voices.get(key);if(v){v.held=false;if(!this.pedal.has(ch))this.release(key,t);}return;}
    if(kind!==144)return;
    this.release(key,t);
    const gain=this.ctx.createGain(), f=440*2**((n-69)/12), level=.12*(vel/127)**1.5;
    gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(level,t+.007);gain.gain.exponentialRampToValueAtTime(Math.max(.0001,level*.22),t+.65);gain.gain.exponentialRampToValueAtTime(.0001,t+9);gain.connect(this.input);
    const osc=[1,2,3,4].map((h,i)=>{const o=this.ctx.createOscillator(),a=this.ctx.createGain();o.frequency.value=f*h;a.gain.value=[1,.25,.11,.04][i];o.connect(a).connect(gain);o.start(t);o.stop(t+10);return o;});
    this.voices.set(key,{gain,osc,start:t,held:true});
  }
  private release(key:string,t:number){const v=this.voices.get(key);if(!v)return;const at=Math.max(t,v.start+.009);v.gain.gain.cancelAndHoldAtTime(at);v.gain.gain.setTargetAtTime(0,at,.07);for(const o of v.osc)o.stop(at+.6);this.voices.delete(key);}
  event(e:Event,t:number){if("midi"in e)this.midi(e.midi,t);else this.fx(e.fx,e.value,t);}
  stop(){for(const key of this.voices.keys())this.release(key,this.ctx.currentTime);for(const node of this.nodes)node.disconnect();}
}
export function schedule(bus:PianoBus,track:Track,start:number){for(const e of [...track.events].sort((a,b)=>a.t-b.t))bus.event(e,start+e.t);for(const fx of ["glitch"] as const)bus.fx(fx,0,start+track.duration);}
export function master(ctx:BaseAudioContext){const n=ctx.createDynamicsCompressor();n.threshold.value=-12;n.ratio.value=4;n.connect(ctx.destination);return n;}
