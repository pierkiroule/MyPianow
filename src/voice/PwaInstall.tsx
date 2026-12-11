import {useEffect,useState} from "react";
type InstallEvent=Event&{prompt:()=>Promise<unknown>;userChoice:Promise<{outcome:string}>};
export default function PwaInstall(){
 const [prompt,setPrompt]=useState<InstallEvent|null>(null),[installed,setInstalled]=useState(false);
 useEffect(()=>{const display=window.matchMedia("(display-mode: standalone)");setInstalled(display.matches);const before=(e:Event)=>{e.preventDefault();setPrompt(e as InstallEvent);};const done=()=>{setPrompt(null);setInstalled(true);};window.addEventListener("beforeinstallprompt",before);window.addEventListener("appinstalled",done);return()=>{window.removeEventListener("beforeinstallprompt",before);window.removeEventListener("appinstalled",done);};},[]);
 return installed?<p className="rec-caption">Pianow est installé sur cet appareil.</p>:<div className="pwa-install"><p>Installe Pianow pour jouer en plein écran, sans connexion Internet après le premier chargement complet.</p>{prompt?<button onClick={()=>{const e=prompt;setPrompt(null);void e.prompt().catch(()=>{});}}>Installer Pianow</button>:<p className="rec-caption">Dans Chrome : menu ⋮ → Installer l’application (ou Ajouter à l’écran d’accueil).</p>}</div>;
}
