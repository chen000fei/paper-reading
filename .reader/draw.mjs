import {readFileSync} from 'node:fs';

// Excalidraw's compressed-json block stores dictionary codes, low bit first.
function unpack(s) {
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const values=Array.from(s.replace(/\s/g,''),c=>alphabet.indexOf(c));
  let i=0;
  function read(n) {
    let v=0;
    for(let b=0;b<n;b++,i++){
      const d=values[Math.floor(i/6)];
      if(!(d>=0)) throw Error('Invalid compressed drawing');
      v|=((d>>(5-i%6))&1)<<b;
    }
    return v;
  }
  const dict=[null,null,null];
  let prev='', output='',width=2;
  for(;;){
    let k=read(width);
    if(k===2)return output;
    if(k<2)k=dict.push(String.fromCharCode(read(k?16:8)))-1;
    const token=dict[k]??(k===dict.length?prev+prev[0]:null);
    if(!token||output.length+token.length>32000000)throw Error('Unsupported compressed drawing');
    if(prev)dict.push(prev+token[0]);
    output+=token; prev=token;
    while(dict.length>=2**width)width++;
  }
}
export function elements(source){
  const block=/```(compressed-json|json)\s+([\s\S]*?)```/.exec(source);
  const text=!block?source:block[1]==='json'?block[2]:unpack(block[2]);
  return JSON.parse(text).elements.filter(e=>!e.isDeleted);
}
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const color=c=>/^#[\da-f]{3,8}$/i.test(c)?c:'none';
// An SVG viewed through <img> cannot inherit fonts from the reader page.
// Keep Excalidraw's original Virgil face and its license in the SVG itself.
const virgil=readFileSync(new URL('./fonts/Virgil-Regular.woff2',import.meta.url)).toString('base64');
const license=readFileSync(new URL('./fonts/Virgil-LICENSE.txt',import.meta.url),'utf8');
const virgilDefs='<metadata>'+esc(license)+'</metadata><defs><style>@font-face{font-family:Virgil;src:url(data:font/woff2;base64,'+virgil+') format("woff2");font-style:normal;font-weight:400}</style></defs>';

function renderText(e,W,c){
 const anchor=({center:'middle',right:'end'})[e.textAlign]||'start';
 const x=anchor==='middle'?W/2:anchor==='end'?W:0;
 const size=+e.fontSize, lineHeight=size*(+e.lineHeight||1.25);
 const hand=e.fontFamily===1;
 // Virgil has an ascender of 886 and a descender of -374 per 1000 em.
 // Center its font metrics in the stored line box, as Excalidraw does.
 const baseline=hand?(lineHeight+size*(886-374)/1000)/2:size*.94;
 const family=hand?'Virgil, Arial, sans-serif':e.fontFamily===3?'Cascadia, monospace':'Arial, sans-serif';
 return '<g font-family="'+family+'" font-size="'+size+'" fill="'+c+'" text-anchor="'+anchor+'" xml:space="preserve">'+
   e.text.split('\n').map((line,i)=>'<text x="'+x+'" y="'+(baseline+i*lineHeight)+'">'+esc(line)+'</text>').join('')+'</g>';
}
export function diagram(source){
 const all=elements(source);
 if(!all.length)throw Error('Empty drawing');
 const xy=all.flatMap(e=>e.points?e.points.map(([x,y])=>[x+e.x,y+e.y]):[[e.x,e.y],[e.x+e.width,e.y+e.height]]);
 const [x,y]=[0,1].map(n=>Math.min(...xy.map(p=>p[n]))-12);
 const [w,h]=[0,1].map(n=>Math.max(...xy.map(p=>p[n]))+12-[x,y][n]);
 const body=all.map(e=>{
   const X=+e.x,Y=+e.y,W=+e.width,H=+e.height,c=color(e.strokeColor);
   const attrs='fill="'+color(e.backgroundColor)+'" stroke="'+c+'" stroke-width="'+(+e.strokeWidth||1)+'" stroke-linejoin="round" stroke-linecap="round"'+(e.strokeStyle==='dashed'?' stroke-dasharray="10 7"':e.strokeStyle==='dotted'?' stroke-dasharray="2 5"':'');
   let v='';
   if(e.type==='rectangle')v='<rect width="'+W+'" height="'+H+'" rx="'+(e.roundness?Math.min(18,W/5,H/5):0)+'" '+attrs+'/>';
   else if(e.type==='ellipse')v='<ellipse cx="'+W/2+'" cy="'+H/2+'" rx="'+W/2+'" ry="'+H/2+'" '+attrs+'/>';
   else if(e.type==='diamond')v='<polygon points="'+[W/2,0,W,H/2,W/2,H,0,H/2].join(' ')+'" '+attrs+'/>';
   else if(e.type==='text'){
     v=renderText(e,W,c);
   }else if(['line','arrow','freedraw'].includes(e.type)){
     const ps=e.points.map(p=>p.map(Number));
     v='<polyline points="'+ps.flat().join(' ')+'" '+attrs+'/>';
     function head([a,b],[d,g]){
       const t=Math.atan2(g-b,d-a);
       return '<path d="M-10 -5 L0 0 L-10 5" transform="translate('+d+' '+g+') rotate('+t*180/Math.PI+')" fill="none" stroke="'+c+'" stroke-width="'+(+e.strokeWidth||1)+'"/>';
     }
     if(e.endArrowhead)v+=head(ps.at(-2),ps.at(-1));
     if(e.startArrowhead)v+=head(ps[1],ps[0]);
   }else throw Error('Unsupported shape '+e.type);
   return '<g opacity="'+((e.opacity??100)/100)+'" transform="translate('+X+' '+Y+') rotate('+(+e.angle*180/Math.PI||0)+' '+W/2+' '+H/2+')">'+v+'</g>';
 }).join('');
 if(![x,y,w,h].every(Number.isFinite)||/="[^"]*(?:NaN|Infinity)/.test(body))throw Error('Invalid dimensions');
 const fonts=all.some(e=>e.type==='text'&&e.fontFamily===1)?virgilDefs:'';
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="'+[x,y,w,h].join(' ')+'">'+fonts+body+'</svg>';
 return svg;
}
