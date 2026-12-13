import {mkdir,copyFile,writeFile} from "node:fs/promises";
const root="public/licenses";await mkdir(root,{recursive:true});
for(const name of ["react","react-dom","vite"])await copyFile("node_modules/"+name+"/LICENSE",root+"/"+name+"-LICENSE.txt");
await writeFile(root+"/index.html",'<!doctype html><html lang="fr"><meta charset="utf-8"><title>MorphoPiano — Licences</title><h1>Composants tiers</h1><ul>'+["react","react-dom","vite"].map(n=>'<li><a href="'+n+'-LICENSE.txt">'+n+'</a></li>').join("")+'</ul></html>');
