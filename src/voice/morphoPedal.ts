// One continuous gesture. With MIDI thru the central controller is reserved;
// without thru the physical sostenuto remains active and must be used between phrases.
type Callbacks={onMode:(armed:boolean)=>void;onScan?:(scanning:boolean)=>void;onAdvance:()=>void;onValidate:()=>void;canUnlock:()=>boolean;canUse:()=>boolean;speed:()=>number};
export class MorphoPedal{
 private channel=-1;private down=false;private scanning=false;private cancelled=false;
 private hold:ReturnType<typeof setTimeout>|undefined;private scroll:ReturnType<typeof setInterval>|undefined;private watchdog:ReturnType<typeof setTimeout>|undefined;
 constructor(private cb:Callbacks){}
 private clear(){clearTimeout(this.hold);clearInterval(this.scroll);clearTimeout(this.watchdog);}
 cancel(){this.clear();this.cancelled=true;if(this.scanning){this.scanning=false;this.cb.onScan?.(false);this.cb.onMode(false);}}
 reset(){this.cancel();this.channel=-1;this.down=false;this.cancelled=false;}
 noteOn(){/* The caller cancels in direct local mode only. */}
 handle(value:number,channel:number,_now=performance.now()):boolean{
  if(this.down&&channel!==this.channel)return false;
  if(this.down){if(value>32)return true;const launch=this.scanning&&!this.cancelled&&this.cb.canUse();this.reset();if(launch)this.cb.onValidate();return true;}
  if(value<64)return false;
  if(!this.cb.canUse()||!this.cb.canUnlock())return false;
  this.down=true;this.channel=channel;this.cancelled=false;
  this.hold=setTimeout(()=>{if(!this.down||this.cancelled||!this.cb.canUse()){this.cancel();return;}this.scanning=true;this.cb.onMode(true);this.cb.onScan?.(true);this.cb.onAdvance();this.scroll=setInterval(()=>{if(this.cb.canUse()&&!this.cancelled)this.cb.onAdvance();else this.cancel();},Math.max(350,Math.min(1500,this.cb.speed())));},500);
  this.watchdog=setTimeout(()=>this.cancel(),20000);
  return true;
 }
}
