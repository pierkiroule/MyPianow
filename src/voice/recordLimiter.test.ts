import {describe,it,expect} from "vitest";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
const source=readFileSync(new URL("../../public/piano-record-v2.worklet.js",import.meta.url),"utf8");
type Engine={process:(i:Float32Array[][],o:Float32Array[][],p:Record<string,Float32Array>)=>boolean;delay:number};
function processor(fast=false){
 type Options={processorOptions:{lookahead:boolean}};
 let C:(new(options?:Options)=>Engine)|undefined;
 runInNewContext(source,{AudioWorkletProcessor:class{port={postMessage:()=>{},onmessage:null};},sampleRate:48000,registerProcessor:(_name:string,ctor:new(options?:Options)=>Engine)=>{C=ctor;}});
 return new C!({processorOptions:{lookahead:!fast}});
}
function render(p:Engine,left:Float32Array,right:Float32Array,ceiling:number){
 const result=[new Float32Array(left.length),new Float32Array(left.length)];
 for(let at=0;at<left.length;at+=128){const n=Math.min(128,left.length-at),out=[new Float32Array(n),new Float32Array(n)];p.process([[left.subarray(at,at+n),right.subarray(at,at+n)]],[out],{width:new Float32Array([1]),ceiling:new Float32Array([ceiling])});result[0].set(out[0],at);result[1].set(out[1],at);}
 return result;
}
describe("stereo peak limiter",()=>{
 it("preserves quiet samples and stereo balance, apart from fixed lookahead",()=>{
  const p=processor(),l=new Float32Array(2048),r=new Float32Array(2048);
  for(let i=0;i<l.length;i++){l[i]=.15*Math.sin(i/17);r[i]=l[i]*.5;}
  const out=render(p,l,r,.8);
  for(let i=p.delay;i<l.length;i++){expect(out[0][i]).toBeCloseTo(l[i-p.delay],6);expect(out[1][i]).toBeCloseTo(r[i-p.delay],6);}
 });
 it("limits both channels at the same gain and keeps transient peaks below ceiling",()=>{
  const p=processor(),l=new Float32Array(2048).fill(.15),r=new Float32Array(2048).fill(.075);
  l[512]=1.8;r[512]=.9;const out=render(p,l,r,.8);
  expect(Math.max(...out[0].map(Math.abs))).toBeLessThanOrEqual(.800001);
  expect(out[0][512+p.delay]).toBeCloseTo(.8,5);expect(out[1][512+p.delay]).toBeCloseTo(.4,5);
 });
});
