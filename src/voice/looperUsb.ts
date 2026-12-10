import {constraints} from "../engine/audio/devices";
const usbName=(s:string)=>/usb|yamaha|clavinova|digital\s*piano|\bclp[- ]?\d+/i.test(s)&&!/midi/i.test(s);
export function isLoopUsb(d:{deviceId:string;label:string}){return !!d.deviceId&&usbName(d.label);}
// A browser may return a physical device ID instead of the alias "default".
// Only accept that alias if its actual track also identifies itself as USB.
export function matchesUsb(d:{deviceId:string;label:string},id:string|undefined,label:string){
 if(!isLoopUsb(d))return false;
 if(d.deviceId==="default"||d.deviceId==="communications")return usbName(label);
 if(id&&id!==d.deviceId)return false;
 return usbName(label)||id===d.deviceId&&(!label||label===d.label);
}
export async function listLoopDevices(){if(!navigator.mediaDevices?.enumerateDevices)throw Error("Ouvre Pianow dans Chrome (HTTPS).");const all=await navigator.mediaDevices.enumerateDevices();const inputs=all.filter(d=>d.kind==="audioinput");const known=inputs.filter(isLoopUsb);return {inputs,usb:known.some(d=>d.deviceId!=="default"&&d.deviceId!=="communications")?known.filter(d=>d.deviceId!=="default"&&d.deviceId!=="communications"):known,outputs:all.filter(d=>d.kind==="audiooutput")};}
export async function revealLoopDevices(){
 // Explicit permission action only. Do not connect this temporary stream to any recorder or output.
 const stream=await navigator.mediaDevices.getUserMedia({video:false,audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
 try{return await listLoopDevices();}finally{stream.getTracks().forEach(t=>t.stop());}
}
export async function openLoopUsb(d:MediaDeviceInfo){
 if(!isLoopUsb(d))throw Error("Sélectionne le piano USB.");
 const stream=await navigator.mediaDevices.getUserMedia(constraints(d.deviceId));
 const track=stream.getAudioTracks()[0],settings=track?.getSettings();
 if(!track||track.readyState!=="live"||!matchesUsb(d,settings?.deviceId,track.label)){
  stream.getTracks().forEach(t=>t.stop());throw Error("Source USB non confirmée. Aucun micro de secours utilisé.");
 }
 return {stream,track,settings};
}
export function audioError(error:unknown){const e=error as {name?:string;message?:string};switch(e?.name){
 case "NotAllowedError":case "SecurityError":return "Accès audio refusé. Dans Chrome, autorise Microphone pour ce site, puis réessaie.";
 case "NotFoundError":case "OverconstrainedError":return "Entrée USB introuvable. Rebranche le câble, puis détecte le piano.";
 case "NotReadableError":case "AbortError":return "Entrée audio occupée ou indisponible. Ferme les autres applications audio, puis réessaie.";
 default:return e?.message||String(error);
 }}
