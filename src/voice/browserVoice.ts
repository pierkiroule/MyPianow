import type {FX} from "./engine";
import type {Mapping,Transport} from "./voiceLab";

export const phrases=["Enregistre","Stop","Superpose","Nouvelle piste","Lis","Reverb","Plus d’espace","Moins d’écho","Glitch","Piano naturel"];
type Levels=Record<FX,number>;
const norm=(s:string)=>s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[’']/g," ").replace(/[^a-z0-9 ]/g," ").replace(/\s+/g," ").trim();
const fxWords:Record<string,FX>={reverb:"reverb",reverbe:"reverb",reverberation:"reverb",espace:"reverb",delay:"delay",delai:"delay",echo:"delay",glitch:"glitch",repetition:"glitch",beat:"glitch"};
export function interpret(s:string,levels:Levels,config?:Record<FX,{level:number}>):Mapping[]{
 const t=norm(s).replace(/^pianow\s+/,"").replace(/^piano\s+(?=enregistre|stop|superpose|lis|reverb|delay|glitch)/,"");
 const tr:Record<string,Transport>={"enregistre":"record","enregistrer":"record","commence a enregistrer":"record","lance l enregistrement":"record","capture":"record","stop":"stop","arrete":"stop","arrete l enregistrement":"stop","garde ca":"stop","termine":"stop","lis":"play","lecture":"play","rejoue":"play","rejoue ma composition":"play","ecoute":"play","nouvelle piste":"addTrack","ajoute une piste":"addTrack","superpose":"overdub","superposer":"overdub","nouvelle prise":"overdub"};
 if(Object.prototype.hasOwnProperty.call(tr,t))return [{fx:tr[t],value:null}];
 if(/^(naturel|piano naturel|sans effets|coupe (tous )?les effets|stop effets)$/.test(t))return [{fx:"all",value:0}];
 // Fixed, conservative grammar: never infer a command from unrelated conversation.
 const m=t.match(/^(?:(plus|moins)(?: d e?| de la| du| de)? |(coupe|sans|stop|enleve|active|mets|ajoute)(?: la| le| l| du| de la| de)? )?(reverb|reverbe|reverberation|espace|delay|delai|echo|glitch|repetition|beat)(?: (plus|moins|fort|forte|doux|douce|max|maximum|off|on|\d{1,3})(?: pour cent)?)?$/);
 // Common French contractions are normalized to spaces (d'espace -> d espace).
 if(!m)return [];
 const fx=fxWords[m[3]], op=m[1]||m[2]||m[4]||"", suffix=m[4];
 let value=config?.[fx].level??.65;
 if(/^(coupe|sans|stop|enleve|off)$/.test(op)||suffix==="off")value=0;
 else if(op==="plus")value=Math.min(1,levels[fx]+.2);
 else if(op==="moins")value=Math.max(0,levels[fx]-.2);
 else if(/^(fort|forte|max|maximum)$/.test(suffix||""))value=suffix==="fort"||suffix==="forte"?.85:1;
 else if(suffix==="doux"||suffix==="douce")value=.25;
 else if(suffix&&/^\d+$/.test(suffix))value=Math.max(0,Math.min(1,+suffix/100));
 return [{fx,value}];
}
type Result={isFinal:boolean;0:{transcript:string;confidence:number}};
type Recognition={lang:string;continuous:boolean;interimResults:boolean;maxAlternatives:number;onstart:(()=>void)|null;onend:(()=>void)|null;onspeechstart:(()=>void)|null;onresult:((event:{resultIndex:number;results:ArrayLike<Result>})=>void)|null;onerror:((event:{error:string})=>void)|null;start:()=>void;abort:()=>void};
type Constructor=new()=>Recognition;
export function speechConstructor():Constructor|undefined{
 if(typeof window==="undefined")return undefined;
 const w=window as unknown as {SpeechRecognition?:Constructor;webkitSpeechRecognition?:Constructor};
 return w.SpeechRecognition||w.webkitSpeechRecognition;
}
type Options={onText:(text:string)=>void;onState:(active:boolean)=>void;onError:(message:string)=>void;canListen:()=>boolean};
export class BrowserVoice{
 private recognition:Recognition;private wanted=false;private timer?:number;private accepted:boolean|undefined;private lastEnd=0;private failures=0;
 constructor(private options:Options){
  const C=speechConstructor();if(!C)throw Error("Reconnaissance vocale indisponible. Essaie Chrome sur Android.");
  const r=this.recognition=new C();
  r.lang="fr-FR";r.continuous=true;r.interimResults=false;r.maxAlternatives=1;
  r.onstart=()=>{if(!this.wanted){r.abort();return;}this.lastEnd=performance.now();this.accepted=undefined;this.options.onState(true);};
  r.onspeechstart=()=>{this.accepted=this.wanted&&this.options.canListen();};
  r.onresult=e=>{
   if(!this.wanted)return;
   for(let i=e.resultIndex;i<e.results.length;i++){const result=e.results[i];if(!result.isFinal)continue;
    // Some mobile implementations omit speechstart. Gate the fallback at result time.
    if(this.accepted??this.options.canListen()){this.options.onText(result[0].transcript);this.failures=0;}
    this.accepted=false;
   }
  };
  r.onerror=e=>{
   if(!this.wanted)return;
   if(e.error==="no-speech")return;
   if(e.error==="network"&&this.failures++<2)return;
   this.stop();
   const msg:Record<string,string>={"not-allowed":"Microphone refusé : autorise-le dans Chrome.","service-not-allowed":"Reconnaissance refusée par le navigateur.","audio-capture":"Microphone indisponible.","network":"Reconnaissance réseau indisponible. Vérifie Internet.","language-not-supported":"Français non pris en charge."};
   this.options.onError(msg[e.error]||"Reconnaissance vocale : "+e.error);
  };
  r.onend=()=>{
   this.accepted=false;if(!this.wanted)return;
   if(performance.now()-this.lastEnd<700&&++this.failures>4){this.stop();this.options.onError("Reconnaissance interrompue. Réactive le micro.");return;}
   this.timer=window.setTimeout(()=>{if(!this.wanted)return;try{r.start();}catch(e){this.stop();this.options.onError(String(e));}},Math.min(1500,180+this.failures*250));
  };
 }
 start(){this.wanted=true;try{this.recognition.start();}catch(e){this.stop();throw e;}}
 stop(){this.wanted=false;clearTimeout(this.timer);this.recognition.onend=null;try{this.recognition.abort();}catch{/* inactive */}this.options.onState(false);}
}
