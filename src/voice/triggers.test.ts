import {describe,it,expect} from "vitest";
import {TriggerEngine,MarkerClock,validCondition,validAction} from "./triggers";
import type {Rule,Condition} from "./triggers";
const rule=(id:string,condition:Condition):Rule=>({id,name:id,enabled:true,condition,mapping:[{fx:"delay",value:.6}]});
describe("Pianow universal triggers",()=>{
 it("matches exact chords once until release and ignores playback messages not sent to the engine",()=>{
  const t=new TriggerEngine(()=>[rule("triad",{kind:"chord",notes:[60,64,67]})]);
  expect(t.midi([144,60,90],0)).toEqual([]);expect(t.midi([144,64,90],10)).toEqual([]);
  expect(t.midi([144,67,90],20).map(e=>e.id)).toEqual(["triad"]);
  expect(t.midi([144,67,90],600)).toEqual([]);
  t.midi([128,67,0],610);expect(t.midi([144,67,90],620).map(e=>e.id)).toEqual(["triad"]);
 });
 it("latches a pedal and respects note cooldown",()=>{
  const t=new TriggerEngine(()=>[rule("pedal",{kind:"pedal",cc:67}),rule("note",{kind:"note",note:108})]);
  expect(t.midi([176,67,100],0).map(e=>e.id)).toEqual(["pedal"]);expect(t.midi([176,67,127],600)).toEqual([]);
  t.midi([176,67,0],650);expect(t.midi([176,67,127],700).map(e=>e.id)).toEqual(["pedal"]);
  expect(t.midi([144,108,90],800).map(e=>e.id)).toEqual(["note"]);expect(t.midi([144,108,90],820)).toEqual([]);
 });
 it("triggers density and silence on edges, never an initial silence",()=>{
  const t=new TriggerEngine(()=>[rule("dense",{kind:"density",min:2}),rule("quiet",{kind:"silence",ms:500})]);
  expect(t.tick(1000)).toEqual([]);t.midi([144,60,60],1100);
  expect(t.midi([144,64,60],1200).map(e=>e.id)).toEqual(["dense"]);
  expect(t.tick(2000)).toEqual([]);t.midi([128,60,0],2100);
  expect(t.midi([128,64,0],2110).map(e=>e.id)).toEqual(["quiet"]);expect(t.tick(4000)).toEqual([]);
 });
 it("emits ordered markers exactly once, including zero and simultaneous markers",()=>{
  const clock=new MarkerClock([rule("late",{kind:"marker",at:2}),rule("first",{kind:"marker",at:0}),rule("second",{kind:"marker",at:2}),{...rule("off",{kind:"marker",at:1}),enabled:false}]);
  expect(clock.due(-.01)).toEqual([]);expect(clock.due(0).map(e=>e.id)).toEqual(["first"]);expect(clock.due(1)).toEqual([]);
  expect(clock.due(2.1).map(e=>e.id)).toEqual(["late","second"]);expect(clock.due(5)).toEqual([]);
 });
 it("rejects malformed configuration",()=>{
  expect(validCondition({kind:"chord",notes:[60,60]})).toBe(false);expect(validCondition({kind:"marker",at:Infinity})).toBe(false);expect(validAction({fx:"delay",value:2})).toBe(false);expect(validAction({fx:"stop",value:null})).toBe(true);
 });
});
