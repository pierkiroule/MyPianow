import {describe,it,expect} from "vitest";
import {makeLayer,nextBoundary,phase,validProject,emptyLoop} from "./loop";
describe("fixed loop transport",()=>{
 it("aligns overdubs to a stable audio-clock grid",()=>{
  expect(nextBoundary(10,4,11)).toBe(14);expect(nextBoundary(10,4,13.97)).toBe(18);
  expect(phase(10,4,19)).toBe(1);
 });
 it("keeps a fixed duration, rejects empty layers and clips out-of-cycle events",()=>{
  const e={t:.1,midi:[144,60,100]},off={t:.5,midi:[128,60,0]};
  expect(makeLayer([],2,1)).toBeNull();expect(makeLayer([e],.1,1)).toBeNull();
  const t=makeLayer([e,off,{t:2.1,midi:[144,62,90]}],2,1)!;
  expect(t.events).toEqual([e,off]);expect(t.duration).toBe(2);
  expect(validProject({duration:2,layers:[t],bpm:100})).toBe(true);
  expect(validProject({duration:3,layers:[t],bpm:100})).toBe(false);
  expect(validProject(emptyLoop())).toBe(true);
 });
});
