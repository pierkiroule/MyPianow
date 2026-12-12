// All transport times use the same AudioContext timeline (seconds).
export const MAX_SYNC_MS=500;
export function clampSyncMs(ms:number){return Number.isFinite(ms)?Math.max(0,Math.min(MAX_SYNC_MS,ms)):0;}
export function estimateCaptureOffset(ctx:Pick<AudioContext,"baseLatency"|"outputLatency">,settings:MediaTrackSettings){
 const positive=(n:unknown)=>typeof n==="number"&&Number.isFinite(n)&&n>=0?n:0;
 const input=positive((settings as MediaTrackSettings&{latency?:number}).latency);
 const output=positive(ctx.baseLatency)+positive(ctx.outputLatency);
 return {ms:Math.round(clampSyncMs((input+output)*1000)/5)*5,inputMs:Math.round(input*1000),outputMs:Math.round(output*1000),estimated:true};
}
export function eventAudioTime(currentTime:number,nowMs:number,eventMs:number){const age=Number.isFinite(eventMs)&&eventMs>0?Math.max(0,Math.min(.5,(nowMs-eventMs)/1000)):0;return Math.max(0,currentTime-age);}
export function capturedDrumTime(at:number,delayMs:number){return at+clampSyncMs(delayMs)/1000;}
export function renderDrumTime(at:number,capturedTiming:boolean,legacyLatency:number){return at+(capturedTiming?0:Math.max(0,Math.min(.25,legacyLatency)));}
