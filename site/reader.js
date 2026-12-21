'use strict';
const $=id=>document.getElementById(id);
const make=(tag,cls,t)=>{const a=document.createElement(tag);if(cls)a.className=cls;if(t!=null)a.textContent=t;return a;};
const theme=matchMedia('(prefers-color-scheme: dark)');
function setTheme(dark){
 document.documentElement.className=dark?'theme-dark':'theme-light';
 $('theme').textContent=dark?'☼':'☾';
 $('theme').title=dark?'切换浅色模式':'切换深色模式';
}
let saved;try{saved=localStorage.getItem('paper-theme')}catch{}
setTheme(saved?saved==='dark':theme.matches);
theme.onchange=()=>{if(!saved)setTheme(theme.matches)};
$('theme').onclick=()=>{saved=document.documentElement.classList.contains('theme-dark')?'light':'dark';setTheme(saved==='dark');try{localStorage.setItem('paper-theme',saved)}catch{}};
$('full').hidden=!document.fullscreenEnabled;
$('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();
async function json(url){const res=await fetch(url);if(!res.ok)throw Error('无法载入 '+url);return res.json();}
function library(all){
 $('library').hidden=false;
 function fill(){
  const q=$('search').value.toLowerCase().trim();
  const papers=all.filter(p=>[p.arxiv,p.title,p.group,p.file].join(' ').toLowerCase().includes(q));
  $('count').textContent=papers.length;
  $('items').replaceChildren();
  if(!papers.length)$('items').textContent='没有匹配的论文，试试其他关键词。';
  for(const name of new Set(papers.map(p=>p.group))){
   $('items').append(make('h3','group',name));
   for(const p of papers.filter(p=>p.group===name)){
    const row=make('a','row'+(p.note&&p.pdf?' both':''));
    row.href='?paper='+p.id;
    row.append(make('span','ident',p.arxiv||'NOTE'),make('span','entry',p.title),make('span','read',p.note?(p.pdf?'双栏阅读  ↗':'阅读笔记  ↗'):'阅读 PDF  ↗'));
    $('items').append(row);
   }
  }
 }
 $('search').oninput=fill;fill();
}
const panels=$('panels'),scrollBox=$('scroll');
let page=1,zoom=1,doc,pdfjs,job,cycle=0,resizeTimer;
function choose(mode){
 panels.dataset.mode=mode;
 $('choosePdf').setAttribute('aria-pressed',mode==='pdf');
 $('chooseNote').setAttribute('aria-pressed',mode==='note');
}
$('choosePdf').onclick=()=>choose('pdf');
$('chooseNote').onclick=()=>choose('note');
function divider(n){
 const value=Math.max(28,Math.min(72,n));
 panels.style.setProperty('--left',value+'%');$('split').setAttribute('aria-valuenow',Math.round(value));
}
$('split').onpointerdown=e=>$('split').setPointerCapture(e.pointerId);
$('split').onpointermove=e=>{if($('split').hasPointerCapture(e.pointerId))divider(e.clientX*100/panels.clientWidth)};
$('split').ondblclick=()=>divider(50);
$('split').onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key))divider(Number($('split').getAttribute('aria-valuenow'))+(e.key==='ArrowLeft'?-3:3))};
function gotoPage(n){
 page=Math.max(1,Math.floor(Number(n)||1));
 if(doc)page=Math.min(doc.numPages,page);
 $('page').value=page;
 scrollBox.scrollTop=0;scrollBox.scrollLeft=0;
 render();
}
$('prev').onclick=()=>gotoPage(page-1);
$('next').onclick=()=>gotoPage(page+1);
$('page').onchange=e=>gotoPage(e.target.value);
$('page').onkeydown=e=>{if(e.key==='Enter')e.target.blur()};
$('minus').onclick=()=>{zoom=Math.max(.6,zoom-.2);render()};
$('plus').onclick=()=>{zoom=Math.min(3,zoom+.2);render()};
$('fit').onclick=()=>{zoom=1;render()};
async function render(){
 if(!doc||!scrollBox.clientWidth)return;
 const seq=++cycle;
 job?.cancel();job=null;
 $('prev').disabled=page===1;$('next').disabled=page===doc.numPages;
 $('fit').textContent=Math.round(zoom*100)===100?'适宽':Math.round(zoom*100)+'%';
 try{
  const sheet=$('sheet'),pdfPage=await doc.getPage(page);
  if(seq!==cycle)return;
  const scale=Math.min(1080,scrollBox.clientWidth-30)*zoom/pdfPage.getViewport({scale:1}).width;
  const vp=pdfPage.getViewport({scale}),density=Math.min(2.5,Math.max(1.7,devicePixelRatio),4500/Math.max(vp.height,vp.width));
  const canvas=make('canvas'),layer=make('div','textLayer');
  sheet.style.width=vp.width+'px';sheet.style.height=vp.height+'px';sheet.style.setProperty('--total-scale-factor',scale);sheet.style.setProperty('--scale-factor',scale);
  canvas.width=Math.floor(vp.width*density);canvas.height=Math.floor(vp.height*density);
  sheet.replaceChildren(canvas,layer);
  job=pdfPage.render({canvasContext:canvas.getContext('2d'),viewport:vp,transform:[density,0,0,density,0,0]});
  await job.promise;if(seq!==cycle)return;
  job=null;
  try{await new pdfjs.TextLayer({textContentSource:pdfPage.streamTextContent(),container:layer,viewport:vp}).render()}catch(e){console.warn(e)}
 }catch(e){if(seq===cycle&&e.name!=='RenderingCancelledException')fallback()}
}
function fallback(){
 const frame=make('iframe');frame.src=$('pdfFile').href+'#page='+page;frame.title='论文原文';
 frame.style.cssText='width:100%;height:100%;border:0';
 scrollBox.replaceChildren(frame);
 $('page').onchange=e=>{frame.src=$('pdfFile').href+'#page='+Math.max(1,Number(e.target.value)||1)};
 $('prev').onclick=()=>{$('page').stepDown();$('page').onchange({target:$('page')})};
 $('next').onclick=()=>{$('page').stepUp();$('page').onchange({target:$('page')})};
 for(const id of ['fit','plus','minus'])$(id).hidden=true;
}
async function pdf(p){
 $('pdfFile').href=p.id+'.pdf';$('sheet').textContent='正在载入 PDF…';
 try{
  pdfjs=await import('./pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc=new URL('pdf.worker.min.mjs',location.href).href;
  doc=await pdfjs.getDocument({url:$('pdfFile').href,cMapUrl:'cmaps/',cMapPacked:true,standardFontDataUrl:'standard_fonts/',wasmUrl:'wasm/',isEvalSupported:false}).promise;
  $('page').max=doc.numPages;$('total').textContent='/ '+doc.numPages;
  new ResizeObserver(()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(render,120)}).observe(scrollBox);
  gotoPage(page);
 }catch(e){console.error(e);fallback()}
}
function jump(n){
 choose('pdf');gotoPage(n);
 const frame=scrollBox.querySelector('iframe');if(frame)frame.src=$('pdfFile').href+'#page='+page;
}
function notes(p,data,all){
 const content=$('content'),math=[];
 const reveal=el=>{if(el)content.scrollTop+=el.getBoundingClientRect().top-content.getBoundingClientRect().top-12};
 const md=window.markdownit({html:false,linkify:true});
 const source=data.raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/,'').replace(/\r/g,'');
 const code=/^ {0,3}(`{3,}|~{3,})/;
 let fence='';
 const prepared=source.split('\n').map(line=>{
  if(fence){if(line.trim().startsWith(fence))fence='';return line;}
  if(code.test(line)){fence=line.match(code)[1];return line;}
  return line.replace(/!\[\[([^|\]]+?\.excalidraw(?:\.md)?)(?:\|[^\]]*)?\]\]/gi,(_,name)=>data.diagrams[name]?'!['+name.replace(/\.excalidraw(\.md)?$/,'')+']('+data.diagrams[name]+')':name)
   .replace(/(?<!\\)\[\[([^|\]]+)(?:\|([^\]]*))?\]\]/g,(_,target,alias)=>{
    const label=(alias||target.split('/').pop()).replace(/[\[\]]/g,'');
    if(target.startsWith('#^'))return '['+label+'](#'+target.slice(2)+')';
    const page=target.match(/\.pdf#page=(\d+)/i);
    if(page&&p.pdf)return '['+label+'](#pdf-'+page[1]+')';
    const dest=all.find(o=>[o.file,o.note,o.pdf].includes(target));
    if(/\.pdf$/i.test(target)&&p.pdf)return '['+label+']('+p.id+'.pdf)';
    if(target.startsWith('#'))return '['+label+'](#'+encodeURIComponent(target.slice(1))+')';
    return dest?'['+label+'](?paper='+dest.id+')':label;
   });
 }).join('\n').replace(/(```[\s\S]*?```|`[^`\n]+`)|\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g,(m,c,display,tex)=>c||('MATHSLOT'+(math.push({value:display||tex,display:!!display})-1)+'END'));
 content.innerHTML=md.render(prepared);
 const walker=document.createTreeWalker(content,NodeFilter.SHOW_TEXT),nodes=[];
 while(walker.nextNode())if(walker.currentNode.data.includes('MATHSLOT'))nodes.push(walker.currentNode);
 for(const node of nodes){
  const frag=document.createDocumentFragment(),s=node.data;let last=0;
  for(const m of s.matchAll(/MATHSLOT(\d+)END/g)){
   const eq=math[Number(m[1])];if(!eq)continue;
   frag.append(s.slice(last,m.index));const span=make('span','math',eq.value);
   if(window.katex)katex.render(eq.value,span,{throwOnError:false,displayMode:eq.display,trust:false});
   frag.append(span);last=m.index+m[0].length;
  }
  frag.append(s.slice(last));node.replaceWith(frag);
 }
 for(const quote of Array.from(content.querySelectorAll('blockquote')).reverse()){
  const line=quote.firstElementChild,txt=line?.firstChild;
  if(!txt||txt.nodeType!==3)continue;
  const m=txt.data.match(/^\[!(gpt|gemini|claude|pdf)(?:\|([^\]]+))?\][+-]?\s*/i);if(!m)continue;
  const kind=m[1].toLowerCase();txt.data=txt.data.slice(m[0].length);
  if(kind==='pdf'){quote.dataset.color=m[2]||'';line.prepend(make('strong','','PDF · '));continue;}
  const card=make('section','callout'),title=make('div','callout-title'),icon=make('div','callout-icon'),body=make('div','callout-content');
  icon.append(document.createElementNS('http://www.w3.org/2000/svg','svg'));
  const [label,...rest]=txt.data.split('\n');title.append(icon,document.createTextNode(label.trim()||'Q&A'));
  txt.data=rest.join('\n');if(!line.textContent.trim())line.remove();
  card.dataset.callout=kind;body.append(...quote.childNodes);card.append(title,body);quote.replaceWith(card);
 }
 for(const el of content.querySelectorAll('li,p')){
  const last=el.lastChild;if(last?.nodeType!==3)continue;
  const ref=last.data.match(/\s+\^([a-z0-9-]+)\s*$/i);if(ref){el.id=ref[1];last.data=last.data.slice(0,ref.index)}
 }
 for(const el of content.querySelectorAll('h1,h2,h3,h4')){
  el.id='section-'+$('toc').length;
  $('toc').add(new Option((el.tagName==='H3'?'　':'')+el.textContent,el.id));
 }
 $('toc').onchange=e=>{if(e.target.value)reveal($(e.target.value));e.target.value=''};
 for(const img of content.querySelectorAll('img')){
  if(!img.getAttribute('src')?.startsWith('figure-'))continue;
  img.className='diagram';img.tabIndex=0;img.title='点击放大';img.setAttribute('role','button');
  img.onclick=()=>{const big=$('figure').querySelector('img');big.className='diagram';big.src=img.src;big.alt=img.alt;big.onclick=()=>big.classList.toggle('large');$('figure').showModal()};
  img.onkeydown=e=>{if(e.key==='Enter')img.click()};
 }
 content.onclick=e=>{
  const a=e.target.closest('a');if(!a)return;
  const href=a.getAttribute('href');
  if(!href||!href.startsWith('#'))return;
  e.preventDefault();
  if(/^#pdf-\d+$/.test(href))return jump(+href.slice(5));
  const key=decodeURIComponent(href.slice(1));
  const el=document.getElementById(key)||Array.from(content.querySelectorAll('h1,h2,h3,h4')).find(h=>h.textContent===key);
  if(el){reveal(el);el.animate([{background:'var(--pale)'},{background:'transparent'}],1400)}
 };
}
async function start(){
 const all=await json('papers.json'),id=new URLSearchParams(location.search).get('paper'),p=all.find(x=>x.id===id);
 $('message').hidden=true;
 if(!p)return library(all);
 document.title=p.title+' · Paper Reading';$('title').textContent=p.title;$('reader').hidden=false;
 $('paper').hidden=$('choosePdf').hidden=!p.pdf;$('notes').hidden=$('chooseNote').hidden=!p.note;
 $('split').hidden=!(p.pdf&&p.note);panels.classList.toggle('dual',!$('split').hidden);
 choose(p.pdf?'pdf':'note');if(p.pdf)pdf(p);
 if(p.note){
  $('mdFile').href=p.source;
  for(const name of ['GPT-callout','Gemini-callout','Claude-callout','QA-logos']){
   const style=make('link');style.rel='stylesheet';style.href=name+'.css';document.head.append(style);
  }
  try{notes(p,await json(p.id+'.json'),all)}catch(e){console.error(e);$('content').textContent='笔记加载失败，请点击右上角的原稿链接。'}
 }
}
start().catch(e=>{$('message').hidden=false;$('message').textContent=e.message;console.error(e)});
