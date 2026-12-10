import {lazy,Suspense} from "react";
import VoiceApp from "./voice/VoiceApp";
const Legacy=lazy(()=>import("./app/StudioApp"));
export default function App(){
  const legacy=typeof window!=="undefined"&&new URLSearchParams(window.location.search).has("legacy");
  return legacy?<Suspense fallback={<p>Ouverture du studio…</p>}><Legacy/></Suspense>:<VoiceApp/>;
}
