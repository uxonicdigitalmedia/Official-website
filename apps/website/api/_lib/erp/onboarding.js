import { bad, must, idOf, methodNotAllowed } from './core.js';

const types=['Website','Web Application','Mobile App','Custom Software / ERP','Other'];
const scopes=['UI/UX Design','Frontend Development','Backend Development','Mobile App Development','API Integration','Third-party Integration','Deployment & Hosting','Maintenance & Support','Other'];
const modes=['Email','WhatsApp','Call'];
const durations=['< 1 Month','1 – 3 Months','3 – 6 Months','> 6 Months'];
const text=(v,n=4000)=>String(v??'').trim().slice(0,n);
const choices=(v,allowed)=>{if(!Array.isArray(v)||v.some(x=>!allowed.includes(x)))throw bad('Invalid selection.');return [...new Set(v)];};
const date=v=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(String(v||''))||Number.isNaN(Date.parse(v+'T00:00:00Z')))throw bad('Enter a valid date.');return v;};
function prepare(body){
  const b=body||{};
  const row={project_ref:text(b.project_ref,80),form_date:date(b.form_date),business_name:text(b.business_name,200),contact_name:text(b.contact_name,160),designation:text(b.designation,120),phone:text(b.phone,60),email:text(b.email,254),website:text(b.website,500),project_title:text(b.project_title,200),project_types:choices(b.project_types,types),project_type_other:text(b.project_type_other,200),requirements:text(b.requirements),scope:choices(b.scope,scopes),scope_other:text(b.scope_other,300),start_date:date(b.start_date),delivery_date:date(b.delivery_date),duration:text(b.duration,30),budget:text(b.budget,100),primary_contact:text(b.primary_contact,160),preferred_modes:choices(b.preferred_modes,modes),additional_info:text(b.additional_info),customer_signatory:text(b.customer_signatory,160),customer_signed_date:b.customer_signed_date?date(b.customer_signed_date):null,uxonic_signatory:text(b.uxonic_signatory,160),uxonic_signed_date:b.uxonic_signed_date?date(b.uxonic_signed_date):null};
  if(!row.project_ref||!row.business_name||!row.contact_name||!row.project_title||!row.phone||!row.email)throw bad('Reference, customer, contact, phone, email and project title are required.');
  if(!/^\S+@\S+\.\S+$/.test(row.email))throw bad('Enter a valid email.');
  if(row.delivery_date<row.start_date)throw bad('Delivery date must be after start date.');
  if(row.duration&&!durations.includes(row.duration))throw bad('Invalid project duration.');
  return row;
}
export async function onboarding({sb,method,q,body}){
  if(method==='GET'){
    if(q.id)return {onboarding:must(await sb.from('erp_onboarding').select('*').eq('id',idOf(q)).single())};
    return {onboardings:must(await sb.from('erp_onboarding').select('*').order('delivery_date',{ascending:true}))};
  }
  if(method==='POST'){const row=prepare(body);return {onboarding:must(await sb.from('erp_onboarding').insert(row).select('*').single()),message:'Client onboarded.'};}
  if(method==='PUT'){const row=prepare(body);return {onboarding:must(await sb.from('erp_onboarding').update({...row,updated_at:new Date().toISOString()}).eq('id',idOf(q)).select('*').single()),message:'Onboarding updated.'};}
  throw methodNotAllowed();
}
