from pathlib import Path
import json, os, re, shutil, urllib.request, urllib.parse, concurrent.futures, hashlib
from datetime import datetime, timezone
from html.parser import HTMLParser

root=Path("dist")
src=Path("scripts/akiya-v2-stage1")
origin=os.environ["ORIGIN"].rstrip("/")
revision="2026-12-06-v2-all-pages"
source_sha=os.environ["SOURCE_SHA"]
if origin!="https://akiya-pocket-aomori.pages.dev":
    raise SystemExit("REFUSE wrong origin")
def get(path):
    url=origin+"/"+urllib.parse.quote(path,safe="/")+"?stage1_preflight="+os.environ["GITHUB_RUN_ID"]
    with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":"AkiyaReleaseParity/1.0","Cache-Control":"no-cache"}),timeout=25) as r:
        if r.status!=200: raise RuntimeError("HTTP "+str(r.status))
        return r.read()
def api_get(url):
    with urllib.request.urlopen(urllib.request.Request(url,headers={"Origin":origin}),timeout=30) as r:
        return json.load(r)
marker=json.loads(get("DEPLOYMENT.json"))
assert marker["sourceSha"]==source_sha and marker["canonicalOrigin"]==origin, "REFUSE production source mismatch"
assert marker["build"]=="2026-08-31-acquisition-r3"
assert marker.get("designRevision") in ("2026-12-06-v2-stage1",revision), "REFUSE unknown live design"
api=api_get("https://fpgtwgtoqtokpitzlbie.supabase.co/functions/v1/akiya-pocket-api")
pay=api_get("https://fpgtwgtoqtokpitzlbie.supabase.co/functions/v1/akiya-pocket-payment-api")
assert api.get("ok") is True and api.get("ready") is True and api.get("buildVersion")=="2026-10-06-area-v13", "REFUSE request API unavailable"
assert pay.get("ok") is True and pay.get("ready") is True and pay.get("amountJpy")==3480 and pay.get("paymentLinkReady") is True, "REFUSE payment API unavailable"

# Preserve every existing non-HTML asset and transaction script byte-for-byte.
contract=[x.strip() for x in get("PUBLIC_URLS.txt").decode().splitlines() if x.strip() and not x.startswith("#")]
assert len(contract)==marker["urlContractCount"]==43, "REFUSE URL contract mismatch"
for rel in contract: assert (root/rel).is_file(), "REFUSE missing route "+rel
skip={"_headers","_redirects","DEPLOYMENT.json"}
existing=[p for p in root.rglob("*") if p.is_file() and p.relative_to(root).as_posix() not in skip and not (p.parent==root and p.suffix==".html")]
# Three reviewed historical differences: preserve the exact live bytes, not the
# repository versions. All other files retain strict byte parity; any new drift
# or hash mismatch blocks the build. These are staging copies only.
known_live_overrides={
    "sitemap.xml":("9551194a495a472675312016b445c932f99fffaf69dd0f1b64ff99b5a3c1547d","8c0514d5bbd2659d0f65e56d7e253d42e0082a4fa2667f9b7f1b0d8833b1ac4b"),
    "assets/site.js":"761af1ad7487d33fc0a60265dca78828b548043b729083bdae02df641e349a25",
    "assets/home-r5.css":"38c847306d65e0f5759aed6fd5b62ce3b9514b01ef8b3eac03e46a9ce156a4d2",
}
def parity(p):
    rel=p.relative_to(root).as_posix()
    try:
        live_bytes=get(rel)
        if rel in known_live_overrides:
            allowed=known_live_overrides[rel]
            if isinstance(allowed,str):allowed=(allowed,)
            if hashlib.sha256(live_bytes).hexdigest() not in allowed:
                print("REFUSE LIVE_OVERRIDE_CHANGED",rel)
                return rel,False
            p.write_bytes(live_bytes)
            print("PRESERVED_VERIFIED_LIVE_ASSET",rel)
        return rel,live_bytes==p.read_bytes()
    except Exception as e: print("PRE_FLIGHT_FETCH_FAILED",rel,type(e).__name__);return rel,False
with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool: result=list(pool.map(parity,existing))
bad=[rel for rel,ok in result if not ok]
assert not bad,"REFUSE LIVE_NON_HTML_MISMATCH "+str(bad)
print("LIVE_NON_HTML_PARITY_PASS",len(result))
# Fetch current LIVE page bytes, not sandbox mock or a stale source checkout.
pages=sorted(set(p.name for p in root.glob("*.html"))|{"flow.html"})
def read_page(n):
    return n,get(n).decode("utf-8")
