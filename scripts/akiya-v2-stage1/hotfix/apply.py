from pathlib import Path
import re,json,os,shutil,hashlib
from html.parser import HTMLParser
root=Path("dist")
src=Path("scripts/akiya-v2-stage1/hotfix")
revision="2026-12-08-acquisition-r3"
marker=json.loads((root/"DEPLOYMENT.json").read_text())
assert marker["designRevision"]=="2026-12-06-v2-all-pages" and marker["v2PageCount"]==43
# Keep old immutable assets intact; publish fresh URLs for each repaired asset.
assets={"analytics.js":"assets/site-acquisition-r3.js","guest-request.js":"assets/pages/guest-request-acceptance-r1.js","guest-payment-success.js":"assets/pages/guest-payment-success-acceptance-r1.js","compat.css":"assets/v2-stage1/compat-acceptance-r1.css"}
# Keep the previous immutable tracker available to cached HTML; derive and verify
# the exact previous bytes, never fetch credentials or modify transaction scripts.
analytics=(src/"analytics.js").read_bytes()
separator=b"\n/* Acquisition observation r3:"
assert analytics.count(separator)==1,"unexpected R3 append boundary"
old_analytics_bytes=analytics.split(separator,1)[0]
assert hashlib.sha256(old_analytics_bytes).hexdigest()=="c74240df2e85fd6ebee9b7c721f1c42b5c96fd979d0a5a9a8e5386e352b1bba5","old tracker hash mismatch"
(root/"assets/site-acceptance-r1.js").write_bytes(old_analytics_bytes)
preserved_hashes={"guest-request.js":"198104db3a49cde431e478dd772ff8de05796a3ef481f91ee323512b8a12f4a1","guest-payment-success.js":"d66e9919fbd818641aa2f9a5a7c760bd21bf3dd143646615efab0e9035300201","compat.css":"18e5fb54f2b37d1b93ed94cabe4d37d562de7c42afbf5aeb233860bce7b485f7"}
for name,expected in preserved_hashes.items():
    assert hashlib.sha256((src/name).read_bytes()).hexdigest()==expected,"existing repair asset mismatch "+name
for name,rel in assets.items():
    shutil.copyfile(src/name,root/rel)
class Inv(HTMLParser):
    def __init__(self):
        super().__init__(); self.fields=[];self.forms=[];self.links=[];self.scripts=[];self.ids=[]
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag in ("input","select","textarea","button"):self.fields.append((tag,a))
        if tag=="form":self.forms.append(a)
        if tag=="a":self.links.append(a.get("href"))
        if "id" in a:self.ids.append(a["id"])
        if tag=="script" and "src" in a:self.scripts.append(a["src"])
def inv(s):
    p=Inv();p.feed(s);return p
pages=list(sorted(root.glob("*.html")))
assert len(pages)==43
old_analytics=re.compile(r'(?<=src=")assets/site(?:-[0-9a-f]{12}|-acceptance-r1|-acquisition-r3)?\.js(?:\?[^"]*)?(?=")')
old_request=re.compile(r'(?<=src=")assets/pages/guest-request(?:-acceptance-r1)?\.js(?:\?[^"]*)?(?=")')
old_result=re.compile(r'(?<=src=")assets/pages/guest-payment-success(?:-acceptance-r1)?\.js(?:\?[^"]*)?(?=")')
old_compat=re.compile(r'(?<=href=")assets/v2-stage1/compat(?:-acceptance-r1)?\.css(?:\?[^"]*)?(?=")')
legacy_inline=re.compile(r'<script>\s*\(function\(\)\{\s*document\.addEventListener\(\x27DOMContentLoaded\x27,function\(\)\{\s*document\.querySelectorAll\(\x27\[data-akiya-intent="request"\]\x27\)\.forEach\(function\(a\)\{\s*a\.addEventListener\(\x27click\x27,function\(\)\{\s*if\(window\.AkiyaAnalytics\)\{AkiyaAnalytics\.publicTrack\(\x27request_cta_click\x27,\{contentCategory:\x27conversion\x27,contentId:\x27(?:one_time_check|brand_about)\x27,actionLabel:\(a\.textContent\|\|\x27\x27\)\.trim\(\),value:\x273480\x27,audienceJob:\x27one_time_check\x27\}\);\}\s*\},\{passive:true\}\);\s*\}\);\s*\}\);\s*\}\)\(\);\s*</script>')
counts={"analytics":0,"request":0,"result":0,"compat":0,"inline":0}
for p in pages:
    original=p.read_text()
    before=inv(original)
    out,n=old_analytics.subn(assets["analytics.js"],original)
    assert n<=1,"duplicate shared script "+p.name
    counts["analytics"]+=n
    if p.name in ("index.html","flow.html","request.html","checkout.html","payment-success.html","service.html","about.html","remote-home-aomori.html","report-sample.html","faq.html","contact.html"):assert n==1,p.name
    out,n=old_request.subn(assets["guest-request.js"],out);counts["request"]+=n
    if p.name=="request.html":assert n==1
    out,n=old_result.subn(assets["guest-payment-success.js"],out);counts["result"]+=n
    if p.name=="payment-success.html":assert n==1
    out,n=old_compat.subn(assets["compat.css"],out);counts["compat"]+=n
    out,n=legacy_inline.subn("",out);counts["inline"]+=n
    assert "AkiyaAnalytics.publicTrack('request_cta_click'" not in out,"unexpected separate CTA handler "+p.name
    if p.name=="aomori-city.html":
        out=out.replace('<h2>目的が違う4つの入口</h2></div><div class="grid-3">','<h2>目的に合わせて確認する</h2></div><div class="grid-3 area-entry-grid">',1)
        assert "目的が違う4つの入口" not in out
    meta_pattern=r'<meta\s+name="akiya-repair-revision"\s+content="[^"]*"\s*/?>'
    meta_tag='<meta name="akiya-repair-revision" content="'+revision+'">'
    meta_count=len(re.findall(meta_pattern,out))
    assert meta_count<=1,"duplicate revision marker "+p.name
    if meta_count:
        out=re.sub(meta_pattern,lambda m:meta_tag,out,count=1)
    else:
        assert 'name="akiya-repair-revision"' not in out,"unexpected revision format "+p.name
        assert out.count("</head>")==1,p.name
        out=out.replace("</head>",meta_tag+"</head>",1)
    assert out.count(meta_tag)==1,p.name
    after=inv(out)
    assert before.fields==after.fields and before.forms==after.forms and before.links==after.links and before.ids==after.ids,"business contract changed "+p.name
    p.write_text(out,encoding="utf-8")
    print("ACCEPTANCE_REPAIR_PAGE",p.name)
assert counts["request"]>=1 and counts["result"]>=1 and counts["analytics"]>=35 and counts["compat"]>=35,counts
# Preserve order-specific checkout, API URLs, legal links and 43-page design.
marker["repairRevision"]=revision
marker["repairAssets"]={rel:hashlib.sha256((root/rel).read_bytes()).hexdigest() for rel in assets.values()}
marker["repairPageCount"]=len(pages)
(root/"DEPLOYMENT.json").write_text(json.dumps(marker,ensure_ascii=False,indent=2)+"\n")
print("ACCEPTANCE_REPAIR_GATE_PASS",json.dumps(counts),len(pages))
