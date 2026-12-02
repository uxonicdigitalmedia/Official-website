import { initLayout,toast } from './admin.js';
import { normalizeWorks,safeUrl } from '../assets/js/cms-model.js';
import { cmsRequest,uploadImage,node,setStatus } from './cms-client.js';
initLayout('work');
const $=id=>document.getElementById(id),form=$('projectForm');
let content=null,version=null,editing=null,busy=false,dirty=false,uploading=false;
function controls(){for(const id of ['addProject','saveCategories','saveProject','reloadWork'])$(id).disabled=!content||busy||uploading;form.querySelectorAll('input,textarea,select,button').forEach(e=>e.disabled=busy||uploading);}
function preview(){for(const [field,id] of [['image','projectPreview'],['logo','projectLogoPreview']]){const url=form.elements[field].value;const img=$(id);img.hidden=!url||!safeUrl(url,'image');if(!img.hidden)img.src=url;}}
for(const id of ['projectPreview','projectLogoPreview'])$(id).addEventListener('error',()=>{$(id).hidden=true;});
function render(){
  const root=$('projectList');root.replaceChildren();if(!content)return;
  const query=$('workSearch').value.toLowerCase();
  const works=[...content.works].sort((a,b)=>a.order-b.order).filter(p=>`${p.title} ${p.industry} ${p.categories.join(' ')}`.toLowerCase().includes(query));
  for(const p of works){
    const c=node('article','cms-project');if(p.image&&safeUrl(p.image,'image')){const img=node('img');img.src=p.image;img.alt=p.imageAlt||p.title;c.append(img);}
    c.append(node('h3','',p.title),node('p','',`${p.status==='published'?'Published':'Draft'} · Order ${p.order}${p.featured?' · Featured':''}`),node('p','',p.categories.join(' · ')));
    const actions=node('div','cms-actions');
    for(const [text,fn]of[['Edit',()=>open(p)], [p.status==='published'?'Unpublish':'Publish',async()=>{if(dirty&&!confirm('Discard project edits?'))return;await save({works:content.works.map(w=>w.id===p.id?{...w,status:p.status==='published'?'draft':'published'}:w)});}],['Delete',async()=>{if(confirm(`Delete “${p.title}” from the website?`))await save({works:content.works.filter(w=>w.id!==p.id)});} ]]){const b=node('button','btn btn-ghost btn-sm',text);b.type='button';b.disabled=busy;b.addEventListener('click',fn);actions.append(b);}
    c.append(actions);root.append(c);
  }
  if(!works.length)root.append(node('p','cms-muted',query?'No projects match your search.':'No projects yet. Add your first project.'));
  controls();
}
function open(project){
  if(dirty&&!confirm('Discard unsaved project edits?'))return;
  editing=project?.id||crypto.randomUUID();form.reset();
  for(const k of ['title','industry','description','image','logo','imageAlt','url','status','order'])form.elements[k].value=project?.[k]??(k==='status'?'draft':k==='order'?content.works.length:'');
  form.elements.featured.checked=project?.featured??false;
  $('projectCategories').replaceChildren();
  for(const category of content.categories){const label=node('label');const input=node('input');input.type='checkbox';input.name='category';input.value=category;input.checked=project?.categories.includes(category)||false;label.append(input,document.createTextNode(category));$('projectCategories').append(label);}
  $('editorTitle').textContent=project?'Edit project':'Add a project';dirty=false;form.hidden=false;preview();controls();form.scrollIntoView({behavior:'smooth',block:'start'});form.elements.title.focus();
}
async function save(patch){
  if(busy||!content)return;busy=true;render();setStatus('Saving…');
  try{if(patch.works)normalizeWorks(patch.works,patch.categories||content.categories);const d=await cmsRequest('admin','PUT',{version,...patch});content=d.content;version=d.version;form.hidden=true;dirty=false;$('categoryNames').value=content.categories.join('\n');setStatus('Saved. Only published projects appear on the website.');toast('Our Work updated.');return true;}
  catch(e){setStatus(e.message);return false;}finally{busy=false;render();}
}
async function load(){
  if(dirty&&!confirm('Discard unsaved project edits?'))return;busy=true;controls();setStatus('Loading projects…');
  try{const d=await cmsRequest('admin');content=d.content;version=d.version;$('categoryNames').value=content.categories.join('\n');form.hidden=true;dirty=false;setStatus('');}
  catch(e){content=null;setStatus(e.message);}finally{busy=false;render();controls();}
}
form.addEventListener('input',()=>{dirty=true;});form.elements.image.addEventListener('input',preview);form.elements.logo.addEventListener('input',preview);
form.addEventListener('submit',async e=>{e.preventDefault();if(uploading||busy)return;const p={id:editing};for(const k of ['title','industry','description','image','logo','imageAlt','url','status'])p[k]=form.elements[k].value.trim();p.order=Number(form.elements.order.value);p.featured=form.elements.featured.checked;p.categories=[...form.querySelectorAll('[name="category"]:checked')].map(x=>x.value);const works=content.works.some(w=>w.id===editing)?content.works.map(w=>w.id===editing?p:w):[...content.works,p];await save({works});});
$('projectUpload').addEventListener('change',async()=>{const file=$('projectUpload').files[0];if(!file)return;uploading=true;controls();try{form.elements.image.value=await uploadImage(file);dirty=true;preview();toast('Image uploaded. Save the project to apply it.');}catch(e){setStatus(e.message);}finally{uploading=false;controls();}});
$('addProject').addEventListener('click',()=>open());$('cancelProject').addEventListener('click',()=>{if(!dirty||confirm('Discard unsaved project edits?')){form.hidden=true;dirty=false;}});
$('saveCategories').addEventListener('click',()=>save({categories:$('categoryNames').value.split('\n').map(x=>x.trim()).filter(Boolean)}));
$('reloadWork').addEventListener('click',load);$('workSearch').addEventListener('input',render);
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
load();

$('projectLogoUpload').addEventListener('change',async()=>{const file=$('projectLogoUpload').files[0];if(!file)return;uploading=true;controls();try{form.elements.logo.value=await uploadImage(file);dirty=true;preview();toast('Logo uploaded. Save the project to apply it.');}catch(e){setStatus(e.message);}finally{uploading=false;controls();}});
