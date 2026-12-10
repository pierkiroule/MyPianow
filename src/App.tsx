import {lazy,Suspense} from "react";
import LooperApp from "./voice/LooperApp";
const Legacy=lazy(()=>import("./app/StudioApp"));
const Multitrack=lazy(()=>import("./voice/VoiceApp"));
export default function App(){
 const params=typeof window!=="undefined"?new URLSearchParams(window.location.search):new URLSearchParams();
 return <Suspense fallback={<p>Ouverture du studio…</p>}>{params.has("legacy")?<Legacy/>:params.has("multipiste")||params.has("advanced")?<Multitrack/>:<LooperApp/>}</Suspense>;
}
