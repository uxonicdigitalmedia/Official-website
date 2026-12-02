"""Register editable public copy without changing layout or allowing arbitrary HTML.
Run after adding public content; existing field IDs stay stable. Review schema changes.
"""
from html.parser import HTMLParser
from html import unescape, escape
from pathlib import Path
import re,json
ROOT=Path(__file__).resolve().parent.parent
WEB=ROOT/'apps/website'
SCHEMA=WEB/'assets/js/cms-schema.js'
fields=json.loads(SCHEMA.read_text().removeprefix('export const CMS_FIELDS = ').strip().removesuffix(';')) if SCHEMA.exists() else []
used={f['key'] for f in fields}
VOID={'area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr'}
SKIP={'script','style','svg','noscript','textarea','template','code','pre'}
class Node:
 def __init__(self,tag,attrs,start,raw,parent=None):self.tag=tag;self.attrs=dict(attrs);self.start=start;self.raw=raw;self.parent=parent;self.children=[];self.text=[];self.end=start+len(raw)
class Parse(HTMLParser):
 def __init__(self,s):
  super().__init__(convert_charrefs=True);self.s=s;self.lines=[0]+[m.end() for m in re.finditer('\n',s)];self.nodes=[];self.stack=[]
 def pos(self):l,c=self.getpos();return self.lines[l-1]+c
 def handle_starttag(self,t,a):
  n=Node(t,a,self.pos(),self.get_starttag_text(),self.stack[-1] if self.stack else None);self.nodes.append(n)
  if n.parent:n.parent.children.append(n)
  if t not in VOID:self.stack.append(n)
 def handle_startendtag(self,t,a):self.handle_starttag(t,a)
 def handle_endtag(self,t):
  for i in range(len(self.stack)-1,-1,-1):
   if self.stack[i].tag==t:
    self.stack[i].end=self.pos();self.stack=self.stack[:i];break
 def handle_data(self,d):
  if self.stack:self.stack[-1].text.append((self.pos(),d))
def ancestors(n):
 while n:yield n;n=n.parent
def plain(s):return ' '.join(unescape(re.sub('<[^>]+>',' ',s)).split())
files=[(WEB/'index.html','main','Website'), *[(WEB/p/'index.html',p,p.replace('-',' ').title()) for p in ['careers','internship','contact','privacy','terms','refund-policy','shipping-policy']]]
for file,page,title in files:
 s=file.read_text();parser=Parse(s);parser.feed(s);edits=[];attrs={};count=0
 def register(n,kind,default,label,attr=None):
  global count
  count+=1;key=f'{page}.{count:04d}'
  while key in used:count+=1;key=f'{page}.{count:04d}'
  used.add(key)
  chain=list(ancestors(n));route=next((x.attrs['data-page'] for x in chain if x.tag=='div' and 'page' in x.attrs.get('class','').split() and 'data-page'in x.attrs),None)
  group=next((x for x in chain if x.tag=='section'),None)
  group_label='Header & navigation' if any(x.tag=='header'for x in chain)else 'Footer' if any(x.tag=='footer'for x in chain)else 'Page details'
  if group:
   h=re.search(r'<h[1-6]\b[^>]*>(.*?)</h[1-6]>',s[group.start:group.end],re.S);group_label=plain(h.group(1))[:75]if h else group.attrs.get('id','Section')
  fields.append({'key':key,'page':route.title()if route else title,'group':group_label,'label':label[:100],'type':kind,'default':default,'source':str(file.relative_to(WEB))})
  if attr:attrs.setdefault(n.start,[]).append((attr,key))
  return key
 for n in parser.nodes:
  chain=list(ancestors(n))
  if any(x.tag in SKIP or 'data-cms-text'in x.attrs or 'data-cms'in x.attrs for x in chain):continue
  if any(x.attrs.get('aria-hidden')=='true' for x in chain):continue
  label=plain(s[n.start:n.end])[:70]or n.attrs.get('alt')or n.attrs.get('aria-label')or n.tag
  if n.tag=='section' and 'data-cms-visible'not in n.attrs:register(n,'boolean',True,'Show this section','data-cms-visible')
  for source,kind,target in [('src','image','data-cms-src'),('alt','text','data-cms-alt'),('href','link','data-cms-href'),('placeholder','text','data-cms-placeholder'),('data-target','number','data-cms-target')]:
   if source not in n.attrs or target in n.attrs:continue
   if source in ['src','alt']and n.tag!='img':continue
   if source=='href'and(n.tag!='a'or n.attrs.get('data-page')):continue
   val=n.attrs[source]
   if source=='href'and(not val or val=='#'):continue
   if source=='data-target':val=float(val)
   register(n,kind,val,{'src':'Image: ','alt':'Image description: ','href':'Link: ','placeholder':'Input hint: ','data-target':'Counter value: '}[source]+label,target)
  if n.tag=='meta'and(n.attrs.get('name')in['description','keywords']or n.attrs.get('property','').startswith('og:'))and'data-cms-content'not in n.attrs:
   isimage=n.attrs.get('property')=='og:image';isurl=n.attrs.get('property')=='og:url'
   register(n,'image'if isimage else 'link'if isurl else 'text',n.attrs.get('content',''),'SEO: '+(n.attrs.get('name')or n.attrs.get('property')),'data-cms-content')
  if n.tag in ['html','head','body']or'data-target'in n.attrs:continue
  for start,data in n.text:
   val=data.strip()
   if not val or not re.search(r'[\w\u00a0-\uffff]',val):continue
   if not n.children and len([x for x in n.text if x[1].strip()])==1:
    register(n,'text',val,('Page title'if n.tag=='title'else val),'data-cms-text');break
   if n.tag in ['select','option','title']:continue
   end=s.find('<',start)
   if end<0:end=len(s)
   raw=s[start:end];leading=re.match(r'\s*',raw).group();trailing=re.search(r'\s*$',raw).group()
   key=register(n,'text',val,val)
   edits.append((start,end,leading+'<span class="cms-text" data-cms-text="'+key+'">'+escape(val,quote=False)+'</span>'+trailing))
 for start,items in attrs.items():
  node=next(n for n in parser.nodes if n.start==start)
  pos=start+len(node.raw)-(2 if node.raw.endswith('/>')else 1)
  edits.append((pos,pos,''.join(' '+a+'="'+k+'"'for a,k in items)))
 for a,b,v in sorted(edits,reverse=True):s=s[:a]+v+s[b:]
 if '/assets/js/site-content.js'not in s:s=s.replace('</body>','<script type="module" src="/assets/js/site-content.js?v=1"></script>\n</body>')
 file.write_text(s)
SCHEMA.write_text('export const CMS_FIELDS = '+json.dumps(fields,ensure_ascii=False,indent=2)+';\n')
print(f'{len(fields)} content fields registered across {len(files)} public HTML files.')
