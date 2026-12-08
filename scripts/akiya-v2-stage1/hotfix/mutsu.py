from pathlib import Path
from html.parser import HTMLParser
import re,json,hashlib,html,urllib.parse,xml.etree.ElementTree as ET
root=Path('dist')
origin='https://akiya-pocket-aomori.pages.dev'
route='mutsu-city.html'
canonical=origin+'/'+route
marker=json.loads((root/'DEPLOYMENT.json').read_text())
assert marker['repairRevision']=='2026-12-08-acquisition-r3'
assert marker['repairPageCount']==43 and marker['urlContractCount']==43
assert len(list(root.glob('*.html')))==43 and not (root/route).exists()
title='むつ市の空き家見回り・現地確認｜写真報告1回3,480円｜空家ポケット'
description='むつ市の実家・空き家を安全に外から現地確認し、写真と観察事実で報告。標準の外観確認は1物件1回3,480円（税込）。会員登録・月額契約不要。'
def replace_once(pattern,replacement,text):
    result,n=re.subn(pattern,lambda _:replacement,text,flags=re.S)
    assert n==1,pattern
    return result
def digest(data):return hashlib.sha256(data).hexdigest()
def add_link(text):
    old='<a href="aomori-city.html">青森市のサービス案内</a>'
    new='<a href="mutsu-city.html">むつ市のサービス案内</a>'
    assert text.count(old)==1
    if new in text:
        assert text.count(new)==1 and old+new in text
        return text
    return text.replace(old,old+new,1)
page=(root/'aomori-city.html').read_text()
page=replace_once(r'<title>[^<]*</title>','<title>'+html.escape(title)+'</title>',page)
page=replace_once(r'<meta name="description" content="[^"]*">','<meta name="description" content="'+html.escape(description,quote=True)+'">',page)
page=replace_once(r'<link rel="canonical" href="[^"]*">','<link rel="canonical" href="'+canonical+'">',page)
schema={"@context":"https://schema.org","@graph":[{"@type":"WebPage","name":"むつ市の空き家見回り・現地確認","url":canonical,"inLanguage":"ja"},{"@type":"Service","name":"空家ポケット 現地確認","areaServed":{"@type":"City","name":"むつ市"},"description":"安全に見える建物外観と敷地を確認し、写真と観察事実を報告する単発サービス。","offers":{"@type":"Offer","price":"3480","priceCurrency":"JPY"},"provider":{"@type":"Organization","name":"空家ポケット","url":origin+'/'}}]}
page=replace_once(r'<script type="application/ld\+json">.*?</script>','<script type="application/ld+json">'+json.dumps(schema,ensure_ascii=False,separators=(',',':'))+'</script>',page)
page=replace_once(r'<main\b[^>]*>.*?</main>',Path('scripts/akiya-v2-stage1/hotfix/mutsu-main.html').read_text().strip(),page)
assert page.count('</head>')==1
page=page.replace('</head>','<meta name="akiya-acquisition-route-revision" content="2026-12-08-mutsu-r2"></head>',1)
css_rel='assets/v2-stage1/mutsu-lp-r2.css'
css_src=Path('scripts/akiya-v2-stage1/hotfix/mutsu-lp-r2.css')
(root/css_rel).write_bytes(css_src.read_bytes())
page=page.replace('</head>','<link rel="stylesheet" href="'+css_rel+'"></head>',1)
page=add_link(page)
class Inv(HTMLParser):
    def __init__(self):super().__init__();self.links=[];self.scripts=[];self.h1=0;self.forms=0;self.canonical=[]
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=='a' and a.get('href'):self.links.append(a['href'])
        if tag=='script' and a.get('src'):self.scripts.append(a['src'])
        if tag=='h1':self.h1+=1
        if tag=='form':self.forms+=1
        if tag=='link' and a.get('rel')=='canonical':self.canonical.append(a.get('href'))
inv=Inv();inv.feed(page)
assert inv.h1==1 and inv.forms==0 and inv.canonical==[canonical]
assert inv.scripts.count('assets/site-acquisition-r3.js')==1 and 'assets/api.js' in inv.scripts
assert 'request.html' in inv.links and 'report-sample.html' in inv.links and '3,480円' in page
for link in inv.links:
    u=urllib.parse.urlparse(link)
    if not u.scheme and not u.netloc and u.path:
        assert u.path==route or (root/u.path).is_file(),link
changed={}
for n in ('index.html','aomori-city.html','service.html'):
    p=root/n;old=p.read_text();new=add_link(old)
    assert new==old or new.replace('<a href="mutsu-city.html">むつ市のサービス案内</a>','',1)==old
    p.write_text(new,encoding='utf-8');changed[n]=digest(p.read_bytes())
(root/route).write_text(page,encoding='utf-8');changed[route]=digest((root/route).read_bytes())
sitemap=root/'sitemap.xml';old=sitemap.read_bytes()
old_sha='9551194a495a472675312016b445c932f99fffaf69dd0f1b64ff99b5a3c1547d'
new_sha='8c0514d5bbd2659d0f65e56d7e253d42e0082a4fa2667f9b7f1b0d8833b1ac4b'
assert digest(old) in (old_sha,new_sha),'unexpected sitemap baseline'
if digest(old)==old_sha:
    addition=('  <url><loc>'+canonical+'</loc><lastmod>2026-12-08</lastmod></url>\n</urlset>').encode()
    assert old.count(b'</urlset>')==1
    sitemap.write_bytes(old.replace(b'</urlset>',addition,1))
assert digest(sitemap.read_bytes())==new_sha
locations=[e.text for e in ET.fromstring(sitemap.read_bytes()).iter('{http://www.sitemaps.org/schemas/sitemap/0.9}loc')]
assert len(locations)==24 and len(set(locations))==24 and locations.count(canonical)==1
from operator_page import improve_operator
changed.update(improve_operator(root))
from purpose_cleanup import apply_purpose,REVISION
changed.update(apply_purpose(root))
changed['sitemap.xml']=new_sha
changed[css_rel]=digest((root/css_rel).read_bytes())
marker.update(purposeRevision=REVISION,operatorRevision='2026-12-08-operator-r4',acquisitionRevision='2026-12-08-mutsu-r2',acquisitionRoutes=[route],customerPageCount=44,acquisitionAssets=changed)
(root/'DEPLOYMENT.json').write_text(json.dumps(marker,ensure_ascii=False,indent=2)+'\n')
assert len(list(root.glob('*.html')))==44
print('MUTSU_ADDITIVE_GATE_PASS',len(locations),'customer_pages',44,'base_contract',43)
