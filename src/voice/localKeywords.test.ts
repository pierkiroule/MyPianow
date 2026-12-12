import {describe,it,expect} from "vitest";
import {distance,identify,WORDS} from "./localKeywords";
import type {Feature,Templates} from "./localKeywords";
const sample=(kind:number,length=22):Feature[]=>Array.from({length},(_,i)=>Array.from({length:11},(_,j)=>Math.sin((j+1)*(kind+1)*.83)+.12*Math.cos(i/length*6+j)));
const templates=Object.fromEntries(WORDS.map((word,i)=>[word,[sample(i),sample(i,24),sample(i,20)]])) as Templates;
describe("offline personal keywords",()=>{
 it("recognizes similar temporal patterns",()=>{expect(identify(sample(1,23),templates)).toBe("delay");expect(distance(sample(0),sample(0))).toBeCloseTo(0);});
 it("rejects very short sounds and unrelated spectral patterns",()=>{expect(identify(sample(0,2),templates)).toBeNull();expect(identify(Array.from({length:22},()=>Array(11).fill(5)),templates)).toBeNull();});
 it("rejects ambiguity between commands",()=>{expect(identify(sample(0),{...templates,delay:templates.reverb})).toBeNull();});
});
