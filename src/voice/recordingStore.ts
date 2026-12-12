import {openDB,type DBSchema} from "idb";
export const MAX_TAKE_SECONDS=600;
export type Recording={id:string;created:number;rate:number;frames:number;chunks:number;status:"recording"|"ready"|"interrupted";source:string;name?:string;parentId?:string};
type Chunk={id:string;index:number;frames:number;channels:Float32Array[]};
interface Schema extends DBSchema {takes:{key:string;value:Recording};chunks:{key:[string,number];value:Chunk;indexes:{byTake:string}}}
let db:ReturnType<typeof openDB<Schema>>|undefined;
const database=()=>db??=openDB<Schema>("pianow-recorder-v1",1,{upgrade(d){d.createObjectStore("takes",{keyPath:"id"});d.createObjectStore("chunks",{keyPath:["id","index"]}).createIndex("byTake","id");}});
export async function beginRecording(rate:number,source:string,extra:Pick<Recording,"name"|"parentId">={}):Promise<Recording>{
 const take:Recording={id:crypto.randomUUID(),created:Date.now(),rate,frames:0,chunks:0,status:"recording",source,...extra};await (await database()).put("takes",take);return take;
}
export async function appendRecording(t:Recording,channels:Float32Array[]){
 const frames=channels[0]?.length||0;
 if(!frames||channels.length!==2||channels[1].length!==frames)throw Error("Bloc audio invalide.");
 const next={...t,frames:t.frames+frames,chunks:t.chunks+1};
 const tx=(await database()).transaction(["takes","chunks"],"readwrite");
 await Promise.all([tx.objectStore("chunks").put({id:t.id,index:t.chunks,frames,channels}),tx.objectStore("takes").put(next),tx.done]);return next;
}
export async function endRecording(t:Recording,interrupted:boolean){const next={...t,status:interrupted?"interrupted" as const:"ready" as const};await (await database()).put("takes",next);return next;}
export async function recordings(){return (await (await database()).getAll("takes")).filter(t=>t.frames>0).sort((a,b)=>b.created-a.created);}
export async function deleteRecording(id:string){const tx=(await database()).transaction(["takes","chunks"],"readwrite");let c=await tx.objectStore("chunks").index("byTake").openCursor(id);while(c){await c.delete();c=await c.continue();}await tx.objectStore("takes").delete(id);await tx.done;}
export function pcm24(channels:Float32Array[]){
 const frames=channels[0].length,bytes=new Uint8Array(frames*6);let at=0;
 for(let i=0;i<frames;i++)for(let c=0;c<2;c++){const x=channels[c][i];if(!Number.isFinite(x))throw Error("Échantillon invalide.");const n=Math.round(Math.max(-1,Math.min(1,x))*(x<0?8388608:8388607));bytes[at++]=n&255;bytes[at++]=(n>>8)&255;bytes[at++]=(n>>16)&255;}
 return bytes;
}
export function header24(frames:number,rate:number){
 const h=new ArrayBuffer(44),d=new DataView(h),str=(at:number,s:string)=>{for(let i=0;i<s.length;i++)d.setUint8(at+i,s.charCodeAt(i));};
 str(0,"RIFF");d.setUint32(4,36+frames*6,true);str(8,"WAVE");str(12,"fmt ");d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,2,true);d.setUint32(24,rate,true);d.setUint32(28,rate*6,true);d.setUint16(32,6,true);d.setUint16(34,24,true);str(36,"data");d.setUint32(40,frames*6,true);return h;
}
export async function recordingWav(t:Recording){
 const d=await database(),tx=d.transaction("chunks"),parts:BlobPart[]=[header24(t.frames,t.rate)];let cursor=await tx.store.index("byTake").openCursor(t.id),frames=0,index=0;
 while(cursor){const c=cursor.value;if(c.index!==index++)throw Error("Bloc audio manquant.");parts.push(pcm24(c.channels));frames+=c.frames;cursor=await cursor.continue();}
 await tx.done;if(frames!==t.frames)throw Error("Prise audio incomplète.");return new Blob(parts,{type:"audio/wav"});
}

export async function renameRecording(id:string,name:string){const d=await database(),tx=d.transaction("takes","readwrite"),take=await tx.store.get(id);if(!take)throw Error("Prise introuvable.");await tx.store.put({...take,name:name.trim().slice(0,100)||undefined});await tx.done;}
export async function recoverRecordings(){
 const recover=async()=>{const d=await database(),tx=d.transaction("takes","readwrite");for(const t of await tx.store.getAll()){if(t.status==="recording"){if(!t.frames)await tx.store.delete(t.id);else await tx.store.put({...t,status:"interrupted"});}}await tx.done;};
 // Never reclassify another active tab's recording.
 if(navigator.locks)await navigator.locks.request("mypianow-capture",{ifAvailable:true},async lock=>{if(lock)await recover();});
}
export async function* iterateRecordingChunks(t:Recording){
 const d=await database();let index=0,frames=0;
 while(index<t.chunks){const batch=await d.getAll("chunks",IDBKeyRange.bound([t.id,index],[t.id,Math.min(t.chunks-1,index+15)]),16);if(!batch.length)throw Error("Bloc audio manquant.");
  for(const c of batch){if(c.index!==index++||c.id!==t.id||c.channels.length!==2||c.channels.some(v=>v.length!==c.frames))throw Error("Bloc audio manquant ou invalide.");frames+=c.frames;yield c.channels;}
 }
 if(frames!==t.frames)throw Error("Prise audio incomplète.");
}
export async function recordingChunks(t:Recording){const chunks:Float32Array[][]=[];for await(const channels of iterateRecordingChunks(t))chunks.push(channels);return chunks;}
export async function checkStorage(rate:number,seconds:number,extraBytes=0){
 if(!navigator.storage?.estimate)return;
 const e=await navigator.storage.estimate();if(typeof e.quota==="number"&&typeof e.usage==="number"&&e.quota-e.usage<rate*seconds*8+8*1024*1024+Math.max(0,extraBytes))throw Error("Espace local insuffisant pour cette prise. Exporte tes créations et libère de la place.");
}
