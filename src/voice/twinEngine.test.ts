import {describe,it,expect} from "vitest";
import {newBank,slots,sampleId,selectSlot,packSample,forgeSample} from "./twinEngine";

describe("Morpho Twin",()=>{
 it("creates distinct scan slots for 88 notes, three dynamics and two pedal states",()=>{
  const b=newBank("CFX","full","USB",1),plan=slots(b);
  expect(b.notes[0]).toBe(21);expect(b.notes.at(-1)).toBe(108);
  expect(plan).toHaveLength(528);expect(new Set(plan.map(s=>sampleId(b.id,s))).size).toBe(528);
  expect(slots(newBank("express","express","USB",1))).toHaveLength(138);
  expect(slots(newBank("test","test","USB",1))).toHaveLength(16);
 });
 it("chooses the nearest note and dynamics without changing pedal state",()=>{
  const b=newBank("CFX","express","USB",1);
  expect(selectSlot(b,62,80,true)).toEqual({note:61,velocity:76,sustain:true});
 });
 it("trims leading silence and preserves relative sample amplitude",()=>{
  const rate=1000,l=new Float32Array(500),r=new Float32Array(500);
  l[180]=.2;r[180]=.1;l[190]=.4;r[190]=.2;
  const s=packSample([l,r],rate,"bank",{note:60,velocity:76,sustain:false});
  expect(s.pcm.length).toBeLessThan(800);
  expect(s.pcm[6]).toBeCloseTo(.2*32767,0);
  expect(s.pcm[7]).toBeCloseTo(.1*32767,0);
  expect(s.pcm[26]).toBeCloseTo(.4*32767,0);
 });
 it("rejects silence, stable background noise and clipping",()=>{
  const slot={note:60,velocity:76,sustain:false},z=new Float32Array(500),noise=new Float32Array(500).fill(.002);
  expect(()=>packSample([z,z],1000,"x",slot)).toThrow(/bruit/);
  expect(()=>packSample([noise,noise],1000,"x",slot)).toThrow(/bruit/);
  z[190]=1;
  expect(()=>packSample([z,z],1000,"x",slot)).toThrow(/saturée/);
 });
 it("creates independent processed PCM and preserves the original and zero-intensity variant",()=>{
  const slot={note:60,velocity:76,sustain:false},pcm=new Int16Array(1600);
  for(let i=0;i<pcm.length;i++)pcm[i]=Math.round(10000*Math.sin(i*.27));
  const s={...slot,bank:"original",id:sampleId("original",slot),rate:1000,pcm};
  const copy=pcm.slice();
  const next=forgeSample(s,"derived","lofi",.8);
  expect(next.bank).toBe("derived");expect(next.id).not.toBe(s.id);expect(next.pcm).not.toEqual(pcm);expect(s.pcm).toEqual(copy);
  expect(forgeSample(s,"zero","felt",0).pcm).toEqual(pcm);
  expect(forgeSample(s,"zero","felt",0).pcm).not.toBe(pcm);
 });
});