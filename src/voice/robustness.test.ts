import {describe,it,expect,vi} from "vitest";
import {command,commandSignature,quietWindow} from "./commands";
import {validMidi,Lookahead,orderedEvents} from "./engine";
import type {Track} from "./engine";
const track:Track={id:"test",name:"Test",duration:1,volume:.8,muted:false,events:[{t:.5,midi:[128,60,0]},{t:0,midi:[144,60,100]},{t:.3,fx:"delay",value:.65},{t:2,midi:[144,62,100]}]};
describe("local voice command safety",()=>{
 it("accepts French accents, spacing and explicit stop",()=>{
  expect(command("  Réverbération   forte !")).toEqual([{fx:"reverb",value:.85}]);
  expect(command("stop délai")).toEqual([{fx:"delay",value:0}]);
  expect(command("naturel")).toHaveLength(3);
 });
 it("rejects unrelated speech and normalizes synonymous commands",()=>{
  expect(command("je pense que le delay est trop fort")).toEqual([]);
  expect(commandSignature(command("écho"))).toBe(commandSignature(command("delay")));
 });
 it("does not open the gate when a softer note follows a loud note",()=>{
  const notes=[{time:0,velocity:100},{time:80,velocity:10}];
  expect(quietWindow(notes,100,180,35)).toBe(false);
  expect(quietWindow(notes,181,180,35)).toBe(true);
  expect(quietWindow([],0,180,35)).toBe(true);
 });
});
describe("MIDI scheduling",()=>{
 it("rejects malformed MIDI and ignores system messages",()=>{
  expect(validMidi([144,60,127])).toBe(true);
  expect(validMidi([192,0])).toBe(true);
  for(const bytes of [[144,128,1],[144,60],[248],[144,60,NaN],[144,60,-1]])expect(validMidi(bytes)).toBe(false);
 });
 it("sorts notes, rejects out-of-range events and releases all channels",()=>{
  const events=orderedEvents(track);
  expect(events[0]).toEqual({t:0,midi:[144,60,100]});
  expect(events.every(e=>e.t<=1)).toBe(true);
  expect(events.filter(e=>"midi"in e&&e.midi[1]===123)).toHaveLength(16);
 });
 it("schedules only within lookahead, no duplicate events or negative delay",()=>{
  const event=vi.fn(),s=new Lookahead({event},track,10);
  s.tick(9.95);expect(event).toHaveBeenCalledTimes(1);
  s.tick(10);expect(event).toHaveBeenCalledTimes(1);
  s.tick(10.4);expect(event.mock.calls[1][1]).toBeCloseTo(10.4);
  expect(event.mock.calls[2][1]).toBeCloseTo(10.5);
  s.tick(11);expect(s.done).toBe(true);
  const n=event.mock.calls.length;s.tick(12);expect(event).toHaveBeenCalledTimes(n);
 });
});
