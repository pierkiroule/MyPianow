import {describe,it,expect} from "vitest";
import {estimateCaptureOffset,eventAudioTime,capturedDrumTime,renderDrumTime} from "./syncClock";
import {stepTime} from "./drumEngine";
describe("single audio-clock capture",()=>{
 it("estimates capture offset without assuming unavailable input latency",()=>{expect(estimateCaptureOffset({baseLatency:.01,outputLatency:.03},{}).ms).toBe(40);expect(estimateCaptureOffset({baseLatency:.01,outputLatency:.03},{latency:.08} as MediaTrackSettings).ms).toBe(120);});
 it("preserves MIDI event timing despite callback delay",()=>{expect(eventAudioTime(3,1000,970)).toBeCloseTo(2.97);expect(eventAudioTime(3,1000,0)).toBe(3);});
 it("uses capture-aligned drums exactly once when rendering",()=>{expect(capturedDrumTime(1,120)).toBeCloseTo(1.12);expect(renderDrumTime(1.12,true,.12)).toBeCloseTo(1.12);expect(renderDrumTime(1,false,.12)).toBeCloseTo(1.12);});
 it("keeps phase over ten minutes rather than accumulating timer error",()=>{expect(stepTime(4800,120,.5)).toBe(600);expect(stepTime(4801,120,.5)).toBeCloseTo(600.15625);});
});