with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool: live=dict(pool.map(read_page,pages))
assert "2026-12-06-v2-" in live["index.html"]
assert "requestForm" in live["request.html"] and re.search(r'src="assets/pages/guest-request(?:-acceptance-r1)?\.js(?:\?[^"]*)?"', live["request.html"]), "REFUSE unrecognized guest request script"
assert "payButton" in live["checkout.html"] and "guest-checkout.js" in live["checkout.html"]
assert re.search(r'src="assets/pages/guest-payment-success(?:-acceptance-r1)?\.js(?:\?[^"]*)?"', live["payment-success.html"]), "REFUSE unrecognized payment return script"
assetdir=root/"assets"/"v2-stage1"
assetdir.mkdir(parents=True,exist_ok=True)
for name in ("site.css","details.css","site.js","compat.css"):
    shutil.copyfile(src/"assets"/name,assetdir/name)
shutil.copytree(src/"media",assetdir/"media",dirs_exist_ok=True)
template=(src/"index.html").read_text()
header=re.search(r"<header\b[^>]*class=\"site-header\"[^>]*>.*?</header>",template,re.S).group(0).replace(' aria-current="page"','')
footer=re.search(r"<footer\b.*?</footer>",template,re.S).group(0)
footer=footer.replace("</nav>\n<small>",'<a href="ai-training-policy.html">AI学習資産利用方針</a><a href="payment.html">お支払い方法</a><a href="terms.html">利用規約</a></nav>\n<small>')
# Capture forms, fields and scripts before/after. The existing live JS is the source of truth.
class Inventory(HTMLParser):
    def __init__(self):
        super().__init__();self.fields=[];self.ids=[];self.scripts=[];self.forms=[];self.urls=[];self.header=0
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag in ("input","select","textarea","button"):self.fields.append((tag,a.get("id"),a.get("name"),a.get("type"),a.get("value"),"required" in a,"disabled" in a))
        if tag=="form":self.forms.append((a.get("id"),a.get("action"),a.get("method")))
        if "id" in a:self.ids.append(a["id"])
        if tag=="script" and a.get("src"):self.scripts.append(a["src"])
        if tag in ("link","script","img") and (a.get("href") or a.get("src")):self.urls.append(a.get("href") or a.get("src"))
def inspect(h):
    i=Inventory();i.feed(h);return i
def replace_first_main(h,content):
    return re.sub(r"<main\b[\s\S]*?</main>",lambda m:content,h,count=1,flags=re.I)
def withclass(m,extra):
    tag=m.group(0)
    if re.search(r'\bclass="[^"]*"',tag):return re.sub(r'\bclass="([^"]*)"',lambda v:'class="'+v.group(1)+' '+extra+'"',tag,count=1)
    return tag[:-1]+' class="'+extra+'">'
