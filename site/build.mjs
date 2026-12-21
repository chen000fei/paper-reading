import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {diagram} from './draw.mjs';
const repo='chen000fei/paper-reading',base='https://chen000fei.github.io/paper-reading/';
const root='_site', text=p=>fs.readFileSync(p,'utf8');
const write=(p,v)=>fs.writeFileSync(root+'/'+p,v);
const enc=p=>p.split('/').map(s=>encodeURIComponent(s).replaceAll('(','%28').replaceAll(')','%29')).join('/');
const md=s=>s.replace(/[\[\]<>|]/g,' ').replace(/\s+/g,' ').trim();
const hash=s=>createHash('sha256').update(s).digest('hex').slice(0,12);
function files(folder=''){
 return fs.readdirSync(folder||'.',{withFileTypes:true}).flatMap(f=>{
   if(f.name.startsWith('.')||['site','node_modules','_site','dist','vendor','build','README.md','LICENSE.md','AGENTS.md'].includes(f.name))return [];
   const p=path.join(folder,f.name);
   if(f.isDirectory())return files(p);
   return f.isFile()&&/\.(pdf|md|excalidraw)$/i.test(f.name)?[p]:[];
 }).sort();
}
const list=files(), drawings=list.filter(p=>/\.excalidraw(\.md)?$/i.test(p)), notes=list.filter(p=>/\.md$/i.test(p)&&!drawings.includes(p));
const papers=[], ids=new Set(),used=new Set();
for(const pdf of list.filter(p=>/\.pdf$/i.test(p))){
 const stem=pdf.slice(0,-4),file=path.basename(stem),arxiv=file.match(/^(\d{4}\.\d{4,5})(?:v\d+)?\s+/)?.[1];
 const same=notes.filter(n=>path.dirname(n)===path.dirname(pdf));
 const note=same.find(n=>n.slice(0,-3)===stem)||same.find(n=>text(n).includes('[['+path.basename(pdf)+']]'))||(same.length===1&&list.filter(p=>p.endsWith('.pdf')&&path.dirname(p)===path.dirname(pdf)).length===1?same[0]:null);
 if(note)used.add(note);
 papers.push({pdf,note,arxiv,file});
}
for(const note of notes.filter(n=>!used.has(n)))papers.push({note,file:path.basename(note,'.md')});
fs.mkdirSync(root,{recursive:true});
for(const p of papers){
 const source=p.pdf||p.note;
 p.id=p.arxiv||hash(source);
 if(ids.has(p.id))p.id+='-'+hash(source);
 ids.add(p.id);
 p.group=source.includes('/')?source.split('/')[0]:'Papers';
 p.title=p.file.replace(/^\d{4}\.\d{4,5}(?:v\d+)?\s+/,'');
 if(p.arxiv==='2303.09491')p.title='Challenges and opportunities in quantum machine learning';
 p.source='https://github.com/'+repo+'/blob/main/'+enc(p.note||p.pdf);
 if(p.pdf)fs.copyFileSync(p.pdf,root+'/'+p.id+'.pdf');
 if(!p.note)continue;
 const dir=path.dirname(p.note), diagrams={};
 const raw=text(p.note);
 for(const [,name] of raw.matchAll(/!\[\[([^|\]]+?\.excalidraw(?:\.md)?)(?:\|[^\]]*)?\]\]/gi)){
   const match=drawings.filter(d=>d===name||d===name+'.md'||d.endsWith('/'+name)||d.endsWith('/'+name+'.md'));
   const file=match.find(d=>d.startsWith(dir+'/'))||match[0];
   if(!file){console.warn('Missing drawing',name);continue;}
   const filename='figure-'+hash(file)+'.svg';
   try{write(filename,diagram(text(file)));diagrams[name]=filename;}
   catch(e){console.warn(file,e.message);}
 }
 p.diagrams=Object.keys(diagrams).length;
 write(p.id+'.json',JSON.stringify({raw,diagrams}));
}
write('papers.json',JSON.stringify(papers));
for(const file of ['index.html','reader.js','reader.css','cover.svg','gpt.webp','Claude-callout.css','GPT-callout.css','Gemini-callout.css','QA-logos.css'])fs.copyFileSync('site/'+file,root+'/'+file);
const npm=process.env.READER_MODULES;
if(npm){
 const copy=(a,b)=>fs.cpSync(path.join(npm,a),path.join(root,b),{recursive:true});
 copy('markdown-it/dist/markdown-it.min.js','markdown.js');
 for(const file of ['katex.min.js','katex.min.css','fonts'])copy('katex/dist/'+file,file);
 for(const file of ['build/pdf.min.mjs','build/pdf.worker.min.mjs','cmaps','standard_fonts','wasm'])copy('pdfjs-dist/'+file,path.basename(file));
 for(const name of ['pdfjs-dist','markdown-it','katex'])for(const f of fs.readdirSync(path.join(npm,name)).filter(f=>/^licen[cs]e/i.test(f)))copy(name+'/'+f,'licenses/'+name+'-'+f+'.txt');
}
const start='<!-- reader:start -->',end='<!-- reader:end -->';
const table=[start,'','[![在线阅读 · Open reader](site/cover.svg)]('+base+')','','[**打开在线阅读室 →**]('+base+')　选择论文，点击笔记中的页码可跳转至 PDF 原文。',''];
for(const group of new Set(papers.map(p=>p.group))){
 table.push('## '+md(group),'','论文 · Paper | 在线阅读 · Read | 源文件 · Source','--- | --- | ---');
 for(const p of papers.filter(p=>p.group===group)){
  const paper=(p.arxiv?'['+p.arxiv+'](https://arxiv.org/abs/'+p.arxiv+') · ':'')+md(p.title);
  table.push(paper+' | ['+(p.note&&p.pdf?'双栏阅读':p.note?'阅读笔记':'阅读 PDF')+' ↗]('+base+'?paper='+p.id+') | '+[p.pdf&&'[PDF]('+enc(p.pdf)+')',p.note&&'[Markdown]('+enc(p.note)+')'].filter(Boolean).join(' · '));
 }
 table.push('');
}
table.push(end);
const old=text('README.md');
if(!old.includes(start)||!old.includes(end))throw Error('Missing README reader markers');
const next=old.slice(0,old.indexOf(start))+table.join('\n')+old.slice(old.indexOf(end)+end.length);
if(next!==old)fs.writeFileSync('README.md',next);
console.log(papers.map(p=>[p.id,p.title,p.diagrams]));
