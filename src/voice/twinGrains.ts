import type {TwinSample} from "./twinEngine";

export type GrainMaterial={id:string;name:string;rate:number;pcm:Int16Array};
export type GrainPool={material:GrainMaterial;starts:number[];frames:number;peak:number};
export const grainMs=(value:number)=>Math.max(15,Math.min(180,Math.round(Number.isFinite(value)?value:55)));
export const grainDensity=(value:number)=>Math.max(1,Math.min(18,Math.round(Number.isFinite(value)?value:6)));

// Keep only a small local stereo source. Decode with a 24 kHz OfflineAudioContext.
export function makeGrainMaterial(buffer:AudioBuffer,name:string):GrainMaterial{
 if(buffer.duration<.035||buffer.duration>30.001)throw Error("Choisis un extrait audio de 35 ms à 30 secondes.");
 if(!buffer.numberOfChannels||!buffer.length||buffer.sampleRate>48000)throw Error("Format audio incompatible.");
 const l=buffer.getChannelData(0),r=buffer.getChannelData(Math.min(1,buffer.numberOfChannels-1)),pcm=new Int16Array(buffer.length*2);
 let peak=0;for(let i=0;i<buffer.length;i++){for(let c=0;c<2;c++){const x=c===0?l[i]:r[i];if(!Number.isFinite(x))throw Error("Audio invalide.");peak=Math.max(peak,Math.abs(x));pcm[i*2+c]=Math.round(Math.max(-1,Math.min(1,x))*32767);}}
 if(peak<.0005)throw Error("Cette matière est silencieuse.");
 return {id:crypto.randomUUID(),name:name.slice(0,100),rate:buffer.sampleRate,pcm};
}

// Overlapping chops; retain audible windows, not the silence between them.
export function prepareGrains(material:GrainMaterial,ms:number):GrainPool{
 const n=material.pcm.length/2,frames=Math.min(n,Math.max(8,Math.round(material.rate*grainMs(ms)/1000))),hop=Math.max(1,Math.floor(frames/2)),windows:{at:number;peak:number;rms:number}[]=[];
 let global=0,maxRms=0;
 for(let at=0;at+frames<=n;at+=hop){
  let peak=0,power=0;for(let i=at;i<at+frames;i++){const l=material.pcm[i*2]/32768,r=material.pcm[i*2+1]/32768;peak=Math.max(peak,Math.abs(l),Math.abs(r));power+=(l*l+r*r)*.5;}
  const rms=Math.sqrt(power/frames);global=Math.max(global,peak);maxRms=Math.max(maxRms,rms);windows.push({at,peak,rms});
 }
 const starts=windows.filter(w=>w.peak>=Math.max(.0005,global*.025)&&w.rms>=Math.max(.00015,maxRms*.025)).map(w=>w.at);
 if(!starts.length)throw Error("Aucun grain audible dans cette matière.");
 return {material,starts,frames,peak:global};
}

// The choice, onset, duration, micro-transposition and pan are randomized per
// note but repeatable for the same bank seed. No audio DSP is required in play.
export function sprinkleGrains(s:TwinSample,pool:GrainPool,amount:number,density:number,bankSeed=0):Int16Array{
 const a=Math.max(0,Math.min(1,amount)),n=s.pcm.length/2,rate=s.rate;if(!a||!n)return s.pcm.slice();
 const source=pool.material,src=source.pcm,srcRate=source.rate,pcm=new Int16Array(s.pcm.length),mix=new Float32Array(s.pcm.length);
 let peak=0;for(let i=0;i<s.pcm.length;i++)peak=Math.max(peak,Math.abs(s.pcm[i])/32768);if(peak<.00001)return s.pcm.slice();
 let seed=(Math.imul(s.note+1,73856093)^Math.imul(s.velocity+1,19349663)^(s.sustain?83492791:0)^bankSeed)>>>0;
 const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 const level=a*Math.min(.3,peak*.5)/Math.max(.04,pool.peak),perSecond=grainDensity(density);
 // Near-attack grains plus dispersed grains in the body of the note.
 for(let time=.008+rnd()*.025;time<n/rate-.003;time+=.022-Math.log(Math.max(.00001,rnd()))/perSecond){
  const at=Math.floor(time*rate),from=pool.starts[Math.floor(rnd()*pool.starts.length)],speed=.85+rnd()*.3,step=speed*srcRate/rate,len=Math.min(n-at,Math.max(2,Math.floor((pool.frames-1)/step))),pan=(rnd()-.5)*.8,volume=(.4+rnd()*.6)*level;
  for(let i=0;i<len;i++){const p=from+i*step,j=Math.floor(p),f=p-j,k=Math.min(from+pool.frames-1,j+1);if(j>=from+pool.frames)break;
   const env=Math.sin(Math.PI*i/Math.max(1,len-1))**2,idx=(at+i)*2;
   mix[idx]+=((src[j*2]*(1-f)+src[k*2]*f)/32768)*env*volume*(1-pan);
   mix[idx+1]+=((src[j*2+1]*(1-f)+src[k*2+1]*f)/32768)*env*volume*(1+pan);
  }
 }
 let env=0;const follow=1-Math.exp(-1/(rate*.035));
 for(let i=0;i<n;i++){const l=s.pcm[i*2]/32768,r=s.pcm[i*2+1]/32768;env+=follow*(Math.max(Math.abs(l),Math.abs(r))-env);const life=Math.min(1,env/Math.max(.0001,peak*.07)+(i<rate*.06?.25:0)),edge=Math.min(1,(n-i)/Math.max(1,rate*.02));
  // Do not change the original piano; duck grains with the note and prevent clipping.
  for(let c=0;c<2;c++){const dry=c===0?l:r;const wet=mix[i*2+c]*life*edge;const room=wet<0?1+dry:1-dry;pcm[i*2+c]=Math.max(-32768,Math.min(32767,Math.round(dry*32768+Math.max(-room,Math.min(room,wet))*32767)));}
 }
 return pcm;
}
