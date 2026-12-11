import {describe,it,expect,vi} from "vitest";
import {MorphoPedal} from "./morphoPedal";
import {defaults,normalizeMorphos,targetFor,moveMorpho} from "./morpho";
import {neutral} from "./liveRack";
describe("Morpho scenes",()=>{
 it("preserves the input calibration and protection limiter",()=>{const m=defaults()[2];expect(targetFor(m,{...neutral(),inputDb:-15,ceiling:-8})).toMatchObject({inputDb:-15,ceiling:-8,reverb:80,delay:35});});
 it("validates persisted scenes and keeps a nonempty ordered carousel",()=>{const a=defaults();expect(normalizeMorphos([])).toHaveLength(4);expect(moveMorpho(a,a[0].id,1)[1].id).toBe(a[0].id);expect(normalizeMorphos([{...a[0],fade:100,fx:{felt:120}}])[0]).toMatchObject({fade:12,fx:{felt:100}});});
});
describe("central pedal Morpho mode",()=>{
 function setup(){let held=false,enabled=true;const mode=vi.fn(),scan=vi.fn(),advance=vi.fn(),validate=vi.fn(),p=new MorphoPedal({onMode:mode,onScan:scan,onAdvance:advance,onValidate:validate,canUnlock:()=>!held,canUse:()=>enabled,speed:()=>700});let now=0;const send=(v:number,dt=0,ch=0)=>{vi.advanceTimersByTime(dt);now+=dt;return p.handle(v,ch,now);};return {p,mode,scan,advance,validate,send,held:(v:boolean)=>{held=v;},enabled:(v:boolean)=>{enabled=v;}};}
 it("ignores short taps and requires release after sustained hold",()=>{vi.useFakeTimers();try{const a=setup();expect(a.send(127)).toBe(true);expect(a.send(0,200)).toBe(true);expect(a.validate).not.toHaveBeenCalled();expect(a.advance).not.toHaveBeenCalled();a.send(127,100);vi.advanceTimersByTime(501);expect(a.advance).toHaveBeenCalledTimes(1);expect(a.mode).toHaveBeenLastCalledWith(true);a.send(127,720);expect(a.advance).toHaveBeenCalledTimes(2);a.send(0);expect(a.validate).toHaveBeenCalledTimes(1);expect(a.mode).toHaveBeenLastCalledWith(false);}finally{vi.useRealTimers();}});
 it("does not capture ordinary controls when notes are held in direct mode",()=>{vi.useFakeTimers();try{const a=setup();a.held(true);expect(a.send(127)).toBe(false);expect(a.send(0,800)).toBe(false);expect(a.advance).not.toHaveBeenCalled();expect(a.validate).not.toHaveBeenCalled();}finally{vi.useRealTimers();}});
 it("uses hysteresis and ignores different channels",()=>{vi.useFakeTimers();try{const a=setup();a.send(127);a.send(55,300);expect(a.send(0,250,1)).toBe(false);expect(a.advance).toHaveBeenCalledTimes(1);a.send(45);expect(a.validate).not.toHaveBeenCalled();a.send(20);expect(a.validate).toHaveBeenCalledTimes(1);}finally{vi.useRealTimers();}});
 it("cancels without launch on view change, disable or missing release",()=>{vi.useFakeTimers();try{const a=setup();a.send(127);vi.advanceTimersByTime(501);a.p.cancel();a.send(0);expect(a.validate).not.toHaveBeenCalled();a.send(127);vi.advanceTimersByTime(21000);a.send(0);expect(a.validate).not.toHaveBeenCalled();a.send(127);vi.advanceTimersByTime(600);a.enabled(false);a.send(0);expect(a.validate).not.toHaveBeenCalled();}finally{vi.useRealTimers();}});
});
