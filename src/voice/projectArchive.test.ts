import "fake-indexeddb/auto";
import {describe,it,expect,vi} from "vitest";
import {beginRecording,appendRecording,endRecording,recordingChunks,recordings,renameRecording} from "./recordingStore";
import {createScore,saveScore,readScore,saveDraft,point,checkpointScore,finalizeCheckpoint} from "./performance";
import {neutral} from "./liveRack";
import {makeArchive,importArchive} from "./projectArchive";
vi.stubGlobal("navigator",{});
describe("portable projects",()=>{
 it("round trips exact stereo PCM, editable draft, original and sample kit",async()=>{
  let t=await beginRecording(48000,"QA instrument",{name:"Improvisation"});
  const channels=[new Float32Array([.1,-.3,0,.4]),new Float32Array([.2,.3,-.4,0])];t=await appendRecording(t,channels);t=await endRecording(t,false);
  const score={...createScore(neutral(),[{slot:0,name:"Test",rate:48000,channels:[new Float32Array([.2,-.2])]}],true),duration:4/48000,notes:[]};
  await saveScore(t.id,score);await saveDraft(t.id,point(score,"reverb",0,42));
  const blob=await makeArchive(t),copy=await importArchive(blob);
  expect(copy.id).not.toBe(t.id);expect(copy.name).toBe("Improvisation");expect(copy.status).toBe("ready");
  expect(await recordingChunks(copy)).toEqual([channels]);const restored=await readScore(copy.id);
  expect(restored?.original.fx.reverb[0].value).toBe(0);expect(restored?.draft.fx.reverb[0].value).toBe(42);expect(restored?.draft.samples).toEqual(score.samples);
  await renameRecording(copy.id,"Autre nom");expect((await recordings()).find(x=>x.id===copy.id)?.name).toBe("Autre nom");
  const count=(await recordings()).length;await expect(importArchive(blob.slice(0,blob.size-1))).rejects.toThrow();expect((await recordings()).length).toBe(count);
 });
 it("recovers a crash checkpoint once and does not erase subsequent edits",async()=>{
  const id=crypto.randomUUID(),s=createScore(neutral(),[],true);await saveScore(id,s);
  await checkpointScore(id,s,[{at:0,data:[144,60,90]},{at:.3,data:[128,60,64]}],1);
  const recovered=await readScore(id);expect(recovered?.original.midiComplete).toBe(false);expect(recovered?.original.notes[0].pitch).toBe(60);
  await finalizeCheckpoint(id);await saveDraft(id,point((await readScore(id))!.draft,"delay",.2,33));await finalizeCheckpoint(id);
  expect((await readScore(id))?.draft.fx.delay.some(p=>p.value===33)).toBe(true);
 });
});
