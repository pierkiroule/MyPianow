import {describe,it,expect} from "vitest";
import {newBank,slots,sampleId,selectSlot,packSample,forgeSample,blendSample,fuseSample} from "./twinEngine";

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
 it("bakes random patina reproducibly with a seed and leaves original intact",()=>{
  const rate=8000,pcm=new Int16Array(rate*2);
  for(let i=0;i<rate;i++){pcm[i*2]=pcm[i*2+1]=Math.round(14000*Math.sin(i*.17)*Math.exp(-i/rate));}
  const slot={note:60,velocity:76,sustain:false},s={...slot,bank:"original",id:sampleId("original",slot),rate,pcm};
  const copy=pcm.slice(),a=forgeSample(s,"a","patina",.85,123),b=forgeSample(s,"b","patina",.85,123),c=forgeSample(s,"c","patina",.85,456);
  expect(a.pcm).toEqual(b.pcm);expect(a.pcm).not.toEqual(c.pcm);expect(a.pcm.length).toBe(pcm.length);
  expect(s.pcm).toEqual(copy);expect(forgeSample(s,"zero","patina",0,456).pcm).toEqual(copy);
  expect(forgeSample({...s,pcm:new Int16Array(pcm.length)},"silent","patina",1,123).pcm.every(x=>x===0)).toBe(true);
 });
 it("fuses multiple offline recipes without modifying source PCM",async()=>{
  const rate=8000,pcm=new Int16Array(rate*2);for(let i=0;i<pcm.length;i++)pcm[i]=Math.round(12000*Math.sin(i*.27));
  const source={note:60,velocity:76,sustain:false,id:"source",bank:"base",rate,pcm};
  const copy=pcm.slice();
  const layers=[{layer:{id:"a",recipe:"felt" as const,amount:80,seed:1}},{layer:{id:"b",recipe:"patina" as const,amount:75,seed:2}}];
  const result=await fuseSample(source,"fused",layers);
  expect(result.pcm).not.toEqual(copy);expect(result.bank).toBe("fused");expect(result.pcm.length).toBe(copy.length);expect(source.pcm).toEqual(copy);
  expect((await fuseSample(source,"zero",layers.map(x=>({layer:{...x.layer,amount:0}})))).pcm).toEqual(copy);
 });
 it("aligns a second instrument by note and sample rate and keeps the base shape",()=>{
  const slot={note:60,velocity:76,sustain:false},pcm=new Int16Array(1600).fill(1000),source={...slot,bank:"base",id:"a",rate:8000,pcm};
  const second={...source,note:72,rate:16000,pcm:new Int16Array(1600).fill(3000)};
  const mix=blendSample(source,second,.5,"fused");
  expect(mix.pcm.length).toBe(pcm.length);expect(mix.pcm[100]).toBe(2000);expect(source.pcm[100]).toBe(1000);
  expect(blendSample(source,second,0,"fused").pcm).toEqual(pcm);
 });
});