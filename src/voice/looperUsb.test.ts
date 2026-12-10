import {describe,it,expect} from "vitest";
import {isLoopUsb,matchesUsb,audioError} from "./looperUsb";
describe("USB connection recovery",()=>{
 it("accepts labeled USB inputs, never a generic default or MIDI-only input",()=>{
  expect(isLoopUsb({deviceId:"default",label:"Default - Yamaha CLP-825"})).toBe(true);
  expect(isLoopUsb({deviceId:"default",label:"Default microphone"})).toBe(false);
  expect(isLoopUsb({deviceId:"a",label:"Yamaha USB MIDI"})).toBe(false);
  expect(isLoopUsb({deviceId:"",label:"USB piano"})).toBe(false);
 });
 it("rejects a substituted microphone and accepts a verified alias",()=>{
  expect(matchesUsb({deviceId:"default",label:"Yamaha USB"},"physical","USB Yamaha")).toBe(true);
  expect(matchesUsb({deviceId:"default",label:"Yamaha USB"},"physical","Built-in microphone")).toBe(false);
  expect(matchesUsb({deviceId:"usb",label:"Yamaha USB"},"other","USB Yamaha")).toBe(false);
  expect(matchesUsb({deviceId:"usb",label:"Yamaha USB"},"usb","")).toBe(true);
 });
 it("explains permission errors",()=>expect(audioError({name:"NotAllowedError"})).toContain("Chrome"));
});