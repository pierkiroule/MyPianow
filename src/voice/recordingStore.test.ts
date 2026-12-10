import {describe,it,expect} from "vitest";
import {neutral,cleanFx} from "./liveRack";
import {pcm24,header24} from "./recordingStore";
describe("recorded PCM and live FX",()=>{
 it("validates persisted FX without changing neutral EQ or stereo",()=>{
  expect(cleanFx({})).toEqual(neutral());
  expect(cleanFx({bass:99,width:-10,ceiling:-40,delay:Infinity})).toMatchObject({bass:9,width:0,ceiling:-12,delay:0});
 });
 it("exports interleaved stereo PCM in 24-bit WAV without reprocessing",()=>{
  const data=pcm24([new Float32Array([1,0]),new Float32Array([-1,.5])]);
  expect(Array.from(data)).toEqual([255,255,127,0,0,128,0,0,0,0,0,64]);
  const d=new DataView(header24(2,48000));expect(d.getUint16(22,true)).toBe(2);expect(d.getUint32(24,true)).toBe(48000);expect(d.getUint16(34,true)).toBe(24);expect(d.getUint32(40,true)).toBe(12);
 });
});
