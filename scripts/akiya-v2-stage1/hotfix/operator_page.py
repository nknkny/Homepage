"""Present existing published operator information before service copy."""
from pathlib import Path
import re,html,hashlib
from html.parser import HTMLParser

def improve_operator(root):
    p=root/'about.html'
    old=p.read_text()
    css_rel='assets/v2-stage1/operator-r1.css'
    css=Path('scripts/akiya-v2-stage1/hotfix/operator-r1.css').read_bytes()
    (root/css_rel).write_bytes(css)
    marker='2026-12-08-operator-r4'
    labels=['屋号','代表者','所在地','電話番号','メールアドレス','受付時間','適格請求書発行事業者登録番号','登録年月日']
    if 'name="akiya-operator-revision" content="'+marker+'"' in old:
        # Repeat builds retain the verified operator content and stylesheet.
        result=old
        assert result.count('href="'+css_rel+'"')==1
        assert len(re.findall(r'<dt>[^<]+</dt>',re.search(r'<dl class="op-facts">.*?</dl>',result,re.S).group(0)))==8
    elif 'name="akiya-operator-revision" content="2026-12-08-operator-r3"' in old:
        result,n=re.subn(r'(name="akiya-operator-revision" content=")2026-12-08-operator-r3(")',lambda m:m.group(1)+marker+m.group(2),old)
        assert n==1
    elif 'name="akiya-operator-revision" content="2026-12-08-operator-r2"' in old:
        result,n=re.subn(r'(name="akiya-operator-revision" content=")2026-12-08-operator-r2(")',lambda m:m.group(1)+marker+m.group(2),old)
        assert n==1
    elif 'name="akiya-operator-revision" content="2026-12-08-operator-r1"' in old:
        # Remove just the optional business-form row from the live R1 layout.
        panel=re.search(r'<dl class="op-facts">.*?</dl>',old,re.S)
        assert panel
        revised,n=re.subn(r'<div><dt>事業形態</dt><dd>.*?</dd></div>','',panel.group(0),flags=re.S)
        assert n==1
        result=old[:panel.start()]+revised+old[panel.end():]
        result,n=re.subn(r'(name="akiya-operator-revision" content=")2026-12-08-operator-r1(")',lambda m:m.group(1)+marker+m.group(2),result)
        assert n==1
    else:
        match=re.search(r'<div class="panel"><h2>運営者情報</h2>(.*?)</div>',old,re.S)
        assert match, 'operator source missing'
        facts={}
        for k,v in re.findall(r'<p><b>([^<]+)：</b>(.*?)</p>',match.group(1),re.S):
            k={'代表':'代表者','電話':'電話番号','メール':'メールアドレス'}.get(k,k)
            assert k not in facts,k
            facts[k]=v
        assert set(facts) in (set(labels),set(labels)|{'事業形態'}), 'operator fields changed'
        facts.pop('事業形態',None)
        # Copy published values exactly, never introduce new personal information.
        legal=(root/'commercial.html').read_text()
        for k in ('屋号','代表者','所在地','適格請求書発行事業者登録番号','登録年月日'):
            assert facts[k] in legal,'operator/legal mismatch: '+k
        rows=''.join('<div><dt>'+k+'</dt><dd>'+facts[k]+'</dd></div>' for k in labels)
        original_main=re.search(r'<main\b[^>]*>(.*?)</main>',old,re.S)
        assert original_main
        service=original_main.group(1).replace(match.group(0),'',1)
        service=re.sub(r'<h1>(.*?)</h1>',r'<h2>\1</h2>',service,count=1,flags=re.S)
        main='<main id="main-content" class="op-page" tabindex="-1"><section class="op-heading"><div class="container"><h1>運営者情報</h1><p>空家ポケットの事業者概要・連絡先</p></div></section><section class="op-content container" aria-label="事業者概要"><dl class="op-facts">'+rows+'</dl><div class="op-actions"><a class="button" href="contact.html">お問い合わせ</a><a class="button button-secondary" href="commercial.html">特定商取引法に基づく表記</a></div><details class="op-service"><summary>サービスについて詳しく見る</summary>'+service+'</details></section></main>'
        result=old[:original_main.start()]+main+old[original_main.end():]
        assert result.count('</head>')==1
        result=result.replace('</head>','<meta name="akiya-operator-revision" content="'+marker+'"><link rel="stylesheet" href="'+css_rel+'"></head>',1)
        result,n=re.subn(r'<title>[^<]*</title>','<title>運営者情報｜空家ポケット</title>',result,count=1)
        assert n==1
        for k,v in facts.items():assert '<dt>'+k+'</dt><dd>'+v+'</dd>' in result,k
        class Links(HTMLParser):
            def __init__(self):super().__init__();self.links=[]
            def handle_starttag(self,tag,attrs):
                a=dict(attrs)
                if tag=='a' and a.get('href'):self.links.append(a['href'])
        before=Links();before.feed(old);after=Links();after.feed(result)
        assert set(before.links)<=set(after.links),'existing link removed'
    panel=re.search(r'<dl class="op-facts">.*?</dl>',result,re.S)
    assert panel
    # Relabel only the existing name; never alter the published business identity.
    actual=re.findall(r'<dt>([^<]+)</dt>',panel.group(0))
    public_labels=['事業名']+labels[1:]
    if actual==labels:
        updated,n=re.subn(r'<dt>屋号</dt>','<dt>事業名</dt>',panel.group(0))
        assert n==1
        result=result[:panel.start()]+updated+result[panel.end():]
    else:
        assert actual==public_labels
    panel=re.search(r'<dl class="op-facts">.*?</dl>',result,re.S)
    assert re.findall(r'<dt>([^<]+)</dt>',panel.group(0))==public_labels
    assert '<dt>事業名</dt><dd>空家ポケット</dd>' in panel.group(0)
    assert 'Caol' not in panel.group(0)
    assert '事業形態' not in result
    assert len(re.findall(r'<h1\b',result))==1
    p.write_text(result,encoding='utf-8')
    return {str(p.relative_to(root)):hashlib.sha256(p.read_bytes()).hexdigest(),css_rel:hashlib.sha256(css).hexdigest()}
