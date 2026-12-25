'use strict';
const $=id=>document.getElementById(id);
const make=(tag,cls,t)=>{const a=document.createElement(tag);if(cls)a.className=cls;if(t!=null)a.textContent=t;return a;};
const theme=matchMedia('(prefers-color-scheme: dark)');
function setTheme(dark){
 document.documentElement.className=dark?'theme-dark':'theme-light';
 $('theme').textContent=dark?'☼':'☾';
 $('theme').title=dark?'Switch to light mode':'Switch to dark mode';
}
let saved;try{saved=localStorage.getItem('paper-theme')}catch{}
setTheme(saved?saved==='dark':theme.matches);
theme.onchange=()=>{if(!saved)setTheme(theme.matches)};
$('theme').onclick=()=>{saved=document.documentElement.classList.contains('theme-dark')?'light':'dark';setTheme(saved==='dark');try{localStorage.setItem('paper-theme',saved)}catch{}};
$('full').hidden=!document.fullscreenEnabled;
$('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();
async function json(url){const res=await fetch(url,{cache:'no-cache'});if(!res.ok)throw Error('Could not load '+url);return res.json();}
function library(all){
 $('library').hidden=false;
 function fill(){
  const q=$('search').value.toLowerCase().trim();
  const papers=all.filter(p=>[p.arxiv,p.title,p.group,p.file].join(' ').toLowerCase().includes(q));
  $('count').textContent=papers.length;
  $('items').replaceChildren();
  if(!papers.length)$('items').textContent='No matching papers. Try other words.';
  for(const name of new Set(papers.map(p=>p.group))){
   $('items').append(make('h3','group',name));
   for(const p of papers.filter(p=>p.group===name)){
    const row=make('a','row'+(p.note&&p.pdf?' both':''));
    row.href='?paper='+p.id;
    row.append(make('span','ident',p.arxiv||'NOTE'),make('span','entry',p.title),make('span','read',p.note?(p.pdf?'Side by side  ↗':'Read notes  ↗'):'Read PDF  ↗'));
    $('items').append(row);
   }
  }
 }
 $('search').oninput=fill;fill();
}
const panels=$('panels'),scrollBox=$('scroll');
let page=1,zoom=1,doc,pdfjs,resizeTimer;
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
// The PDF++ selection is a pair of (text item, character offset) positions.
const marks=new Map(), slots=[];
let palette={}, pending=null, frame, lastWidth=0, viewTick=0;
function reference(target,p){
 const i=target.search(/\.pdf#/i);
 if(i<0||!p.pdf)return;
 const path=target.slice(0,i+4);
 if(![p.pdf,p.pdf.split('/').pop()].includes(path)&&!p.pdf.endsWith('/'+path))return;
 const query=new URLSearchParams(target.slice(i+5)),n=Number(query.get('page'));
 if(!Number.isSafeInteger(n)||n<1)return;
 const coords=query.get('selection')||'';
 if(!/^\d+,\d+,\d+,\d+$/.test(coords))return '#pdf-'+n;
 const key=n+'-'+coords.replaceAll(',','-');
 const color=(query.get('color')||'').toLowerCase();
 if(!marks.has(key)||color)marks.set(key,{n,key,color,points:coords.split(',').map(Number)});
 return '#pdf-'+key;
}
function rangesFor(slot){
 const selected=[...marks.values()].filter(m=>m.n===slot.n);
 if(!selected.length)return [];
 const all=slot.divs, visible=all.filter(el=>el.firstChild);
 // Some PDF.js versions include empty layout items in their indices.
 const clean=s=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
 function score(divs){
  let count=0;
  for(const m of selected){
   const [a,b,c,d]=m.points;
   if(!divs[a]?.firstChild||!divs[c]?.firstChild||b>divs[a].textContent.length||d>divs[c].textContent.length)continue;
   count++;
   if(divs[c].textContent.length===d)count++;
   if(m.quote){
    const text=divs.slice(a,c+1).map(e=>e.textContent).join('').slice(b);
    if(clean(text).startsWith(m.quote))count+=20;
   }
  }
  return count;
 }
 const divs=score(visible)>score(all)?visible:all;
 const indices=new Map(all.map((el,i)=>[el,i]));
 const result=[];
 for(const mark of selected){
  const [a,b,c,d]=mark.points;
  if(!divs[a]?.firstChild||!divs[c]?.firstChild||a>c||b>divs[a].textContent.length||d>divs[c].textContent.length)continue;

  const lines=[];
  for(let i=a;i<=c;i++){
   const el=divs[i],item=slot.items[indices.get(el)];
   if(!el.firstChild||!item)continue;
   let from=i===a?b:0,to=i===c?d:item.str.length;
   while(from<to&&/\s/.test(item.str[from]))from++;
   while(to>from&&/\s/.test(item.str[to-1]))to--;
   if(from>=to)continue;
   const box=selectionBox(slot,item,el,from,to);
   if(!box)continue;
   // Join adjacent fragments on a single baseline, never across columns.
   const last=lines.at(-1);
   if(last&&Math.abs(last.y-box.y)<.22*box.h&&box.x>=last.x&&box.x-last.right<.8*box.h)
    last.right=Math.max(last.right,box.right);
   else lines.push(box);
  }
  if(lines.length)result.push({lines,mark});
 }
 return result;
}
// The browser's transparent text layer can use a substitute font. Measure only
// character fractions there. A complete line always uses the PDF's own geometry.
function selectionBox(slot,item,el,from,to){
 const vp=slot.viewport,tx=pdfjs.Util.transform(vp.transform,item.transform);
 const w=item.width*vp.scale,h=Math.hypot(tx[2],tx[3]);
 const range=document.createRange();
 range.setStart(el.firstChild,from);range.setEnd(el.firstChild,to);
 if(tx[0]<=0||Math.abs(tx[1])>.01||!w||!h||item.dir==='ttb'){
  const base=slot.el.getBoundingClientRect(),r=range.getBoundingClientRect();
  return {x:r.left-base.left,right:r.right-base.left,y:r.top-base.top,h:r.height};
 }
 let x=tx[4],right=x+w;
 if(from||to<item.str.length){
  const part=range.getBoundingClientRect();
  range.selectNodeContents(el);
  const full=range.getBoundingClientRect();
  if(!full.width)return;
  right=x+w*Math.min(1,(part.right-full.left)/full.width);
  x+=w*Math.max(0,(part.left-full.left)/full.width);
 }
 return {x,right,y:tx[5]-.735*h,h:.97*h};
}
function paintMarks(slot){
 if(!slot.divs||!scrollBox.clientWidth)return;
 const overlay=make('div','pdf-marks');
 overlay.setAttribute('aria-hidden','true');
 for(const {lines,mark} of rangesFor(slot)){
  // Links without a color (e.g. reference numbers) only flash when clicked, as in Obsidian.
  const group=make('div',mark.color?'pdf-mark':'pdf-mark jump');
  group.dataset.key=mark.key;
  group.style.setProperty('--ink',palette[mark.color]||'#ffd000');
  for(const {x,y,right,h} of lines){
   if(right-x<.2||h<1)continue;
   const band=make('i');
   Object.assign(band.style,{left:x+'px',top:y+'px',width:(right-x)+'px',height:h+'px',fontSize:h+'px'});
   group.append(band);
  }
  if(group.childElementCount)overlay.append(group);
 }
 slot.el.querySelector('.pdf-marks')?.remove();
 slot.el.append(overlay);
 if(pending?.n===slot.n)focusMark(slot);
}
function focusMark(slot){
 const group=slot.el.querySelector('[data-key="'+pending.key+'"]');
 pending=null;
 if(!group)return;
 const band=group.firstElementChild,box=scrollBox.getBoundingClientRect(),r=band.getBoundingClientRect();
 scrollBox.scrollTop+=r.top-box.top-scrollBox.clientHeight*.28;
 if(r.left<box.left||r.right>box.right)scrollBox.scrollLeft+=r.left-box.left-24;
 if(group.classList.contains('jump'))
  group.animate([{opacity:.45},{opacity:.45,offset:.8},{opacity:0}],{duration:750});
 else if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
  group.animate([{opacity:.55},{opacity:getComputedStyle(group).opacity}],{duration:750});
}
function setPage(n){
 page=n;
 if(document.activeElement!==$('page'))$('page').value=n;
 $('prev').disabled=n===1;$('next').disabled=n===doc?.numPages;
}
function gotoPage(n,mark=null){
 n=Math.min(doc?.numPages||Infinity,Math.max(1,Math.floor(Number(n)||1)));
 pending=mark;setPage(n);
 if(frame){frame.src=$('pdfFile').href+'#page='+n;return}
 const slot=slots[n-1];if(!slot)return;
 if(scrollBox.clientWidth!==lastWidth)layout();
 scrollBox.scrollTop=slot.el.offsetTop-14;scrollBox.scrollLeft=0;
 if(pending&&slot.divs)focusMark(slot);
 refresh();
}
$('prev').onclick=()=>gotoPage(page-1);
$('next').onclick=()=>gotoPage(page+1);
$('page').onchange=e=>{gotoPage(e.target.value);e.target.value=page};
$('page').onkeydown=e=>{if(e.key==='Enter')e.target.blur()};
$('minus').onclick=()=>layout(Math.max(.6,zoom-.2));
$('plus').onclick=()=>layout(Math.min(3,zoom+.2));
$('fit').onclick=()=>layout(1);
function clearSlot(s){
 s.token++;s.task?.cancel();s.text?.cancel();
 s.task=s.text=s.divs=s.items=s.viewport=null;s.loaded=false;
 s.el.replaceChildren();
}
function resizeSlot(s){
 const width=Math.min(1080,lastWidth-30)*zoom;
 s.el.style.width=width+'px';s.el.style.height=width*s.ratio+'px';
}
function layout(value=zoom){
 if(!slots.length||!scrollBox.clientWidth||frame)return;
 const current=slots[page-1]?.el||slots[0].el;
 const mid=scrollBox.clientHeight/2;
 const anchor=(scrollBox.scrollTop+mid-current.offsetTop)/Math.max(1,current.offsetHeight);
 const horizontal=(scrollBox.scrollLeft+lastWidth/2)/Math.max(1,scrollBox.scrollWidth);
 const init=!lastWidth;
 lastWidth=scrollBox.clientWidth;zoom=value;
 $('fit').textContent=Math.round(zoom*100)===100?'Fit width':Math.round(zoom*100)+'%';
 for(const s of slots){if(s.loaded)clearSlot(s);resizeSlot(s)}
 if(!init){
  scrollBox.scrollTop=current.offsetTop+current.offsetHeight*anchor-mid;
  scrollBox.scrollLeft=horizontal*scrollBox.scrollWidth-lastWidth/2;
 }
 refresh();
}
function refresh(){
 if(frame||!slots.length||!scrollBox.clientWidth)return;
 const h=scrollBox.clientHeight,y=scrollBox.scrollTop,mid=y+h*.28;
 let nearest=Infinity,n=page;
 const near=[];
 for(const s of slots){
  const top=s.el.offsetTop,bottom=top+s.el.offsetHeight;
  const distance=Math.max(top-mid,mid-bottom,0);
  if(distance<nearest){nearest=distance;n=s.n}
  if(bottom>y-h&&top<y+2*h)near.push(s);
  else if(s.loaded&&(bottom<y-1.6*h||top>y+2.6*h))clearSlot(s);
 }
 if(y<=1)n=1;
 else if(y+h>=scrollBox.scrollHeight-1)n=slots.length;
 if(n!==page)setPage(n);
 for(const s of near.sort((a,b)=>Math.abs(a.n-n)-Math.abs(b.n-n)))if(!s.loaded)renderSlot(s);
}
function queueRefresh(){
 if(!viewTick)viewTick=requestAnimationFrame(()=>{viewTick=0;refresh()});
}
scrollBox.addEventListener('scroll',queueRefresh,{passive:true});
for(const event of ['wheel','touchstart','pointerdown','keydown'])scrollBox.addEventListener(event,()=>{pending=null},{passive:true});
async function renderSlot(s){
 s.loaded=true;
 const token=++s.token;
 try{
  const sheet=s.el,pdfPage=await doc.getPage(s.n);
  if(token!==s.token)return;
  const natural=pdfPage.getViewport({scale:1}),ratio=natural.height/natural.width;
  if(Math.abs(s.ratio-ratio)>.0001){
   const old=sheet.offsetHeight;
   s.ratio=ratio;resizeSlot(s);
   if(s.n<page)scrollBox.scrollTop+=sheet.offsetHeight-old;
   queueRefresh();
  }
  const scale=parseFloat(sheet.style.width)/natural.width;
  const vp=pdfPage.getViewport({scale}),density=Math.min(2.5,Math.max(1.7,devicePixelRatio),3900/Math.max(vp.height,vp.width));
  const canvas=make('canvas'),layer=make('div','textLayer');
  sheet.style.setProperty('--total-scale-factor',scale);sheet.style.setProperty('--scale-factor',scale);
  canvas.width=Math.ceil(vp.width*density);canvas.height=Math.ceil(vp.height*density);
  sheet.replaceChildren(canvas,layer);
  s.task=pdfPage.render({canvasContext:canvas.getContext('2d'),viewport:vp,transform:[density,0,0,density,0,0]});
  await s.task.promise;if(token!==s.token)return;
  s.task=null;
  const source=await pdfPage.getTextContent({disableNormalization:true});
  if(token!==s.token)return;
  s.items=source.items.filter(item=>typeof item.str==='string');s.viewport=vp;
  s.text=new pdfjs.TextLayer({textContentSource:source,container:layer,viewport:vp});
  await s.text.render();if(token!==s.token)return;
  s.divs=s.text.textDivs;s.text=null;paintMarks(s);
 }catch(e){
  if(token!==s.token)return;
  console.error(e);
  if(s.task||!s.el.querySelector('canvas'))fallback();
 }
}
function fallback(){
 if(frame)return;
 frame=make('iframe');frame.src=$('pdfFile').href+'#page='+page;frame.title='Original paper';
 frame.style.cssText='width:100%;height:100%;border:0';
 for(const s of slots)if(s.loaded)clearSlot(s);
 scrollBox.replaceChildren(frame);
 for(const id of ['fit','plus','minus'])$(id).hidden=true;
}
async function pdf(p){
 $('pdfFile').href=p.id+'.pdf';scrollBox.textContent='Loading PDF…';
 try{
  pdfjs=await import('./pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc=new URL('pdf.worker.min.mjs',location.href).href;
  doc=await pdfjs.getDocument({url:$('pdfFile').href,cMapUrl:'cmaps/',cMapPacked:true,standardFontDataUrl:'standard_fonts/',wasmUrl:'wasm/',isEvalSupported:false}).promise;
  $('page').max=doc.numPages;$('total').textContent='/ '+doc.numPages;
  const vp=(await doc.getPage(1)).getViewport({scale:1});
  for(let n=1;n<=doc.numPages;n++){
   const el=make('div','pdf-page');
   el.setAttribute('role','group');el.setAttribute('aria-label','Page '+n);
   slots.push({el,n,ratio:vp.height/vp.width,token:0});
  }
  scrollBox.replaceChildren(...slots.map(s=>s.el));
  new ResizeObserver(()=>{
   clearTimeout(resizeTimer);
   if(!scrollBox.clientWidth)return;
   if(lastWidth!==scrollBox.clientWidth)resizeTimer=setTimeout(()=>layout(),90);
   else {queueRefresh();for(const s of slots)if(s.divs)paintMarks(s)}
  }).observe(scrollBox);
  const target=page;layout();gotoPage(target,pending);
 }catch(e){console.error(e);fallback()}
}
function jump(key){
 choose('pdf');gotoPage(+key.split('-')[0],marks.get(key));
}

function notes(p,data,all){
 palette=data.colors||{};
 for(const selection of data.selections||[])reference(p.pdf+'#'+selection,p);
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
    const pdfLink=reference(target,p);
    if(pdfLink)return '['+label+']('+pdfLink+')';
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
  const m=txt.data.match(/^\[!(gpt|gemini|claude|pdf)(?:\|([^\]]+))?\]([+-]?)[ \t]*/i);if(!m)continue;
  const kind=m[1].toLowerCase();txt.data=txt.data.slice(m[0].length);
  if(kind==='pdf'){quote.dataset.color=m[2]||'';line.prepend(make('strong','','PDF · '));continue;}
  const fold=m[3],card=make(fold?'details':'section','callout'),title=make(fold?'summary':'div','callout-title'),icon=make('div','callout-icon'),body=make('div','callout-content');
  if(fold)card.open=fold==='+';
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
  img.className='diagram';img.tabIndex=0;img.title='Click to enlarge';img.setAttribute('role','button');
  img.onclick=()=>{const big=$('figure').querySelector('img');big.className='diagram';big.src=img.src;big.alt=img.alt;big.onclick=()=>big.classList.toggle('large');$('figure').showModal()};
  img.onkeydown=e=>{if(e.key==='Enter')img.click()};
 }
 for(const a of content.querySelectorAll('a[href^="#pdf-"]')){
  const mark=marks.get(a.getAttribute('href').slice(5));if(!mark)continue;
  const block=a.closest('blockquote[data-color]');
  if(block&&block.querySelector('a')===a){
   const quote=block.querySelector('blockquote')?.textContent||'';
   mark.quote=quote.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'').slice(0,22);
  }
  a.title='Go to the highlighted text on page '+mark.n;
 }
 for(const s of slots)if(s.divs)paintMarks(s);
 content.onclick=e=>{
  const a=e.target.closest('a');if(!a)return;
  const href=a.getAttribute('href');
  if(!href||!href.startsWith('#'))return;
  e.preventDefault();
  if(/^#pdf-\d+(?:-\d+-\d+-\d+-\d+)?$/.test(href))return jump(href.slice(5));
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
  try{notes(p,await json(p.data),all)}catch(e){console.error(e);$('content').textContent='The notes could not be loaded. Please use the Source link at the top right.'}
 }
}
start().catch(e=>{$('message').hidden=false;$('message').textContent=e.message;console.error(e)});
