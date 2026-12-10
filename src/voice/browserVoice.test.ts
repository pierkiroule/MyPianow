import {describe,it,expect,vi} from "vitest";
import {interpret} from "./browserVoice";
import {SmoothParam,rampValue,FX_FADES} from "./engine";
const levels={reverb:.4,delay:.5,glitch:0};
describe("ready-to-use French commands",()=>{
 it("supports transport, aliases and relative effects without setup",()=>{
  expect(interpret("Enregistre",levels)).toEqual([{fx:"record",value:null}]);
  expect(interpret("Superpose",levels)).toEqual([{fx:"overdub",value:null}]);
  expect(interpret("Plus d’espace",levels)[0].value).toBeCloseTo(.6);
  expect(interpret("Moins d’écho",levels)[0].value).toBeCloseTo(.3);
  expect(interpret("Coupe le delay",levels)).toEqual([{fx:"delay",value:0}]);
  expect(interpret("Piano naturel",levels)).toEqual([{fx:"all",value:0}]);
 });
 it("uses configured intensity, percentages and rejects unrelated speech",()=>{
  expect(interpret("Reverb",levels,{reverb:{level:.3},delay:{level:.5},glitch:{level:.8}})).toEqual([{fx:"reverb",value:.3}]);
  expect(interpret("Glitch 80 pour cent",levels)).toEqual([{fx:"glitch",value:.8}]);
  expect(interpret("Je pense que le delay est trop fort",levels)).toEqual([]);
 });
});
describe("effect fade automation",()=>{
 it("starts from the current interpolated level on reversal",()=>{
  const p={cancelScheduledValues:vi.fn(),setValueAtTime:vi.fn(),linearRampToValueAtTime:vi.fn()};
  const sm=new SmoothParam(p as unknown as AudioParam,0);
  sm.to(1,2,1);sm.to(0,2.4,.8);
  expect(p.linearRampToValueAtTime.mock.calls[1][0]).toBeCloseTo(.4);
  expect(p.linearRampToValueAtTime.mock.calls[2][1]).toBeCloseTo(3.2);
  expect(rampValue({from:0,to:1,start:1,end:3},2)).toBe(.5);
  for(const f of Object.values(FX_FADES))expect(f.out).toBeGreaterThan(f.in);
 });
});
