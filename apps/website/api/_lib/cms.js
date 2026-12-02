import { CMS_SETUP_SQL } from './cms-setup.js';
import crypto from 'node:crypto';
import { CMS_FIELDS } from '../../assets/js/cms-schema.js';
import { DEFAULT_CATEGORIES, DEFAULT_WORKS, normalizeWorks, publicDocument, safeUrl } from '../../assets/js/cms-model.js';

export class CmsError extends Error { constructor(status,message){super(message);this.status=status;} }
const schema=new Map(CMS_FIELDS.map(f=>[f.key,f]));
export function validatePatch(body,current={}) {
  if(!body||typeof body!=='object'||Array.isArray(body))throw new CmsError(400,'Invalid content.');
  const fields={...(current.fields||{})};
  if(body.fields!==undefined){
    if(!body.fields||typeof body.fields!=='object'||Array.isArray(body.fields))throw new CmsError(400,'Invalid fields.');
    for(const [key,value]of Object.entries(body.fields)){
      const f=schema.get(key);if(!f)throw new CmsError(400,'Unknown content field. Reload the editor.');
      if(value===null){delete fields[key];continue;}
      if(f.type==='boolean'){if(typeof value!=='boolean')throw new CmsError(400,`${f.label}: choose visible or hidden.`);}
      else if(f.type==='number'){if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>1000000000)throw new CmsError(400,`${f.label}: enter a valid number.`);}
      else if(typeof value!=='string'||value.length>12000)throw new CmsError(400,`${f.label}: text is too long.`);
      if(f.type==='image'&&!safeUrl(value,'image')||f.type==='link'&&!safeUrl(value))throw new CmsError(400,`${f.label}: use an https URL or a site path.`);
      fields[key]=value;
    }
  }
  const categories=body.categories??current.categories??DEFAULT_CATEGORIES;
  if(!Array.isArray(categories)||categories.length>40||categories.some(c=>typeof c!=='string'||!c.trim()||c.length>60||c==='All'))throw new CmsError(400,'Use up to 40 categories, with a name of 1–60 characters.');
  const cleanCategories=categories.map(c=>c.trim());
  if(new Set(cleanCategories).size!==cleanCategories.length)throw new CmsError(400,'Category names must be unique.');
  let works;
  try{works=normalizeWorks(body.works??current.works??DEFAULT_WORKS,cleanCategories);}catch(e){throw new CmsError(400,e.message);}
  return {fields,categories:cleanCategories,works};
}
export function decodeImage(body){
  if(!body||typeof body.data!=='string'||body.data.length>2800000||!/^[A-Za-z0-9+/]+={0,2}$/.test(body.data))throw new CmsError(400,'Choose a JPEG, PNG or WebP image up to 2 MB.');
  const bytes=Buffer.from(body.data,'base64');
  if(!bytes.length||bytes.length>2*1024*1024)throw new CmsError(400,'Image must be smaller than 2 MB.');
  let type;
  if(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))type=['png','image/png'];
  else if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)type=['jpg','image/jpeg'];
  else if(bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP')type=['webp','image/webp'];
  if(!type||body.mime!==type[1])throw new CmsError(400,'Image contents do not match its type. SVG is not accepted.');
  return {bytes,extension:type[0],mime:type[1]};
}
function dbError(error){
  if(['42P01','PGRST205','PGRST204','42703'].includes(error?.code))throw new CmsError(503,'Website content storage needs setup. Run database/website_cms.sql in the website Supabase project.');
  if(error)throw new CmsError(500,'Could not save website content. Please try again.');
}
export async function handleCms({req,res,sb,requireAuth,json}){
  const mode=req.query.cms;
  res.setHeader('Cache-Control','no-store');
  try{
    if(mode==='public'){
      if(req.method!=='GET')throw new CmsError(405,'Method not allowed.');
      const {data,error}=await sb.from('website_cms').select('document,version').eq('id',1).single();dbError(error);
      if(!data)throw new CmsError(503,'Website content storage needs setup.');
      return json(res,200,{success:true,content:publicDocument(data.document),version:data.version},req);
    }
    if(!['admin','upload','setup'].includes(mode))throw new CmsError(400,'Unknown content operation.');
    if(!requireAuth(req,res))return;
    if(mode==='setup'){
      if(req.method!=='GET')throw new CmsError(405,'Method not allowed.');
      const ref=new URL(process.env.SUPABASE_URL).hostname.split('.')[0];
      return json(res,200,{success:true,sql:CMS_SETUP_SQL,dashboard:`https://supabase.com/dashboard/project/${ref}/sql/new`},req);
    }
    if(mode==='upload'){
      if(req.method!=='POST')throw new CmsError(405,'Method not allowed.');
      const image=decodeImage(req.body);
      const key=`${crypto.randomUUID()}.${image.extension}`;
      const {error}=await sb.storage.from('website-media').upload(key,image.bytes,{contentType:image.mime,upsert:false,cacheControl:'31536000'});
      if(error)throw new CmsError(503,'Image upload failed. Check that website_cms.sql created the website-media bucket.');
      const {data}=sb.storage.from('website-media').getPublicUrl(key);
      return json(res,200,{success:true,url:data.publicUrl},req);
    }
    if(!['GET','PUT'].includes(req.method))throw new CmsError(405,'Method not allowed.');
    const {data,error}=await sb.from('website_cms').select('document,version,updated_at').eq('id',1).single();dbError(error);
    if(!data)throw new CmsError(503,'Run database/website_cms.sql to initialize content storage.');
    if(req.method==='GET')return json(res,200,{success:true,content:{fields:{},categories:DEFAULT_CATEGORIES,works:DEFAULT_WORKS,...data.document},version:data.version,updated_at:data.updated_at},req);
    if(!Number.isSafeInteger(req.body?.version)||req.body.version!==data.version)throw new CmsError(409,'Someone updated this content. Reload before saving so their changes are preserved.');
    const document=validatePatch(req.body,data.document);
    const updated=await sb.from('website_cms').update({document,version:data.version+1,updated_at:new Date().toISOString()}).eq('id',1).eq('version',data.version).select('version,updated_at').maybeSingle();dbError(updated.error);
    if(!updated.data)throw new CmsError(409,'Content changed while saving. Reload and try again.');
    return json(res,200,{success:true,content:document,...updated.data},req);
  }catch(e){
    if(!(e instanceof CmsError))console.error('Website CMS operation failed:',e.message);
    return json(res,e.status||500,{success:false,message:e instanceof CmsError?e.message:'Website content is temporarily unavailable.'},req);
  }
}
