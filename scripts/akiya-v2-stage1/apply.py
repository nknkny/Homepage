from pathlib import Path
import json, os, re, shutil, urllib.request, urllib.parse, concurrent.futures, hashlib
from datetime import datetime, timezone
from html.parser import HTMLParser

root=Path("dist")
src=Path("scripts/akiya-v2-stage1")
origin=os.environ["ORIGIN"].rstrip("/")
revision="2026-12-06-v2-stage1"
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
assert marker.get("designRevision") in (None,revision), "REFUSE unknown live design"
api=api_get("https://fpgtwgtoqtokpitzlbie.supabase.co/functions/v1/akiya-pocket-api")
pay=api_get("https://fpgtwgtoqtokpitzlbie.supabase.co/functions/v1/akiya-pocket-payment-api")
assert api.get("ok") is True and api.get("ready") is True and api.get("buildVersion")=="2026-10-06-area-v13", "REFUSE request API unavailable"
assert pay.get("ok") is True and pay.get("ready") is True and pay.get("amountJpy")==3480 and pay.get("paymentLinkReady") is True, "REFUSE payment API unavailable"
# The old successful artifact is the baseline, not the mock ZIP. Never discard production-only files.
contract=[x.strip() for x in get("PUBLIC_URLS.txt").decode().splitlines() if x.strip() and not x.startswith("#")]
assert len(contract)==marker["urlContractCount"]==43, "REFUSE URL contract mismatch"
for p in contract:
    assert (root/p).is_file(), "REFUSE missing route "+p
skip={"_headers","_redirects","DEPLOYMENT.json"}
if marker.get("designRevision")==revision: skip.add("index.html")
existing=[p for p in root.rglob("*") if p.is_file() and p.relative_to(root).as_posix() not in skip]
def parity(p):
    rel=p.relative_to(root).as_posix()
    try:
        return (rel,get(rel)==p.read_bytes())
    except Exception as e:
        print("PRE_FLIGHT_FETCH_FAILED",rel,type(e).__name__)
        return (rel,False)
with concurrent.futures.ThreadPoolExecutor(max_workers=10) as pool:
    result=list(pool.map(parity,existing))
bad=[p for p,ok in result if not ok]
if bad:
    print("REFUSE LIVE_BASELINE_MISMATCH",*bad,sep="\n")
    raise SystemExit(1)
print("LIVE_BASELINE_PARITY_PASS",len(result))
assets=root/"assets"/"v2-stage1"
assert not assets.exists(), "REFUSE overlay directory already present"
assets.mkdir()
for name in ("site.css","details.css","site.js"):
    shutil.copyfile(src/"assets"/name,assets/name)
# Keep the existing immutable attribution asset and existing API contracts.
analytics="assets/site-"+source_sha[:12]+".js"
assert (root/analytics).is_file(), "REFUSE missing versioned tracking client"
class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.refs=[]
        self.h1=0
    def handle_starttag(self,tag,attrs):
        if tag=="h1": self.h1+=1
        for k,v in attrs:
            if k in ("src","href") and v: self.refs.append(v)
for page in ("index.html","flow.html"):
    html=(src/page).read_text()
    html=html.replace('src="assets/site.js"','src="'+analytics+'"')
    assert "mock-analytics" not in html and "noindex" not in html
    assert "3,480" in html if page=="index.html" else True
    assert "akiya-design-revision" in html and 'href="request.html"' in html
    assert 'src="assets/config.js"' in html and 'src="assets/api.js"' in html
    a=Links(); a.feed(html); assert a.h1==1
    for ref in a.refs:
        if ref.startswith(("#","https://","tel:","mailto:")): continue
        path=urllib.parse.urlsplit(ref).path
        assert path=="flow.html" or (root/path).is_file(), "REFUSE link missing "+path
    (root/page).write_text(html)
# No change to the existing request, checkout, reports, admin, robots, sitemap or legal files.
for p in existing:
    rel=p.relative_to(root).as_posix()
    if rel!="index.html": assert p.is_file()
deployment=json.loads((root/"DEPLOYMENT.json").read_text())
deployment["designRevision"]=revision
deployment["overlayCommit"]=os.environ["GITHUB_SHA"]
(root/"DEPLOYMENT.json").write_text(json.dumps(deployment,ensure_ascii=False,indent=2)+"\n")
print("STAGE1_OVERLAY_PASS")
