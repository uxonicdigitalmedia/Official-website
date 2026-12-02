import { Auth } from './admin.js';
export const node=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el;};
export async function cmsRequest(mode,method='GET',body){
  const r=await fetch('/api/admin/settings?cms='+mode,{method,cache:'no-store',headers:{'Content-Type':'application/json',Authorization:'Bearer '+Auth.getToken()},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
  const data=await r.json().catch(()=>({}));
  if(r.status===401){Auth.logout();throw new Error('Please sign in again.');}
  if(!r.ok||!data.success)throw new Error(data.message||`Request failed (${r.status}). Please try again.`);
  return data;
}
export async function uploadImage(file){
  if(!file||file.size>2*1024*1024||!['image/jpeg','image/png','image/webp'].includes(file.type))throw new Error('Choose a JPEG, PNG or WebP image up to 2 MB.');
  const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(new Error('Could not read image.'));reader.readAsDataURL(file);});
  return (await cmsRequest('upload','POST',{mime:file.type,data})).url;
}
export function setStatus(message){document.getElementById('cmsStatus').textContent=message;}

const setupButton=document.getElementById('cmsSetup');
setupButton?.addEventListener('click',async()=>{
  setupButton.disabled=true;
  try{
    const data=await cmsRequest('setup');const root=document.getElementById('cmsSetupResult');root.replaceChildren();
    const area=node('textarea','form-textarea');area.readOnly=true;area.rows=10;area.value=data.sql;area.setAttribute('aria-label','Content storage setup SQL');area.style.marginTop='16px';
    const copy=node('button','btn btn-ghost','Copy SQL');copy.type='button';copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(data.sql);copy.textContent='Copied';}catch{area.focus();area.select();}});
    const link=node('a','btn btn-primary','Open Supabase SQL editor');link.href=data.dashboard;link.target='_blank';link.rel='noopener noreferrer';root.append(area,copy,link);
  }catch(e){setStatus(e.message);}finally{setupButton.disabled=false;}
});
