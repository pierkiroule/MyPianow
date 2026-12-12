import {constraints} from "../engine/audio/devices";
import {isLoopUsb,listLoopDevices} from "./looperUsb";
export function isNamedInput(d:Pick<MediaDeviceInfo,"deviceId"|"label"|"kind">){
 return d.kind==="audioinput"&&!!d.label.trim()&&!!d.deviceId&&d.deviceId!=="default"&&d.deviceId!=="communications";
}
export function isInstrumentInput(d:Pick<MediaDeviceInfo,"deviceId"|"label"|"kind">){
 return isNamedInput(d)&&!/(built.in|internal|intégré|interne|microphone|webcam|headset|casque)/i.test(d.label)&&
 (isLoopUsb(d)||/\b(roland|kawai|casio|nord|korg|kurzweil|dexibell|studiologic|focusrite|scarlett|steinberg|motu|behringer|presonus|tascam|audient|m-audio|arturia|komplete audio)\b/i.test(d.label));
}
export function instrumentInputs(result:Awaited<ReturnType<typeof listLoopDevices>>){
 const physical=result.inputs.filter(isNamedInput);
 const usbAliases=result.usb.filter(d=>!physical.some(p=>p.deviceId===d.deviceId)&&["default","communications"].includes(d.deviceId));
 return [...physical,...usbAliases];
}
export function chooseInstrumentInput(result:Awaited<ReturnType<typeof listLoopDevices>>,explicit:string){
 const inputs=instrumentInputs(result);
 if(explicit)return inputs.find(d=>d.deviceId===explicit);
 const known=inputs.filter(d=>isInstrumentInput(d)||isLoopUsb(d)&&["default","communications"].includes(d.deviceId)&&!/microphone|webcam|headset|casque/i.test(d.label));
 return known.length===1?known[0]:undefined;
}
export async function openInstrumentInput(d:MediaDeviceInfo){
 if(!isNamedInput(d)&&!isLoopUsb(d))throw Error("Sélectionne une entrée audio identifiée.");
 const stream=await navigator.mediaDevices.getUserMedia(constraints(d.deviceId));
 const track=stream.getAudioTracks()[0],settings=track?.getSettings();
 const alias=["default","communications"].includes(d.deviceId);
 const verified=!!track&&track.readyState==="live"&&(alias?isLoopUsb({deviceId:d.deviceId,label:track.label}):settings?.deviceId===d.deviceId);
 if(!verified){stream.getTracks().forEach(t=>t.stop());throw Error("Entrée audio demandée non confirmée. Aucun micro de secours utilisé.");}
 return {stream,track,settings};
}
export function pedalController(value:unknown){return typeof value==="number"&&Number.isInteger(value)&&value>=0&&value<=119?value:66;}
export function readPedal(port:string){try{return pedalController(JSON.parse(localStorage.getItem("pianow-pedals-v1")||"{}")[port]);}catch{return 66;}}
export function storePedal(port:string,cc:number){try{const p=JSON.parse(localStorage.getItem("pianow-pedals-v1")||"{}");p[port]=pedalController(cc);localStorage.setItem("pianow-pedals-v1",JSON.stringify(p));}catch{/* session only */}}
