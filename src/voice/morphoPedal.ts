// Never hold back ordinary MIDI pedal events. The two unlocking taps are
// forwarded; only an explicitly armed command gesture is intercepted.
// A single MIDI channel is latched so unrelated controllers remain musical.
type Callbacks={onMode:(armed:boolean)=>void;onScan?:(scanning:boolean)=>void;onAdvance:()=>void;onValidate:()=>void;canUnlock:()=>boolean;canUse:()=>boolean;speed:()=>number};
export class MorphoPedal{
 private armed=false;private down=false;private downAt=0;private lastTap=-Infinity;private eligible=false;private commandDown=false;private long=false;private channel=-1;private lastChannel=-1;
 private hold:ReturnType<typeof setTimeout>|undefined;private scroll:ReturnType<typeof setInterval>|undefined;private idle:ReturnType<typeof setTimeout>|undefined;private maxHold:ReturnType<typeof setTimeout>|undefined;
 constructor(private cb:Callbacks){}
 private clearTimers(){clearTimeout(this.hold);clearInterval(this.scroll);clearTimeout(this.idle);clearTimeout(this.maxHold);this.cb.onScan?.(false);}
 private arm(){this.armed=true;this.lastTap=-Infinity;this.cb.onMode(true);this.wait();}
 private wait(){clearTimeout(this.idle);this.idle=setTimeout(()=>this.cancel(),10000);}
 // Keep swallowing a command pedal's release even when the UI cancels mid-hold.
 cancel(){this.clearTimers();this.lastTap=-Infinity;this.lastChannel=-1;this.eligible=false;if(this.armed){this.armed=false;this.cb.onMode(false);}if(!this.commandDown){this.down=false;this.channel=-1;}}
 reset(){this.cancel();this.commandDown=false;this.down=false;this.long=false;this.channel=-1;}
 noteOn(){if(!this.armed){this.lastTap=-Infinity;this.eligible=false;}}
 handle(value:number,channel:number,now=performance.now()):boolean{
  const pressed=value>=64;
  if(this.channel!==-1&&channel!==this.channel)return false;
  if(this.commandDown){if(!pressed){this.clearTimers();this.commandDown=false;this.down=false;const validate=this.armed&&!this.long&&this.cb.canUse();if(validate){this.cancel();this.cb.onValidate();}else if(this.armed)this.wait();else this.channel=-1;}return true;}
  if(!this.cb.canUse()){this.cancel();return false;}
  if(this.armed&&pressed){this.commandDown=true;this.long=false;clearTimeout(this.idle);this.hold=setTimeout(()=>{if(!this.armed||!this.cb.canUse()){this.cancel();return;}this.long=true;this.cb.onScan?.(true);this.cb.onAdvance();this.maxHold=setTimeout(()=>this.cancel(),20000);this.scroll=setInterval(()=>{if(this.armed&&this.cb.canUse())this.cb.onAdvance();else this.cancel();},Math.max(350,Math.min(1500,this.cb.speed())));},380);return true;}
  if(this.armed)return false;
  if(pressed&&!this.down){this.down=true;this.channel=channel;this.downAt=now;this.eligible=this.cb.canUnlock();if(!this.eligible)this.lastTap=-Infinity;}
  else if(!pressed&&this.down){this.down=false;const tap=this.eligible&&this.cb.canUnlock()&&now-this.downAt<=400;const double=tap&&this.lastChannel===channel&&this.downAt-this.lastTap>=25&&this.downAt-this.lastTap<=600;this.eligible=false;if(double)this.arm();else {this.lastTap=tap?now:-Infinity;this.lastChannel=tap?channel:-1;this.channel=-1;}}
  return false;
 }
}
