// Small, speaker-trained keyword spotter. No speech API, model download or network.
// Only normalized spectral feature sequences are persisted, never microphone PCM.
export const WORDS=["reverb","delay","glitch","naturel"] as const;
export type Word=typeof WORDS[number];
export type Feature=number[];
export type Templates=Record<Word,Feature[][]>;
const KEY="mypianow-keywords-v1", BANDS=[180,260,370,520,730,1000,1400,1900,2600,3500,4700,6200];
const SAMPLES=3, STEP=20, MIN=9, MAX=85;
const empty=():Templates=>({reverb:[],delay:[],glitch:[],naturel:[]});
export function distance(a:Feature[],b:Feature[]){
 if(!a.length||!b.length||a.length/b.length>2.2||b.length/a.length>2.2)return Infinity;
 let prev=new Float64Array(b.length+1).fill(Infinity);prev[0]=0;
 const width=Math.max(8,Math.ceil(Math.max(a.length,b.length)*.35),Math.abs(a.length-b.length));
 for(let i=1;i<=a.length;i++){
  const row=new Float64Array(b.length+1).fill(Infinity);
  for(let j=Math.max(1,i-width);j<=Math.min(b.length,i+width);j++){
   let d=0;for(let k=0;k<a[i-1].length;k++)d+=(a[i-1][k]-b[j-1][k])**2;
   row[j]=Math.sqrt(d/a[i-1].length)+Math.min(prev[j],row[j-1],prev[j-1]);
  }prev=row;
 }
 return prev[b.length]/Math.max(a.length,b.length);
}
export function identify(frames:Feature[],templates:Templates):Word|null{
 const scores=WORDS.map(word=>{const ds=templates[word].map(t=>distance(frames,t)).sort((a,b)=>a-b);return {word,score:(ds[0]+ds[1])/2};}).sort((a,b)=>a.score-b.score);
 const first=scores[0],second=scores[1];
 if(!Number.isFinite(first.score)||first.score>.95||second.score-first.score<.14||first.score>second.score*.84)return null;
 return first.word;
}
function load():Templates{
 try{const p=JSON.parse(localStorage.getItem(KEY)||"null");if(p&&WORDS.every(w=>Array.isArray(p[w])&&p[w].length<=SAMPLES&&p[w].every((t:Feature[])=>Array.isArray(t)&&t.length>=MIN&&t.length<=MAX&&t.every(f=>Array.isArray(f)&&f.length===BANDS.length-1&&f.every(Number.isFinite)))))return p;}catch{/* use empty */}return empty();
}
export function clearKeywords(){localStorage.removeItem(KEY);}
type Options={context:AudioContext;deviceId?:string;canListen:()=>boolean;onCommand:(w:Word)=>void;onStatus:(text:string)=>void;onError:(text:string)=>void;onTraining:(text:string)=>void};
export class LocalKeywords{
 private stream?:MediaStream;private nodes:AudioNode[]=[];private timer?:number;private closed=false;
 private templates=load();private segment:Feature[]=[];private silence=0;private accepted=false;private floor=.004;private readyAt=0;private nextAt=0;private previous=0;private blocked=false;
 constructor(private options:Options){}
 private target(){return WORDS.find(w=>this.templates[w].length<SAMPLES);}
 private prompt(){const w=this.target();this.options.onTraining(w?'Dis « '+w+' » ('+(this.templates[w].length+1)+'/'+SAMPLES+'). Attends chaque confirmation.':'');}
 async start(){
  const o=this.options,ctx=o.context;
  if(!navigator.mediaDevices?.getUserMedia)throw Error("Microphone indisponible : ouvre le studio en HTTPS.");
  const stream=await navigator.mediaDevices.getUserMedia({video:false,audio:{...(o.deviceId?{deviceId:{exact:o.deviceId}}:{}),channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:false}});
  if(this.closed){stream.getTracks().forEach(t=>t.stop());return;}
  this.stream=stream;
  try{
   const source=ctx.createMediaStreamSource(stream),filter=ctx.createBiquadFilter(),analyser=ctx.createAnalyser();
   filter.type="highpass";filter.frequency.value=170;analyser.fftSize=2048;analyser.smoothingTimeConstant=0;
   this.nodes=[source,filter,analyser];source.connect(filter).connect(analyser); // no destination, no microphone return
   const wave=new Float32Array(analyser.fftSize),spectrum=new Float32Array(analyser.frequencyBinCount);
   const bins=BANDS.map(h=>Math.max(1,Math.min(spectrum.length-1,Math.round(h*analyser.fftSize/ctx.sampleRate))));
   this.readyAt=performance.now()+650;this.nextAt=this.readyAt;
   o.onStatus(this.target()?"Apprentissage vocal local : ne joue pas pendant les exemples.":"Reconnaissance locale personnalisée active.");
   if(this.target())o.onTraining("Micro prêt dans un instant…");
   this.timer=window.setInterval(()=>{
    if(this.closed||ctx.state!=="running")return;
    const now=performance.now();analyser.getFloatTimeDomainData(wave);
    let sum=0;for(const x of wave)sum+=x*x;const rms=Math.sqrt(sum/wave.length);
    if(now<this.readyAt){this.floor=Math.max(.001,Math.min(.03,.90*this.floor+.10*rms));return;}
    if(this.readyAt){this.readyAt=0;this.prompt();}
    if(this.previous&&now-this.previous>100){this.segment=[];this.silence=0;this.blocked=false;}this.previous=now;
    const loud=rms>Math.max(.006,this.floor*2.7);
    if(!this.segment.length&&!loud)this.floor=Math.max(.001,Math.min(.03,.985*this.floor+.015*rms));
    if(now<this.nextAt)return;
    if(this.blocked){if(!loud)this.blocked=false;return;}
    if(!this.segment.length&&!loud)return;
    if(!this.segment.length){this.accepted=o.canListen();if(!this.accepted){this.blocked=true;return;}}
    if(!loud){this.silence++;if(this.silence>=7){const frames=this.segment.slice(0,Math.max(0,this.segment.length-this.silence+1));this.segment=[];this.silence=0;this.finish(frames,now);return;}}else this.silence=0;
    analyser.getFloatFrequencyData(spectrum);const f:Feature=[];
    for(let k=0;k<bins.length-1;k++){let power=0;const end=Math.max(bins[k]+1,bins[k+1]);for(let j=bins[k];j<end;j++)power+=10**(Math.max(-110,spectrum[j])/10);f.push(10*Math.log10(Math.max(1e-11,power/(end-bins[k]))));}
    const mean=f.reduce((a,b)=>a+b,0)/f.length,scale=Math.max(7,Math.sqrt(f.reduce((a,b)=>a+(b-mean)**2,0)/f.length));
    this.segment.push(f.map(x=>(x-mean)/scale));
    if(this.segment.length>MAX){this.segment=[];this.silence=0;this.blocked=true;if(this.target())o.onStatus("Son trop long. Réessaie un mot court.");}
   },STEP);
   stream.getAudioTracks().forEach(t=>t.addEventListener("ended",()=>{if(!this.closed){this.stop();o.onError("Microphone déconnecté. Réactive la voix.");}},{once:true}));
  }catch(e){this.stop();throw e;}
 }
 private finish(frames:Feature[],now:number){
  if(frames.length<MIN||!this.accepted)return;
  const o=this.options,w=this.target();
  if(w){
   this.templates[w].push(frames);try{localStorage.setItem(KEY,JSON.stringify(this.templates));}catch{o.onStatus("Mémoire locale indisponible : apprentissage valable pour cette session.");}
   this.nextAt=now+550;this.prompt();
   if(!this.target())o.onStatus("Apprentissage terminé. Commandes locales actives.");
  }else{
   const match=identify(frames,this.templates);if(match){this.nextAt=now+250;o.onCommand(match);}
  }
 }
 stop(){this.closed=true;clearInterval(this.timer);this.stream?.getTracks().forEach(t=>t.stop());this.nodes.forEach(n=>n.disconnect());this.nodes=[];this.segment=[];}
}