def transform(n,html):
    before=inspect(html)
    if n in ("index.html","flow.html"):
        # Keep already-approved V2 layout. Only update revision, shared footer links.
        out=html.replace("2026-12-06-v2-stage1",revision)
        out=re.sub(r"<footer\b[\s\S]*?</footer>",lambda m:footer,out,count=1,flags=re.I)
        return out
    if 'name="akiya-design-revision" content="'+revision+'"' in html:
        return html
    # Do not touch operator controls. Root pages are public/customer-facing; the payment preview wrappers retain all scripts/fields.
    out=re.sub(r'<link\b[^>]*href=["\x27][^"\x27]*(?:warm-20261113|home-r5|navigation-r1)\.css(?:\?[^"\x27]*)?["\x27][^>]*>','',html,flags=re.I)
    out=re.sub(r'<meta\b[^>]*name=["\x27]akiya-design-revision["\x27][^>]*>','',out,flags=re.I)
    extras='v2-compat'+(' v2-request' if n=="request.html" else '')
    out=re.sub(r"<body\b[^>]*>",lambda m:withclass(m,extras),out,count=1,flags=re.I)
    assert re.search(r"</head>",out,re.I),n
    inject='<meta name="akiya-design-revision" content="'+revision+'"><link rel="stylesheet" href="assets/v2-stage1/site.css">'
    if n=="report-sample.html":inject+='<link rel="stylesheet" href="assets/v2-stage1/details.css">'
    inject+='<link rel="stylesheet" href="assets/v2-stage1/compat.css"><script defer src="assets/v2-stage1/site.js"></script>'
    out=re.sub(r"</head>",lambda m:inject+m.group(0),out,count=1,flags=re.I)
    # Shared V2 header on every standard customer page. Keep any unique account actions.
    hm=re.search(r"<header\b[^>]*class=[\"']site-header[\"'][^>]*>[\s\S]*?</header>",out,re.I)
    if hm:
        original=hm.group(0);i=inspect(original)
        functional=bool(i.forms or i.ids or i.fields)
        extra=[]
        for link in re.findall(r"<a\b[^>]*href=[\"']([^\"']+)[\"'][^>]*>[\s\S]*?</a>",original,re.I):
            if re.search(r"(?:member|account-recovery|profile|delete-account|reset-password|payment-success)\.html",link) and n not in ("request.html","service.html","report-sample.html"):
                extra.append(link)
        nav=''
        if extra:
            nav='<nav class="legacy-nav-extra" aria-label="アカウント関連">'+''.join('<a class="btn" href="'+rel+'">'+('アカウント情報' if 'profile' in rel else 'ご利用情報')+'</a>' for rel in sorted(set(extra)))+'</nav>'
        h=header
        h=h.replace('href="'+n+'"','href="'+n+'" aria-current="page"')
        if functional:
            # Retain real legacy account controls and their exact IDs, names, handlers and links.
            inner=re.sub(r"^<header\b[^>]*>|</header>$","",original,flags=re.I)
            nav='<div class="legacy-functional-header">'+inner+'</div>'
        out=out[:hm.start()]+h+nav+out[hm.end():]
    elif n not in ("embedded-payment-preview.html","embedded-payment-preview-v2.html"):
        out=re.sub(r"<body\b[^>]*>",lambda m:m.group(0)+header,out,count=1,flags=re.I)
    # Keep explicit statutory business details in checkout footer, and keep functional/legacy footer controls untouched.
    fm=re.search(r"<footer\b[\s\S]*?</footer>",out,re.I)
    if fm:
        original=fm.group(0);i=inspect(original)
        functional_footer=bool(i.forms or i.ids or i.fields)
        legal=''
        if functional_footer or n in ("checkout.html","payment-success.html","member.html","profile.html","checklist.html","member-survey.html"):
            inner=re.sub(r"^<footer\b[^>]*>|</footer>$","",original,flags=re.I)
            legal='<div class="legacy-legal-footer">'+inner+'</div>'
        out=out[:fm.start()]+legal+footer+out[fm.end():]
    elif n not in ("embedded-payment-preview.html","embedded-payment-preview-v2.html"):
        out=re.sub(r"</body>",lambda m:footer+m.group(0),out,count=1,flags=re.I)
    # Remove decorative English kickers, not data or field labels.
    out=re.sub(r'<(?:span|p)\b[^>]*class="(?:warm-kicker|kicker|eyebrow)"[^>]*>\s*[A-Z][A-Z0-9 &/.\-]+\s*</(?:span|p)>','',out)
    if n=="request.html":
        # V2 single-column form with unchanged actual backend fields and IDs.
        out=re.sub(r'<aside\b[^>]*class="warm-aside"[^>]*>[\s\S]*?</aside>','',out,count=1,flags=re.I)
        out=re.sub(r'<form\b[^>]*id="requestForm"[^>]*>',lambda m:'<p class="request-facts"><span>青森市・むつ市</span><span>1物件1回 <strong>3,480円</strong>（税込）</span></p>'+m.group(0),out,count=1)
        out=out.replace('依頼を送信する <span aria-hidden="true">↗</span>','依頼を送信する')
    if n=="report-sample.html":
        out=replace_first_main(out,(src/"report-main.html").read_text())
    # Common style on customer pages; no warm theme, no mocked API or checkout replacement.
    after=inspect(out)
    assert before.forms==after.forms,"FORM CONTRACT CHANGED "+n
    assert before.fields==after.fields,"FIELD CONTRACT CHANGED "+n
    assert all(s in after.scripts for s in before.scripts),"SCRIPT CONTRACT CHANGED "+n
    if n not in ("report-sample.html",):
        assert all(id in after.ids for id in before.ids),"ID CONTRACT CHANGED "+n
    assert "mock-analytics" not in out and "mock-request" not in out,"MOCK CONTENT "+n
    assert not re.search(r'<link\b[^>]*warm-20261113\.css',out,re.I),"WARM CSS "+n
    return out
for n in pages:
    html=transform(n,live[n])
    assert revision in html,n
    (root/n).write_text(html,encoding="utf-8")
    print("V2_PAGE",n)
for n in ("request.html","checkout.html","payment-success.html","report-sample.html","service.html","faq.html","contact.html","about.html","flow.html"):
    html=(root/n).read_text()
    assert revision in html and 'assets/v2-stage1/site.css' in html,n
    assert 'class="site-header"' in html and 'class="site-footer"' in html,n
assert 'requestForm' in (root/'request.html').read_text()
assert all((assetdir/"media"/n).is_file() for n in ("report-front.webp","report-side.webp","report-entry.webp","report-yard.webp"))
# Preserve immutable legal terms, analytics, payment and notification JS, and all legacy URL contracts.
for rel in contract:assert (root/rel).is_file(),rel
deployment=json.loads((root/"DEPLOYMENT.json").read_text())
deployment["designRevision"]=revision
deployment["overlayCommit"]=os.environ["GITHUB_SHA"]
deployment["v2PageCount"]=len(pages)
(root/"DEPLOYMENT.json").write_text(json.dumps(deployment,ensure_ascii=False,indent=2)+"\n")
print("V2_ALL_CUSTOMER_PAGES_PASS",len(pages))
