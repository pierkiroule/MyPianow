import {describe,it,expect} from "vitest";
import {chooseMidiPort,exactMatch,audioIdentity,audioRouteKey} from "./pianoProfile";
const port=(id:string,name:string,manufacturer="")=>({id,name,manufacturer}) as MIDIPort;
const device=(id:string,label:string,kind:MediaDeviceKind="audioinput")=>({deviceId:id,label,kind,groupId:""}) as MediaDeviceInfo;
describe("automatic piano connection",()=>{
 it("selects the remembered port among multiple devices, requiring ID and name",()=>{const p=port("a","Yamaha CLP-825","Yamaha"),q=port("b","Other");expect(chooseMidiPort([p,q],{id:"a",name:"Yamaha CLP-825"},"")).toBe(p);expect(exactMatch([device("a","different")],{id:"a",name:"piano"},audioIdentity)).toBeUndefined();});
 it("pairs a single identifiable piano and refuses ambiguous ports",()=>{const a=port("a","Yamaha CLP","Yamaha"),b=port("b","Other controller"),c=port("c","Yamaha CLP","Yamaha");expect(chooseMidiPort([a,b],undefined,"Yamaha USB")).toBe(a);expect(chooseMidiPort([a,c],undefined,"Yamaha USB")).toBeUndefined();expect(chooseMidiPort([port("1","One"),port("2","Two")],undefined,"")).toBeUndefined();});
 it("invalidates remembered audio confirmation for changed input or output routing",()=>{const d=device("1","Yamaha"),o=device("2","USB output","audiooutput"),s=audioRouteKey(audioIdentity(d),"2",[d,o]);expect(audioRouteKey(audioIdentity(d),"2",[o,d])).toBe(s);expect(audioRouteKey(audioIdentity(d),"",[d,o])).not.toBe(s);expect(audioRouteKey(audioIdentity(d),"2",[d,o,device("3","Headphones","audiooutput")])).not.toBe(s);});
});
