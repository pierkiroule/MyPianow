import {describe,it,expect} from "vitest";
import {freshPattern,cleanPattern,stepTime,quantizedStep} from "./drumEngine";
describe("Pianow Drum Pad",()=>{
 it("provides eight independent sixteen-step tracks",()=>{const p=freshPattern();expect(p.tracks).toHaveLength(8);p.tracks[0].steps[0]=true;expect(p.tracks[1].steps[0]).toBe(false);expect(p.tracks.every(t=>t.steps.length===16)).toBe(true);});
 it("sanitizes stored rhythm parameters",()=>{const p=freshPattern();p.bpm=400;p.swing=2;p.tracks[0].volume=-1;expect(cleanPattern(p)).toMatchObject({bpm:220,swing:.6});expect(cleanPattern(p).tracks[0].volume).toBe(0);});
 it("preserves bar duration with swing and quantizes pad taps",()=>{expect(stepTime(16,120,.5)).toBe(2);expect(stepTime(1,120,.5)).toBe(.15625);expect(quantizedStep(.16,120,.5)).toBe(1);expect(quantizedStep(2.01,120,.5)).toBe(0);});
});