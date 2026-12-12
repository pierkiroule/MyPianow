import type {FX} from "./engine";
export function command(s:string):{fx:FX;value:number|null}[] {
 const text=s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z ]/g," ").replace(/\s+/g," ").trim();
 if(/^(naturel|piano naturel|libere|stop effets)$/.test(text))return (["reverb","delay","glitch"] as FX[]).map(fx=>({fx,value:0}));
 const match=text.match(/^(?:(stop|sans|coupe) )?(reverb(?:eration)?|delay|delai|echo|glitch|repetition)(?: (fort|forte|doux|douce|maximum|off))?$/);
 if(!match)return [];
 return [{fx:/^rev/.test(match[2])?"reverb":/glitch|repetition/.test(match[2])?"glitch":"delay",value:match[1]||match[3]==="off"?0:match[3]==="maximum"?1:match[3]==="fort"||match[3]==="forte"?.85:match[3]==="doux"||match[3]==="douce"?.25:null}];
}

export type Attack={time:number;velocity:number};
export function quietWindow(notes:readonly Attack[],now:number,gap:number,threshold:number){
 return !notes.some(n=>n.time<=now&&now-n.time<gap&&n.velocity>threshold);
}
export function commandSignature(actions:{fx:FX;value:number|null}[]){
 return actions.map(a=>a.fx+":"+String(a.value)).join("|");
}
