import {describe,it,expect} from "vitest";
import {chooseInstrumentInput,instrumentInputs,pedalController} from "./instrumentProfile";
const device=(deviceId:string,label:string)=>({deviceId,label,kind:"audioinput",groupId:"x",toJSON:()=>({})} as MediaDeviceInfo);
describe("universal instrument routing",()=>{
 it("selects a single recognized external audio interface, never the built-in mic",()=>{
  const mic=device("mic","Internal microphone"),piano=device("rol","Roland Digital Piano");
  const list={inputs:[mic,piano],usb:[],outputs:[]};
  expect(chooseInstrumentInput(list,"")?.deviceId).toBe("rol");
  expect(chooseInstrumentInput({inputs:[mic],usb:[],outputs:[]},"")).toBeUndefined();
 });
 it("requires explicit selection for generic input and avoids implicit fallback",()=>{
  const other=device("external","Line input");
  const list={inputs:[other],usb:[],outputs:[]};
  expect(instrumentInputs(list)).toHaveLength(1);
  expect(chooseInstrumentInput(list,"")).toBeUndefined();
  expect(chooseInstrumentInput(list,"external")).toBe(other);
  expect(chooseInstrumentInput(list,"missing")).toBeUndefined();
 });
 it("preserves CC66 as default and allows standard MIDI control numbers",()=>{expect(pedalController(undefined)).toBe(66);expect(pedalController(67)).toBe(67);expect(pedalController(123)).toBe(66);});
});