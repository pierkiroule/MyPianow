import {describe,it,expect} from "vitest";
import {resolveMapping,recognize,trained,extractCapture,addExample} from "./voiceLab";
import type {VoiceProfile,VoiceEntry} from "./voiceLab";
const f=(n:number,len=25)=>Array.from({length:len},(_,i)=>Array.from({length:11},(_,j)=>Math.sin((j+1)*(n+1)*.83)+.1*Math.cos(i/len*6+j)));
const entry=(n:number):VoiceEntry=>({id:String(n),word:"word"+n,mapping:[{fx:"reverb",value:.8}],quiet:[f(n),f(n),f(n)],playing:[f(n),f(n),f(n),f(n),f(n)]});
describe("voice workshop",()=>{
 it("applies a multi-effect mapping in order without changing other effects",()=>{
  expect(resolveMapping([{fx:"reverb",value:.8},{fx:"delay",value:.35},{fx:"glitch",value:0}],{reverb:0,delay:0,glitch:.6})).toEqual({reverb:.8,delay:.35,glitch:0});
  expect(resolveMapping([{fx:"all",value:0},{fx:"delay",value:null}],{reverb:1,delay:1,glitch:1})).toEqual({reverb:0,delay:.65,glitch:0});
 });
 it("requires three quiet and five musical examples",()=>{
  const e=entry(0),p:VoiceProfile={entries:[{...e,playing:e.playing.slice(0,4)}],background:[]};
  expect(trained(p.entries[0])).toBe(false);expect(recognize(f(0),p)).toBeNull();
  const next=addExample(p,e.id,"playing",f(0));expect(trained(next.entries[0])).toBe(true);
  expect(addExample(next,e.id,"playing",f(0)).entries[0].playing).toHaveLength(5);
 });
 it("recognizes custom words and rejects ambiguity and learned piano",()=>{
  const p={entries:[entry(0),entry(1)],background:[]};
  expect(recognize(f(1),p)?.id).toBe("1");
  expect(recognize(f(1),{...p,background:[f(1)]})).toBeNull();
  expect(recognize(f(1),{entries:[entry(1),{...entry(1),id:"other"}],background:[]})).toBeNull();
 });
 it("extracts a timed example above the local noise floor",()=>{
  const frames=f(0,70),energy=Array.from({length:70},(_,i)=>i>=20&&i<45?.06:.004);
  expect(extractCapture(frames,energy,[.003,.004,.004],"quiet")?.length).toBe(29);
  expect(extractCapture(frames,energy.map(()=>.004),[.004],"quiet")).toBeNull();
 });
});
