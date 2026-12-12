import {describe,it,expect} from "vitest";
import {emptyLearning,newLife,observe,captureMotif,feedback,rhythmDelay,affinityPitch,ekoVelocity,ekoExpression,relationMix,relationName,sweepRelation,validateLearning,version,restoreVersion,forget} from "./life";
import {decodeIdentity} from "./diagnostico";
describe("Eko local learning",()=>{
 it("counts transitions, rhythm and pedal events without learning while frozen",()=>{const m=emptyLearning(),a={note:60,velocity:60,at:0},b={note:64,velocity:80,at:300};observe(m,a);observe(m,b,a,true);expect(m.observations).toBe(2);expect(m.notes[0]).toBe(1);expect(m.notes[4]).toBe(1);expect(m.transitions[4]).toBe(1);expect(m.rhythm[2]).toBe(1);expect(m.pedals).toBe(1);m.frozen=true;observe(m,b,a);feedback(m,true);expect(m.observations).toBe(2);expect(m.likes).toBe(0);});
 it("bounds and clones motifs",()=>{const m=emptyLearning(),notes=[{note:60,velocity:64,at:20},{note:62,velocity:64,at:50},{note:64,velocity:64,at:90}];for(let i=0;i<30;i++)captureMotif(m,notes);expect(m.motifs).toHaveLength(24);expect(m.motifs[0][0].at).toBe(0);notes[0].note=21;expect(m.motifs[0][0].note).toBe(60);});
 it("sanitizes hostile or malformed imports",()=>{const m=validateLearning({notes:Array(12).fill(-10),transitions:Array(144).fill(1e20),velocity:999,motifs:[[{note:-3},{note:1000},{note:60}]],frozen:"yes"});expect(m.notes.every(n=>n===0)).toBe(true);expect(m.transitions.every(n=>n===1e6)).toBe(true);expect(m.velocity).toBe(127);expect(m.motifs[0][0].note).toBe(21);expect(m.motifs[0][1].note).toBe(108);expect(m.frozen).toBe(false);});
 it("uses learned rhythm and keeps proposals in allowed register",()=>{const m=emptyLearning();m.rhythm[3]=30;expect(rhythmDelay(m,200)).toBeGreaterThan(200);for(let i=0;i<100;i++){const n=affinityPitch(20,[60,64,67],[],m,60,35,24,52,()=>i/100);expect(n).toBeGreaterThanOrEqual(24);expect(n).toBeLessThanOrEqual(52);}});
 it("versions, restores and forgets without retaining erased data",()=>{let l=newLife("test");observe(l.memory,{note:60,velocity:60,at:0});l=version(l,"first");observe(l.memory,{note:62,velocity:70,at:300});expect(l.versions[0].memory.observations).toBe(1);l=restoreVersion(l,l.versions[0].id);expect(l.memory.observations).toBe(1);expect(l.versions).toHaveLength(2);l=forget(l,"all");expect(l.memory.observations).toBe(0);expect(l.versions).toHaveLength(0);});
});
describe("MIDI identity",()=>{it("decodes the universal reply and rejects unrelated SysEx",()=>{expect(decodeIdentity([240,126,127,6,2,67,0,1,2,3,1,0,0,0,247])).toEqual({manufacturer:"Yamaha",family:"00 01",model:"02 03",revision:"01 00 00 00"});expect(decodeIdentity([240,126,127,6,1,247])).toBeNull();});});

describe("Eko gain and expression",()=>{
 it("keeps a normally present Eko audible without flattening dynamics",()=>{const soft=ekoVelocity(30,40,1,115,1,true),normal=ekoVelocity(60,40,1,115,1,true);expect(soft).toBeGreaterThan(45);expect(normal).toBeGreaterThan(75);expect(normal).toBeGreaterThan(soft);expect(ekoVelocity(127,100,1,150,1,true)).toBe(127);});
 it("uses expression instead of a double fade, with velocity fallback",()=>{expect(ekoVelocity(65,50,.25,100,1,true)).toBe(ekoVelocity(65,50,1,100,1,true));expect(ekoExpression(.25,100)).toBe(64);expect(ekoVelocity(65,50,.25,100,1,false)).toBeLessThan(ekoVelocity(65,50,1,100,1,false));expect(ekoExpression(1,0)).toBe(0);expect(ekoVelocity(65,50,1,0,1,false)).toBe(0);});
 it("keeps companions audible and limits the boost",()=>{expect(ekoVelocity(60,50,1,100,3,true)).toBeGreaterThan(60);expect(ekoVelocity(60,50,1,150,3,true)).toBeGreaterThan(ekoVelocity(60,50,1,100,3,true));});
});

describe("Continuous Eko relation",()=>{
 it("moves from simultaneous layers to bounded replies",()=>{const f=relationMix(0,100),m=relationMix(50,100),a=relationMix(100,100);expect(f.overlap).toBe(1);expect(f.reply).toBe(0);expect(m.overlap).toBeGreaterThan(0);expect(m.reply).toBeGreaterThan(0);expect(a.overlap).toBe(0);expect(a.reply).toBe(1);expect(a.rest).toBeGreaterThan(f.rest);expect(relationName(25)).toBe("Entrelacs");});
 it("presence changes probability rather than velocity",()=>{expect(relationMix(40,0).overlap).toBe(0);expect(relationMix(40,0).reply).toBe(0);expect(relationMix(40,50).overlap).toBeCloseTo(relationMix(40,100).overlap/2);});
 it("reverses foot sweep at both ends",()=>{expect(sweepRelation(99,1,.1)).toEqual({value:100,direction:-1});expect(sweepRelation(1,-1,.1)).toEqual({value:0,direction:1});expect(sweepRelation(50,1,1).value).toBe(72);});
});

describe("Harmonic support",()=>{
 it("never adds foreign pitch classes to held chords regardless of surprise or memory",()=>{const m=emptyLearning();m.notes[1]=100000;for(const chord of [[60,64,67],[61,65,68],[62,65,69],[60]])for(const surprise of [0,50,100])for(let n=36;n<=84;n++){const pitch=affinityPitch(n,chord,[],m,60,surprise,36,84,()=>.99);expect(chord.map(x=>x%12)).toContain(pitch%12);}});
 it("uses the most recent gesture when no keys are held",()=>{const m=emptyLearning();const recent=[60,64,67,61,65,68].map((note,at)=>({note,at,velocity:64}));expect([1,5,8]).toContain(affinityPitch(60,[],recent,m,60,100)%12);});
});
