import {describe,it,expect} from "vitest";
import {collect} from "./audioLoops";
describe("USB audio looper",()=>{
 it("joins original stereo samples exactly",()=>{
  const parts=[[new Float32Array([.2,.3]),new Float32Array([.1,.4])],[new Float32Array([.5]),new Float32Array([.6])]];
  const output=collect(parts,3);
  expect(output[0]).toEqual(new Float32Array([.2,.3,.5]));expect(output[1]).toEqual(new Float32Array([.1,.4,.6]));
  expect(()=>collect(parts,4)).toThrow("Capture audio incomplète");
 });
});