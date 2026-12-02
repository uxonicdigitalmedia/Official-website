import { initLayout, toast } from './admin.js';
import { CMS_FIELDS } from '../assets/js/cms-schema.js';
import { safeUrl } from '../assets/js/cms-model.js';
import { cmsRequest,uploadImage,node,setStatus } from './cms-client.js';
initLayout('content');
const $=id=>document.getElementById(id);
let content=null,version=null,pending={},busy=false,uploads=0;
const pages=[...new Set(CMS_FIELDS.map(f=>f.page))];
for(const page of pages){const o=node('option','',page);o.value=page;$('cmsPage').append(o);}
$('cmsPage').value=pages.includes('Home')?'Home':pages[0];
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
function value(f){return own(pending,f.key)?pending[f.key]??f.default:own(content?.fields||{},f.key)?content.fields[f.key]:f.default;}
function changed(){const count=Object.keys(pending).length;$('cmsChanges').textContent=count?`${count} unpublished change${count===1?'':'s'}`:'All changes published';$('cmsSave').disabled=!content||!count||busy||uploads>0;}
function change(f,v){pending[f.key]=v;changed();}
function fieldEditor(f){
  const wrap=node('div','cms-field');const label=node('label','',f.label);label.htmlFor=f.key;wrap.append(label);
  const val=value(f);let input;
  if(f.type==='boolean'){
    input=node('select','form-select');for(const [v,text]of[['true','Visible'],['false','Hidden']]){const o=node('option','',text);o.value=v;input.append(o);}input.value=String(val);
  }else{input=node(f.type==='text'&&String(val).length>100?'textarea':'input',f.type==='text'&&String(val).length>100?'form-textarea':'form-input');if(input.tagName==='INPUT')input.type=f.type==='number'?'number':'text';input.value=val;input.maxLength=12000;if(f.type==='number'){input.min='0';input.max='1000000000';}}
  input.id=f.key;input.disabled=!content||busy;input.addEventListener('input',()=>change(f,f.type==='boolean'?input.value==='true':f.type==='number'?Number(input.value):input.value));wrap.append(input);
  if(f.type==='image'){
    const img=node('img','cms-image-preview');img.alt='Current image';const preview=()=>{img.hidden=!input.value||!safeUrl(input.value,'image');if(!img.hidden)img.src=input.value;};img.addEventListener('error',()=>img.hidden=true);preview();input.addEventListener('input',preview);wrap.append(img);
    const upload=node('input');upload.type='file';upload.accept='image/jpeg,image/png,image/webp';upload.setAttribute('aria-label',`Upload ${f.label}`);upload.disabled=!content||busy;
    upload.addEventListener('change',async()=>{if(!upload.files[0])return;uploads++;changed();upload.disabled=true;try{const url=await uploadImage(upload.files[0]);input.value=url;change(f,url);preview();toast('Image uploaded. Publish changes to show it.');}catch(e){setStatus(e.message);}finally{uploads--;upload.disabled=false;changed();}});wrap.append(upload);
  }
  const reset=node('button','btn btn-ghost btn-sm','Use original');reset.type='button';reset.disabled=!content||busy;reset.addEventListener('click',()=>{change(f,null);render();});wrap.append(reset);
  return wrap;
}
function render(){
  const query=$('cmsSearch').value.trim().toLowerCase();const selected=$('cmsPage').value;const groups=new Map();
  for(const f of CMS_FIELDS.filter(f=>f.page===selected&&(!query||`${f.label} ${f.group} ${value(f)}`.toLowerCase().includes(query)))){if(!groups.has(f.group))groups.set(f.group,[]);groups.get(f.group).push(f);}
  const root=$('cmsFields');root.replaceChildren();let i=0;
  for(const [name,fields]of groups){const details=node('details','cms-group');details.open=!!query||i++===0;details.append(node('summary','',`${name} · ${fields.length} fields`));const body=node('div','cms-group-body');body.append(...fields.map(fieldEditor));details.append(body);root.append(details);}
  if(!groups.size)root.append(node('p','cms-muted','No matching content. Try another search.'));
  changed();
}
async function load(){
  if(Object.keys(pending).length&&!confirm('Discard unpublished edits and reload?'))return;
  busy=true;changed();setStatus('Loading website content…');
  try{const d=await cmsRequest('admin');content=d.content;version=d.version;pending={};setStatus('');}catch(e){content=null;setStatus(e.message);}finally{busy=false;render();}
}
$('cmsSave').addEventListener('click',async()=>{
  if(!content||busy||uploads)return;busy=true;render();
  try{const d=await cmsRequest('admin','PUT',{version,fields:pending});content=d.content;version=d.version;pending={};setStatus('Published. New visitors see changes immediately; open pages refresh within a minute.');toast('Website updated.');}
  catch(e){setStatus(e.message);}finally{busy=false;render();}
});
$('cmsReload').addEventListener('click',load);$('cmsPage').addEventListener('change',render);$('cmsSearch').addEventListener('input',render);
window.addEventListener('beforeunload',e=>{if(Object.keys(pending).length){e.preventDefault();e.returnValue='';}});
load();
