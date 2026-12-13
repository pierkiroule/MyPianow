// Local device preferences. IDs are verified against currently connected ports.
export type DeviceIdentity={id:string;name:string};
export type PianoProfile={audio?:DeviceIdentity;midiIn?:DeviceIdentity;midiOut?:DeviceIdentity;sink?:DeviceIdentity;approvedRoute?:string};
const KEY="pianow-piano-profile-v2";
function identity(v:unknown):DeviceIdentity|undefined{if(!v||typeof v!=="object")return;const x=v as DeviceIdentity;return typeof x.id==="string"&&x.id&&typeof x.name==="string"&&x.name?{id:x.id,name:x.name}:undefined;}
export function readPianoProfile():PianoProfile{try{const p=JSON.parse(localStorage.getItem(KEY)||"{}");return {audio:identity(p.audio),midiIn:identity(p.midiIn),midiOut:identity(p.midiOut),sink:identity(p.sink),approvedRoute:typeof p.approvedRoute==="string"?p.approvedRoute:undefined};}catch{return {};}}
export function writePianoProfile(p:PianoProfile){try{localStorage.setItem(KEY,JSON.stringify(p));}catch{/* session only */}}
export const audioIdentity=(d:MediaDeviceInfo):DeviceIdentity=>({id:d.deviceId,name:d.label});
export const midiIdentity=(p:MIDIPort):DeviceIdentity=>({id:p.id,name:p.name||p.id});
export function exactMatch<T>(items:T[],saved:DeviceIdentity|undefined,identify:(x:T)=>DeviceIdentity):T|undefined{return saved?items.find(x=>{const d=identify(x);return d.id===saved.id&&d.name===saved.name;}):undefined;}
const keyboard=/yamaha|clavinova|\bclp[- ]?\d+|roland|kawai|casio|nord|korg|kurzweil|dexibell|studiologic|piano/i;
function family(name:string){return name.toLowerCase().match(/yamaha|clavinova|clp[- ]?\d+|roland|kawai|casio|nord|korg|kurzweil|dexibell|studiologic/)?.[0]?.replace(/[- ]/g,"")||"";}
export function chooseMidiPort<T extends MIDIPort>(ports:T[],saved:DeviceIdentity|undefined,audioName:string,peerName=""):T|undefined{
 const savedPort=exactMatch(ports,saved,midiIdentity);if(savedPort)return savedPort;
 const norm=(s:string)=>s.toLowerCase().replace(/\b(input|output|in|out|midi)\b/g,"").replace(/[^a-z0-9]/g,"");
 const peer=norm(peerName);if(peer){const matches=ports.filter(p=>norm(p.name||"")===peer);if(matches.length===1)return matches[0];}
 const f=family(audioName);if(f){const matches=ports.filter(p=>family((p.manufacturer||"")+" "+(p.name||""))===f);if(matches.length===1)return matches[0];if(matches.length>1)return;}
 const known=ports.filter(p=>keyboard.test((p.manufacturer||"")+" "+(p.name||"")));if(known.length===1)return known[0];if(known.length>1)return;
 return ports.length===1?ports[0]:undefined;
}
export function audioRouteKey(input:DeviceIdentity,output:string,devices:MediaDeviceInfo[]){return JSON.stringify([input.id,input.name,output,devices.filter(d=>d.kind==="audioinput"||d.kind==="audiooutput").map(d=>[d.kind,d.deviceId,d.label]).sort((a,b)=>a.join(":").localeCompare(b.join(":")))]);}

// Share one Web MIDI session between native studio and PianoMorphoz.
// Do not cache failures; a manual retry may request a fresh session if no ports exist.
let sharedMidi: MIDIAccess | null = null;
let pendingMidi: Promise<MIDIAccess> | null = null;
export function cachedPianoMidiAccess(){ return sharedMidi; }
export function getPianoMidiAccess(refreshEmpty=false):Promise<MIDIAccess>{
 if(!window.isSecureContext)return Promise.reject(Error("Web MIDI nécessite HTTPS."));
 if(typeof navigator.requestMIDIAccess!=="function")return Promise.reject(Error("Web MIDI indisponible : ouvre le site dans Chrome ou Edge, hors navigateur intégré."));
 if(pendingMidi)return pendingMidi;
 if(sharedMidi&&(!refreshEmpty||[...sharedMidi.inputs.values(),...sharedMidi.outputs.values()].some(p=>p.state==="connected")))return Promise.resolve(sharedMidi);
 let request:Promise<MIDIAccess>;
 try{request=navigator.requestMIDIAccess({sysex:false});}catch(e){return Promise.reject(e);}
 const promise=request.catch(async (error:unknown)=>{
  sharedMidi=null;
  const message=error instanceof Error?error.message:String(error);
  if(!/platform dependent initialization failed/i.test(message))throw error;
  // Some browser MIDI backends fail their first initialization. Retry serially,
  // without requesting elevated SysEx permission or opening competing sessions.
  for(const delay of [350,900]){
   await new Promise<void>(resolve=>setTimeout(resolve,delay));
   try{return await navigator.requestMIDIAccess({sysex:false});}
   catch(next){if(!/platform dependent initialization failed/i.test(next instanceof Error?next.message:String(next)))throw next;}
  }
  throw Error("Le service MIDI du navigateur n’a pas pu démarrer après trois essais. Aucun port MIDI accessible. Vérifie la connexion USB et les permissions MIDI de Chrome.");
 }).then(a=>{sharedMidi=a;return a;});
 pendingMidi=promise;
 void promise.then(()=>{if(pendingMidi===promise)pendingMidi=null;},()=>{if(pendingMidi===promise)pendingMidi=null;});
 return promise;
}
