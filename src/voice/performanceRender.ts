import {DrumEngine,freshPattern} from "./drumEngine";
import {fxAt,midiTimeline,pianoPanic} from "./performance";
import type {Score} from "./performance";
import type {LiveRack} from "./liveRack";
import {renderDrumTime} from "./syncClock";
export type VoiceChoice="native"|"cfx"|"bosendorfer"|"pop";
export function selectPianoVoice(out:MIDIOutput,voice:VoiceChoice,channels:number[]){
 if(voice==="native")return;
 for(const c of channels){out.send([176+c,0,108]);out.send([176+c,32,voice==="bosendorfer"?6:voice==="pop"?1:0]);out.send([192+c,voice==="pop"?1:0]);}
}
export function renderPerformance(ctx:AudioContext,rack:LiveRack,out:MIDIOutput,score:Score,voice:VoiceChoice,onDone:()=>void,onError:(s:string)=>void,latencyMs=score.latencyMs||0){
 const timeline=midiTimeline(score),drums=[...score.drums].sort((a,b)=>a.at-b.at),engine=new DrumEngine(ctx,rack.drumInput,freshPattern);
 for(const sample of score.samples)engine.setSample(sample);
 pianoPanic(out);selectPianoVoice(out,voice,[...new Set(score.notes.map(n=>n.channel))]);
 const capturedTiming=score.drumCaptureMs!==undefined;
 const latency=Math.max(0,Math.min(.25,Number.isFinite(latencyMs)?latencyMs/1000:0)),start=ctx.currentTime+.12;let i=0,j=0,stopped=false,timer:ReturnType<typeof setInterval>|undefined;
 rack.update(fxAt(score,0),true);
 function stop(){if(stopped)return;stopped=true;clearInterval(timer);engine.dispose();pianoPanic(out);}
 function tick(){if(stopped)return;try{
  if(ctx.state!=="running"||out.state!=="connected"||document.hidden)throw Error("Rendu interrompu : connexion ou page indisponible.");
  const now=ctx.currentTime,elapsed=now-start,until=elapsed+.15;
  if(i<timeline.length&&timeline[i].at<elapsed-.15)throw Error("Retard MIDI pendant le rendu.");
  while(i<timeline.length&&timeline[i].at<=until){const e=timeline[i++];out.send(e.data,performance.now()+Math.max(0,(start+e.at-now)*1000));}
  while(j<drums.length&&renderDrumTime(drums[j].at,capturedTiming,latency)<=until){const h=drums[j++];engine.hit(h.slot,start+renderDrumTime(h.at,capturedTiming,latency),h.volume);}
  rack.update(fxAt(score,Math.max(0,Math.min(score.duration,elapsed-(capturedTiming?0:latency)))));
  if(elapsed>=score.duration+1.6+latency){stop();onDone();}
 }catch(e){stop();onError(e instanceof Error?e.message:String(e));}}
 timer=setInterval(tick,20);tick();return stop;
}
