import {describe,it,expect,vi} from "vitest";
import {MorphoPedal} from "./morphoPedal";
import {defaults,normalizeMorphos,targetFor,moveMorpho} from "./morpho";
import {neutral} from "./liveRack";
describe("Morpho scenes",()=>{
 it("preserves the input calibration and protection limiter",()=>{const m=defaults()[2];expect(targetFor(m,{...neutral(),inputDb:-15,ceiling:-8})).toMatchObject({inputDb:-15,ceiling:-8,reverb:80,delay:35});});
 it("validates persisted scenes and keeps a nonempty ordered carousel",()=>{const a=defaults();expect(normalizeMorphos([])).toHaveLength(4);expect(moveMorpho(a,a[0].id,1)[1].id).toBe(a[0].id);expect(normalizeMorphos([{...a[0],fade:100,fx:{felt:120}}])[0]).toMatchObject({fade:12,fx:{felt:100}});});
});
describe("central pedal Morpho mode",()=>{
 function setup(){let held=false;const mode=vi.fn(),scan=vi.fn(),advance=vi.fn(),validate=vi.fn(),p=new MorphoPedal({onMode:mode,onScan:scan,onAdvance:advance,onValidate:validate,canUnlock:()=>!held,canUse:()=>true,speed:()=>700});let now=0;const send=(v:number,dt=0,ch=0)=>{vi.advanceTimersByTime(dt);now+=dt;return p.handle(v,ch,now);};const unlock=()=>{expect(send(127)).toBe(false);expect(send(0,75)).toBe(false);expect(send(127,90)).toBe(false);expect(send(0,75)).toBe(false);};return {p,mode,scan,advance,validate,send,unlock,held:(v:boolean)=>{held=v;}};}
 it("passes ordinary pedal gestures and prevents arming during notes",()=>{vi.useFakeTimers();try{const a=setup();a.held(true);a.unlock();expect(a.mode).not.toHaveBeenCalled();a.held(false);a.send(127,400);a.send(0,600);expect(a.mode).not.toHaveBeenCalled();}finally{vi.useRealTimers();}});
 it("accepts slower real-foot taps with a 450 ms gap",()=>{vi.useFakeTimers();try{const a=setup();a.send(127);a.send(0,300);a.send(127,450);a.send(0,300);expect(a.mode).toHaveBeenLastCalledWith(true);}finally{vi.useRealTimers();}});
 it("unlocks without consuming music, then scrolls and confirms exactly once",()=>{vi.useFakeTimers();try{const a=setup();a.unlock();expect(a.mode).toHaveBeenLastCalledWith(true);expect(a.send(127,100)).toBe(true);expect(a.send(127,1100)).toBe(true);expect(a.advance).toHaveBeenCalledTimes(2);expect(a.send(0,50)).toBe(true);expect(a.validate).not.toHaveBeenCalled();expect(a.send(127,100)).toBe(true);expect(a.send(0,100)).toBe(true);expect(a.validate).toHaveBeenCalledTimes(1);expect(a.mode).toHaveBeenLastCalledWith(false);expect(a.send(127,100)).toBe(false);}finally{vi.useRealTimers();}});
 it("cancels on idle or a note between unlock taps; consumes a cancelled command release",()=>{vi.useFakeTimers();try{const a=setup();a.send(127);a.send(0,75);a.p.noteOn();a.send(127,90);a.send(0,75);expect(a.mode).not.toHaveBeenCalled();a.p.reset();a.unlock();vi.advanceTimersByTime(10001);expect(a.mode).toHaveBeenLastCalledWith(false);a.p.reset();a.unlock();a.send(127,100);a.p.cancel();expect(a.send(0,50)).toBe(true);expect(a.validate).not.toHaveBeenCalled();}finally{vi.useRealTimers();}});
});
