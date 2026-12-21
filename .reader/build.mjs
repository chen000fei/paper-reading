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
   if(f.name.startsWith('.')||['.reader','node_modules','_site','dist','vendor','build','README.md','LICENSE.md','AGENTS.md'].includes(f.name))return [];
   const p=path.join(folder,f.name);
   if(f.isDirectory())return files(p);
   return f.isFile()&&/\.(pdf|md|excalidraw)$/i.test(f.name)?[p]:[];
 }).sort();
}
const list=files(), drawings=list.filter(p=>/\.excalidraw(\.md)?$/i.test(p)), notes=list.filter(p=>/\.md$/i.test(p)&&!drawings.includes(p));
const papers=[], ids=new Set(),used=new Set();
// Export only the named swatches used by PDF++ text links.
const colors={};
// Share the vault's four reader styles without publishing other vault files.
const styles=[];
fs.mkdirSync(root,{recursive:true});
for(const name of ['GPT-callout','Gemini-callout','Claude-callout','QA-logos']){
 const source='.obsidian/snippets/'+name+'.css';
 // Load the small rules with the page. Download artwork only for visible callouts.
 styles.push(text(source).replace(/data:image\/(png|webp|svg\+xml);base64,([A-Za-z0-9+/=]{8192,})/g,(_,type,b64)=>{
  const bytes=Buffer.from(b64,'base64');
  const file=name+'-'+hash(bytes)+'.'+(type==='svg+xml'?'svg':type);
  write(file,bytes);
  return file;
 }));
}
const config='.obsidian/plugins/pdf-plus/data.json';
// Additional PDF++ selections shared without the associated draft notes.
const extraSelections=JSON.parse(text('.reader/selections.json'));
if(fs.existsSync(config)){
 try{
  const swatches=JSON.parse(text(config)).colors||{};
  for(const [key,value] of Object.entries(swatches)){
   if(typeof value==='string'&&/^#[a-f0-9]{6}$/i.test(value))colors[key.toLowerCase()]=value;
  }
 }catch{console.warn('Could not read the PDF++ palette, using yellow.')}
}
for(const pdf of list.filter(p=>/\.pdf$/i.test(p))){
 const stem=pdf.slice(0,-4),file=path.basename(stem),arxiv=file.match(/^(\d{4}\.\d{4,5})(?:v\d+)?\s+/)?.[1];
 const same=notes.filter(n=>path.dirname(n)===path.dirname(pdf));
 const note=same.find(n=>n.slice(0,-3)===stem)||same.find(n=>text(n).includes('[['+path.basename(pdf)+']]'))||(same.length===1&&list.filter(p=>p.endsWith('.pdf')&&path.dirname(p)===path.dirname(pdf)).length===1?same[0]:null);
 if(note)used.add(note);
 papers.push({pdf,note,arxiv,file});
}
for(const note of notes.filter(n=>!used.has(n)))papers.push({note,file:path.basename(note,'.md')});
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
   try{
    const svg=diagram(text(file));
    const filename='figure-'+hash(svg)+'.svg';
    write(filename,svg);
    diagrams[name]=filename;
   }
   catch(e){console.warn(file,e.message);}
 }
 p.diagrams=Object.keys(diagrams).length;
 const extra=extraSelections[p.id];
 const selections=extra&&p.pdf&&extra.pdf===createHash('sha256').update(fs.readFileSync(p.pdf)).digest('hex')?extra.selections:[];
 const data=JSON.stringify({raw,diagrams,colors,selections});
 p.data=p.id+'-'+hash(data)+'.json';
 write(p.data,data);
}
for(const file of ['index.html','reader.js','reader.css','reading-room.svg','research-library-bg.webp','reading-group.webp'])fs.copyFileSync('.reader/'+file,root+'/'+file);
// Keep the overlay's measurements and CSS in sync even with cached assets.
let html=text('.reader/index.html');
for(const ext of ['css','js']){
 const name='reader.'+ext;
 const content=text('.reader/'+name)+(ext==='css'?'\n'+styles.join('\n'):'');
 const asset='reader-'+hash(content)+'.'+ext;
 write(asset,content);
 // Cached readers still discover the callout stylesheet via the catalog.
 if(ext==='css')for(const p of papers)if(p.note)p.styles=[asset];
 html=html.replace(name+'?v=4',asset);
}
write('papers.json',JSON.stringify(papers));
write('index.html',html);
const npm=process.env.READER_MODULES;
if(npm){
 const copy=(a,b)=>fs.cpSync(path.join(npm,a),path.join(root,b),{recursive:true});
 copy('markdown-it/dist/markdown-it.min.js','markdown.js');
 for(const file of ['katex.min.js','katex.min.css','fonts'])copy('katex/dist/'+file,file);
 for(const file of ['build/pdf.min.mjs','build/pdf.worker.min.mjs','cmaps','standard_fonts','wasm'])copy('pdfjs-dist/'+file,path.basename(file));
 for(const name of ['pdfjs-dist','markdown-it','katex'])for(const f of fs.readdirSync(path.join(npm,name)).filter(f=>/^licen[cs]e/i.test(f)))copy(name+'/'+f,'licenses/'+name+'-'+f+'.txt');
}
const start='<!-- reader:start -->',end='<!-- reader:end -->';
const table=[start,''];
const groupNames=new Map([['Quantum machine learning','Quantum Machine Learning · 量子机器学习'],['Papers','Papers · 论文']]);
for(const group of new Set(papers.map(p=>p.group))){
 table.push('## '+md(groupNames.get(group)??group),'','Paper · 论文 | Read online · 在线阅读 | Source files · 源文件','--- | --- | ---');
 for(const p of papers.filter(p=>p.group===group)){
  const paper=(p.arxiv?'['+p.arxiv+'](https://arxiv.org/abs/'+p.arxiv+') · ':'')+md(p.title);
  const label=p.note&&p.pdf?'Side by side':p.note?'Read notes':'Read PDF';
  table.push(paper+' | ['+label+' ↗]('+base+'?paper='+p.id+') | '+[p.pdf&&'[PDF]('+enc(p.pdf)+')',p.note&&'[Markdown]('+enc(p.note)+')'].filter(Boolean).join(' · '));
 }
 table.push('');
}
table.push(end);
const old=text('README.md');
if(!old.includes(start)||!old.includes(end))throw Error('Missing README reader markers');
const next=old.slice(0,old.indexOf(start))+table.join('\n')+old.slice(old.indexOf(end)+end.length);
if(next!==old)fs.writeFileSync('README.md',next);
console.log(papers.map(p=>[p.id,p.title,p.diagrams]));
