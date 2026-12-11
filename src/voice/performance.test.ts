import {describe,it,expect,vi} from "vitest";
import {createScore,notesFromMidi,midiTimeline,fxAt,point,PedalControl} from "./performance";
import {neutral} from "./liveRack";
describe("editable performance",()=>{
 it("pairs note-on/note-off and preserves sustain controller",()=>{
  const parsed=notesFromMidi([{at:0,data:[144,60,90]},{at:.1,data:[176,64,127]},{at:.4,data:[144,60,0]},{at:.6,data:[176,64,0]}],1);
  expect(parsed.notes[0]).toMatchObject({pitch:60,at:0,duration:.4,velocity:90,channel:0});expect(parsed.controls).toHaveLength(2);
  const score={...createScore(neutral(),[],true),...parsed,duration:1};score.notes[0]={...score.notes[0],pitch:62};
  expect(midiTimeline(score).map(e=>e.data)).toEqual([[144,62,90],[176,64,127],[128,62,64],[176,64,0]]);
 });
 it("interpolates automation without changing the original",()=>{
  const original={...createScore(neutral(),[],true),duration:4};const draft=point(original,"reverb",2,60);
  expect(fxAt(draft,1).reverb).toBe(30);expect(fxAt(draft,3).reverb).toBe(60);expect(fxAt(original,3).reverb).toBe(0);
 });
 it("uses pedal release for short press and one activation for a long press",()=>{
  vi.useFakeTimers();const next=vi.fn(),toggle=vi.fn(),p=new PedalControl(next,toggle);
  try{p.handle(127);vi.advanceTimersByTime(180);p.handle(0);expect(next).toHaveBeenCalledTimes(1);expect(toggle).not.toHaveBeenCalled();
   p.handle(127);vi.advanceTimersByTime(600);p.handle(127);vi.advanceTimersByTime(600);p.handle(0);expect(toggle).toHaveBeenCalledTimes(1);expect(next).toHaveBeenCalledTimes(1);
   p.handle(127);p.reset();vi.advanceTimersByTime(1000);expect(toggle).toHaveBeenCalledTimes(1);
  }finally{vi.useRealTimers();}
 });
});