import "fake-indexeddb/auto";
import {describe,it,expect,vi} from "vitest";
import {beginRecording,appendRecording,endRecording,recordingChunks} from "./recordingStore";
import {buildLayerMix,newLayerProject,saveLayerMix} from "./layerMix";
vi.stubGlobal("navigator",{});
const ctx={sampleRate:48000,createBuffer:(_c:number,n:number,rate:number)=>{const channels=[new Float32Array(n),new Float32Array(n)];return {length:n,sampleRate:rate,duration:n/rate,getChannelData:(i:number)=>channels[i]};}} as unknown as BaseAudioContext;
async function take(values:number[],rate=48000){let t=await beginRecording(rate,"Test");t=await appendRecording(t,[Float32Array.from(values),Float32Array.from(values)]);return await endRecording(t,false);}
describe("nondestructive layering",()=>{
 it("aligns independent tracks, preserves volumes, mute and original samples",async()=>{
  const a=await take([.1,.2,.3,.4]),b=await take([.2,.2,.2,.2]);const p=newLayerProject(a);
  p.tracks[0].volume=1;p.tracks.push({takeId:b.id,volume:.5,muted:false,offset:-1/48000});
  const mix=await buildLayerMix(ctx,p,[a,b]);expect(Array.from(mix.getChannelData(0))).toEqual(expect.arrayContaining([expect.closeTo(.2),expect.closeTo(.3),expect.closeTo(.4)]));
  expect(mix.getChannelData(0)[3]).toBeCloseTo(.4);p.tracks[1].muted=true;const muted=await buildLayerMix(ctx,p,[a,b]);expect(muted.getChannelData(0)[0]).toBeCloseTo(.1);expect((await recordingChunks(a))[0][0][0]).toBeCloseTo(.1);
  const saved=await saveLayerMix(mix,"Test");expect(saved.id).not.toBe(a.id);expect(saved.frames).toBe(4);
 });
 it("resamples and limits the final mix without clipping",async()=>{const a=await take([.8,.8,.8],24000),b=await take([.8,.8,.8,.8,.8,.8]);const p=newLayerProject(a);p.tracks[0].volume=1;p.tracks.push({takeId:b.id,offset:0,volume:1,muted:false});const mix=await buildLayerMix(ctx,p,[a,b]);expect(mix.length).toBe(6);expect(Math.max(...mix.getChannelData(0))).toBeCloseTo(.89);});
});