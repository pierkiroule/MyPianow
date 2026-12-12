import {describe,it,expect} from "vitest";
import {prepareGrains,sprinkleGrains} from "./twinGrains";
import type {GrainMaterial} from "./twinGrains";
import type {TwinSample} from "./twinEngine";

const rate=8000;
function matter():GrainMaterial{
 const pcm=new Int16Array(rate*2);
 for(let i=rate/4;i<rate/2;i++)pcm[i*2]=pcm[i*2+1]=Math.round(22000*Math.sin(i*.72));
 return {id:"material",name:"wood.wav",rate,pcm};
}
function note():TwinSample{
 const pcm=new Int16Array(rate*4);for(let i=0;i<pcm.length/2;i++)pcm[i*2]=pcm[i*2+1]=Math.round(13000*Math.sin(i*.17)*Math.exp(-i/(rate*2)));
 return {id:"note",bank:"piano",note:60,velocity:76,sustain:false,rate,pcm};
}
describe("Imported granular patina",()=>{
 it("extracts audible windows and excludes quiet sections",()=>{
  const pool=prepareGrains(matter(),55);
  expect(pool.starts.length).toBeGreaterThan(0);
  expect(pool.starts.every(i=>i+pool.frames>rate/4&&i<rate/2)).toBe(true);
  expect(()=>prepareGrains({...matter(),pcm:new Int16Array(rate*2)},55)).toThrow(/audible/);
 });
 it("bakes different seeded grain arrangements without modifying the source",()=>{
  const m=matter(),s=note(),dry=s.pcm.slice(),src=m.pcm.slice(),pool=prepareGrains(m,55);
  const a=sprinkleGrains(s,pool,.9,6,123),b=sprinkleGrains(s,pool,.9,6,123),c=sprinkleGrains(s,pool,.9,6,456);
  expect(a).toEqual(b);expect(a).not.toEqual(c);expect(a).not.toEqual(dry);expect(a.length).toBe(dry.length);
  expect(s.pcm).toEqual(dry);expect(m.pcm).toEqual(src);expect(sprinkleGrains(s,pool,0,6,123)).toEqual(dry);
 });
 it("adapts to a different output rate and does not add noise to a silent note",()=>{
  const pool=prepareGrains(matter(),100),s=note();
  expect(sprinkleGrains({...s,rate:16000},pool,1,18,4).length).toBe(s.pcm.length);
  expect(sprinkleGrains({...s,pcm:new Int16Array(s.pcm.length)},pool,1,18,4).every(x=>x===0)).toBe(true);
 });
});