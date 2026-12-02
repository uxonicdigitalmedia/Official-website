// Shared public defaults and validation; never include private credentials here.
export const DEFAULT_CATEGORIES = ['Website', 'E-commerce', 'Digital Marketing', 'Meta Ads', 'Branding & Events'];
export const DEFAULT_WORKS = [
  {id:'midnight-moon',title:'Midnight Moon Tattoo Studio',industry:'Tattoo & piercing',description:'An artist portfolio and booking website.',image:'/images/work-tattoo.jpg',imageAlt:'Midnight Moon Tattoo Studio website',url:'https://tattosite.netlify.app/',categories:['Website'],status:'published',featured:true,order:0},
  {id:'luxe-commerce',title:'Luxe Commerce',industry:'E-commerce',description:'An online storefront with product browsing and checkout.',image:'/images/work-luxe.jpg',imageAlt:'Luxe Commerce website',url:'https://ecommerce2908.netlify.app/',categories:['Website','E-commerce'],status:'published',featured:true,order:1},
  {id:'myhelpbro',title:'MyHelpBro',industry:'Community services',description:'A platform connecting people who need assistance with people who can help.',image:'/images/work-myhelpbro.jpg',imageAlt:'MyHelpBro website',url:'https://www.myhelpbro.com',categories:['Website'],status:'published',featured:true,order:2},
];
export function safeUrl(value, kind='link') {
  if (typeof value !== 'string' || /[\u0000-\u0020\u007f\\]/.test(value)) return false;
  if (!value) return true;
  if (/^\/(?!\/)/.test(value) || (kind==='link' && /^#[a-zA-Z0-9_-]+$/.test(value))) return true;
  if (kind==='link' && /^(mailto:[^\s<>]+@[^\s<>]+|tel:\+?[0-9().-]+)$/.test(value)) return true;
  try { const u=new URL(value); return ['https:','http:'].includes(u.protocol) && !u.username && !u.password; } catch { return false; }
}
export function normalizeWorks(works,categories) {
  if (!Array.isArray(works) || works.length>300) throw new Error('Maximum 300 projects.');
  const ids=new Set();
  return works.map((p,index)=>{
    if (!p || typeof p!=='object') throw new Error('Invalid project.');
    const text=(k,max,required=false)=>{const v=String(p[k]??'').trim();if(v.length>max || (required&&!v))throw new Error(`Project ${index+1}: check ${k}.`);return v;};
    const id=text('id',80,true);
    if (!/^[a-zA-Z0-9_-]+$/.test(id)||ids.has(id)) throw new Error('Project IDs must be unique.'); ids.add(id);
    const title=text('title',160,true), image=text('image',2000), logo=text('logo',2000), url=text('url',2000);
    if(!safeUrl(image,'image')||!safeUrl(logo,'image')||!safeUrl(url))throw new Error(`${title}: use a valid image or project URL.`);
    if(!['draft','published'].includes(p.status))throw new Error(`${title}: choose draft or published.`);
    if(p.status==='published'&&!image)throw new Error(`${title}: add an image before publishing.`);
    if(!Array.isArray(p.categories)||p.categories.some(c=>!categories.includes(c)))throw new Error(`${title}: select existing categories.`);
    const order=Number(p.order??index);
    if(!Number.isSafeInteger(order)||order<0||order>10000)throw new Error(`${title}: order must be between 0 and 10000.`);
    return {id,title,industry:text('industry',100),description:text('description',1500),image,logo,imageAlt:text('imageAlt',250),url,categories:[...new Set(p.categories)],status:p.status,featured:p.featured===true,order};
  });
}
export function publicDocument(document={}) {
  return {fields:document.fields||{},categories:document.categories??DEFAULT_CATEGORIES,works:(document.works??DEFAULT_WORKS).filter(p=>p.status==='published').sort((a,b)=>a.order-b.order)};
}
