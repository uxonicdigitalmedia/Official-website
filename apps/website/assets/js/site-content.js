import { DEFAULT_CATEGORIES, safeUrl } from './cms-model.js';

const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
let projects=[], categories=DEFAULT_CATEGORIES, filter='All', loaded=false;
let portfolioMessage='Loading projects…';
const element=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
function card(p) {
  const article=element('article','work-card');
  const link=element(p.url&&safeUrl(p.url)?'a':'div','work-card-media');
  if(link.tagName==='A'){link.href=p.url;link.target='_blank';link.rel='noopener noreferrer';link.setAttribute('aria-label',`View ${p.title}`);}
  const img=element('img');img.src=p.image;img.alt=p.imageAlt||p.title;img.loading='lazy';img.decoding='async';img.width=600;img.height=450;
  img.addEventListener('error',()=>{img.hidden=true;link.append(element('span','work-image-fallback',p.title));},{once:true});
  link.append(img);article.append(link,element('h3','',p.title),element('p','work-industry',p.industry));
  const tags=element('div','work-tags');for(const c of p.categories)tags.append(element('span','work-tag',c));article.append(tags);
  if(p.description)article.append(element('p','work-description',p.description));
  return article;
}
function renderMarquee(root, list) {
  root.replaceChildren();
  if(!list.length)return;
  const track=element('div','work-logo-track');
  const makeGroup=(duplicate=false)=>{
    const group=element('div','work-logo-group');
    if(duplicate){group.setAttribute('aria-hidden','true');group.inert=true;}
    for(const p of list){
      const tile=element(p.url&&safeUrl(p.url)?'a':'div','work-logo-tile');
      if(tile.tagName==='A'){tile.href=p.url;tile.target='_blank';tile.rel='noopener noreferrer';tile.setAttribute('aria-label',`View ${p.title}`);}
      const img=element('img');img.src=p.logo;img.alt=duplicate?'':p.title;img.loading='lazy';img.decoding='async';
      img.addEventListener('error',()=>{img.hidden=true;tile.append(element('span','work-logo-fallback',p.title));},{once:true});
      tile.append(img);group.append(tile);
    }
    return group;
  };
  // Repeat the complete set so the loop has no visible jump.
  track.append(makeGroup(),makeGroup(true));root.append(track);
}
function renderWork() {
  if(filter!=='All'&&!categories.includes(filter))filter='All';
  document.querySelectorAll('[data-work-filters]').forEach(root=>{
    root.replaceChildren();
    for(const name of ['All',...categories]){
      const count=name==='All'?projects.length:projects.filter(p=>p.categories.includes(name)).length;
      if(name!=='All'&&!count)continue;
      const b=element('button','work-filter',name);b.type='button';b.setAttribute('aria-pressed',String(name===filter));b.append(element('sup','',String(count)));
      b.addEventListener('click',()=>{filter=name;renderWork();document.querySelectorAll('[data-work-filters] button').forEach(x=>{if(x.firstChild?.textContent===name)x.focus();});});root.append(b);
    }
  });
  let visible=0;
  document.querySelectorAll('[data-work-grid]').forEach(root=>{
    const marquee=root.dataset.workGrid==='home-marquee';
    const featured=root.dataset.workGrid==='featured'||marquee;
    const list=featured?projects.filter(p=>p.featured&&(!marquee||p.logo&&safeUrl(p.logo,'image'))).slice(0,marquee?20:4):projects.filter(p=>filter==='All'||p.categories.includes(filter));
    if(marquee)renderMarquee(root,list);else root.replaceChildren(...list.map(card));
    if(!featured)visible=list.length;
  });
  document.querySelectorAll('[data-work-empty]').forEach(e=>{e.hidden=visible>0;e.textContent=loaded?'New work is on the way. Let’s talk about your next project.':portfolioMessage;});
  document.querySelectorAll('[data-work-status]').forEach(e=>e.textContent=`${visible} project${visible===1?'':'s'}${filter==='All'?'':` in ${filter}`}`);
}
const markers={'data-cms-text':null,'data-cms-src':'src','data-cms-alt':'alt','data-cms-href':'href','data-cms-content':'content','data-cms-placeholder':'placeholder','data-cms-target':'data-target','data-cms-visible':'hidden'};
const bindings=[];
for(const [marker,attr]of Object.entries(markers)){
  document.querySelectorAll(`[${marker}]`).forEach(el=>bindings.push({el,marker,attr,key:el.getAttribute(marker),original:marker==='data-cms-visible'?!el.hidden:attr===null?el.textContent:marker==='data-cms-src'?el.src:marker==='data-cms-href'?el.href:el.getAttribute(attr),applied:false}));
}
function applyFields(values) {
  for(const binding of bindings){
    const {el,marker,attr,key}=binding;
    if(!own(values,key)&&!binding.applied)continue;
    const value=own(values,key)?values[key]:binding.original;
    const image=marker==='data-cms-src'||(marker==='data-cms-content'&&el.getAttribute('property')==='og:image');
    if(image&&!safeUrl(value,'image')||marker==='data-cms-href'&&!safeUrl(value))continue;
    if(marker==='data-cms-visible'){el.hidden=value===false;el.dataset.cmsHidden=String(value===false);if(value===false)el.style.setProperty('display','none','important');else el.style.removeProperty('display');}
    else if(attr===null)el.textContent=value;
    else{el.setAttribute(attr,String(value));if(marker==='data-cms-target'){clearInterval(el._countTimer);el.textContent=String(value);}}
    binding.applied=own(values,key);
  }
  window.ScrollTrigger?.refresh();
}
renderWork();
let loading=false;
async function refresh(){
  if(loading||document.hidden)return;loading=true;
  try{
    const r=await fetch('/api/admin/settings?cms=public',{cache:'no-store',signal:AbortSignal.timeout(12000)});const data=await r.json();
    if(!r.ok||!data.success)throw new Error('Content unavailable');
    loaded=true;
    applyFields(data.content.fields||{});
    projects=(data.content.works||[]).filter(p=>p.status==='published'&&safeUrl(p.image,'image')).sort((a,b)=>a.order-b.order);
    categories=data.content.categories||[];renderWork();
  }catch{
    // Keep already-loaded published projects. Never resurrect unpublished defaults on failure.
    if(!loaded){portfolioMessage='Our portfolio is temporarily unavailable. Please check back shortly.';renderWork();}
  }finally{loading=false;}
}
refresh();
window.addEventListener('focus',refresh);
document.addEventListener('ux:page',refresh);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
setInterval(refresh,60000);
