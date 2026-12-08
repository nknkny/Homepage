"""Purpose-only presentation: preserve every transaction, legal and account control."""
import hashlib, json, re
from html.parser import HTMLParser

NON_SALES=["404.html","about.html","account-recovery.html","ai-training-policy.html","checklist.html","checkout.html","commercial.html","contact.html","delete-account.html","form-unavailable.html","member-login.html","member-survey.html","member.html","newsletter-unsubscribe.html","payment-success.html","payment.html","privacy.html","profile.html","register-complete.html","request.html","reset-password.html","service-terms.html","terms.html","unsubscribe.html"]
SALES=["aomori-city.html","aomori-vacant-house-checklist.html","aomori-vacant-house-one-time-check.html","aomori-vacant-house-photo-report.html","faq.html","flow.html","index.html","inherited-home-aomori.html","mutsu-city.html","parent-facility-home-aomori.html","register.html","remote-home-aomori.html","report-sample.html","service.html","snow-vacant-home-aomori.html","vacant-home-after-storm-aomori.html","vacant-home-notice-aomori.html","vacant-home-weeds-aomori.html"]
TEST_PAGES=['embedded-payment-preview.html','embedded-payment-preview-v2.html']
REVISION='2026-12-08-purpose-r1'
CTA=re.compile(r'<a\b[^>]*\bdata-request-cta="(?:header|menu)"[^>]*\bhref="request\.html"[^>]*>現地確認を依頼する</a>')
BAR=re.compile(r'<div class="mobile-bar"><a\b[^>]*href="request\.html"[^>]*>現地確認を依頼する</a></div>')
HEADER=re.compile(r'<header\b[^>]*>.*?</header>',re.S)
MAIN=re.compile(r'<main\b[^>]*>.*?</main>',re.S)
DETAIL=re.compile(r'<details class="op-service">.*?</details>',re.S)

class Controls(HTMLParser):
    def __init__(self):
        super().__init__();self.controls=[];self.scripts=[]
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag in ('form','input','select','textarea','button'):
            self.controls.append((tag,tuple(attrs)))
        if tag=='script' and a.get('src'):self.scripts.append(a['src'])

def inventory(s):
    c=Controls();c.feed(s)
    return c.controls,c.scripts

def replace_meta(s,attr,name,value):
    pattern=r'<meta '+attr+r'="'+re.escape(name)+r'" content="[^"]*">'
    s,n=re.subn(pattern,lambda _: '<meta '+attr+'="'+name+'" content="'+value+'">',s)
    assert n==1,name
    return s

def tidy_about(s):
    before=MAIN.search(s)
    assert before
    panel=re.search(r'<dl class="op-facts">.*?</dl>',before.group(),re.S)
    assert panel and len(re.findall(r'<dt>',panel.group()))==8
    new,n=DETAIL.subn('',before.group())
    assert n in (0,1)
    assert 'op-service' not in new and '3,480' not in new and 'href="request.html"' not in new
    s=s[:before.start()]+new+s[before.end():]
    desc='空家ポケットの運営者情報。事業名、代表者、所在地、連絡先、受付時間、適格請求書発行事業者登録情報をご確認いただけます。'
    s=replace_meta(s,'name','description',desc)
    s=replace_meta(s,'property','og:title','運営者情報｜空家ポケット')
    s=replace_meta(s,'property','og:description',desc)
    j=re.search(r'<script type="application/ld\+json">(.*?)</script>',s,re.S)
    assert j
    data=json.loads(j.group(1))
    data['@graph']=[x for x in data['@graph'] if x.get('@type')!='Service']
    for x in data['@graph']:
        if x.get('@type')=='Organization':
            x['description']='空家ポケットの運営事業者。'
        if x.get('@type')=='WebPage':
            x['name']='運営者情報｜空家ポケット'
            x['mainEntity']=x['about']
        if x.get('@type')=='BreadcrumbList':
            for item in x['itemListElement']:
                if item.get('position')==2:item['name']='運営者情報'
    s=s[:j.start(1)]+json.dumps(data,ensure_ascii=False,separators=(',',':'))+s[j.end(1):]
    assert panel.group() in s
    return s

def apply_purpose(root):
    routes=sorted(p.name for p in root.glob('*.html'))
    assert len(routes)==44 and set(routes)==set(NON_SALES+SALES+TEST_PAGES)
    changed={}
    for name in routes:
        p=root/name
        before=p.read_text()
        out=before
        assert MAIN.search(before),name
        if name in NON_SALES:
            h=HEADER.search(out);assert h,name
            new,n=CTA.subn('',h.group())
            assert n in (0,2),name
            assert not re.search(r'href="request\.html"',new),name
            out=out[:h.start()]+new+out[h.end():]
            out,n=BAR.subn('',out)
            assert n in (0,1),name
            assert 'class="mobile-bar"' not in out,name
        if name=='about.html':
            out=tidy_about(out)
        if name=='newsletter-unsubscribe.html':
            old='<a class="btn btn-primary" href="request.html">現地確認を依頼する</a>'
            new='<a class="btn btn-primary" href="member-login.html">ログインして配信設定を変更する</a>'
            if old in out:
                assert out.count(old)==1
                out=out.replace(old,new,1)
            assert new in MAIN.search(out).group() and 'href="request.html"' not in MAIN.search(out).group()
            assert 'mailto:' in MAIN.search(out).group()
        assert inventory(out)==inventory(before),'form or script changed '+name
        if name not in ('about.html','newsletter-unsubscribe.html'):
            assert MAIN.search(out).group()==MAIN.search(before).group(),'main content changed '+name
        if name in SALES+TEST_PAGES:
            assert out==before,'unrequested sales/test edit '+name
        if name in NON_SALES:
            assert out.count('href="service.html"')>=1,'navigation lost '+name
            p.write_text(out,encoding='utf-8')
            changed[name]=hashlib.sha256(p.read_bytes()).hexdigest()
        print('PURPOSE_PAGE_PASS',name,'task-only' if name in NON_SALES else 'unchanged')
    print('PURPOSE_AUDIT_PASS',len(routes),'task_pages',len(NON_SALES),'sales_pages',len(SALES),'test_pages',len(TEST_PAGES))
    return changed
