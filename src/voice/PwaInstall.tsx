import {useEffect,useState} from "react";
type InstallEvent=Event&{prompt:()=>Promise<unknown>;userChoice:Promise<{outcome:string}>};
let pendingInstall:InstallEvent|null=null;
if(typeof window!=="undefined"){
 window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();pendingInstall=e as InstallEvent;window.dispatchEvent(new Event("pianow-install-ready"));});
 window.addEventListener("appinstalled",()=>{pendingInstall=null;});
}
export default function PwaInstall(){
 const [prompt,setPrompt]=useState<InstallEvent|null>(()=>pendingInstall),[installed,setInstalled]=useState(false),[waiting,setWaiting]=useState<ServiceWorker|null>(null),[offline,setOffline]=useState(false);
 useEffect(()=>{let active=true;setInstalled(window.matchMedia("(display-mode: standalone)").matches);
 const before=()=>setPrompt(pendingInstall),done=()=>{setPrompt(null);setInstalled(true);},update=(e:Event)=>setWaiting((e as CustomEvent<ServiceWorker>).detail);
 window.addEventListener("pianow-install-ready",before);window.addEventListener("appinstalled",done);window.addEventListener("mypianow-update",update);
 if(navigator.serviceWorker){void navigator.serviceWorker.getRegistration().then(r=>{if(active&&r?.waiting)setWaiting(r.waiting);});void navigator.serviceWorker.ready.then(()=>{if(active)setOffline(true);});}
 return()=>{active=false;window.removeEventListener("pianow-install-ready",before);window.removeEventListener("appinstalled",done);window.removeEventListener("mypianow-update",update);};},[]);
 function install(){const e=prompt;if(!e)return;pendingInstall=null;setPrompt(null);void e.prompt().catch(()=>{});}
 function upgrade(){if(!waiting||!confirm("Mise à jour de MorphoPiano•°. Vérifie que tes créations sont sauvegardées et qu’aucun enregistrement n’est en cours. Continuer ?"))return;navigator.serviceWorker.addEventListener("controllerchange",()=>window.location.reload(),{once:true});waiting.postMessage({type:"SKIP_WAITING"});}
 return <div className="pwa-install"><p>{installed?"MorphoPiano•° est installé.":"Installe MorphoPiano•° pour jouer en plein écran."}</p>{!installed&&(prompt?<button onClick={install}>Installer MorphoPiano•°</button>:<p className="rec-caption">Chrome : menu ⋮ → Installer l’application / Ajouter à l’écran d’accueil.</p>)}<p className="rec-caption">{offline?"Application mise en cache pour un usage hors ligne.":"Chargement du cache hors ligne non confirmé."}</p>{waiting&&<button onClick={upgrade}>Installer la mise à jour</button>}</div>;
}
