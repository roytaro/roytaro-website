#!/usr/bin/env python3
"""Read-only site health check; no third-party Python dependencies."""
import argparse, concurrent.futures, json, os, re, ssl, subprocess, sys, time, urllib.error, urllib.parse, urllib.request
from pathlib import Path
from html.parser import HTMLParser
from xml.etree import ElementTree as ET

ROOT=Path(__file__).resolve().parent.parent
SITE="https://www.roytaro.com/"
PFX={"en":"","ja":"ja/","zh":"zh-hant/"}
errors=set()
warnings=set()
stats={}
def error(s): errors.add(s)
def warn(s): warnings.add(s)
def load(p): return json.loads((ROOT/p).read_text(encoding="utf-8"))
def tracked():
    return set(subprocess.check_output(["git","ls-files","-z"],cwd=ROOT).decode().strip("\0").split("\0"))
class Document(HTMLParser):
    def __init__(self,source):
        super().__init__(convert_charrefs=True)
        self.refs=[];self.ids=set();self.dupes=set();self.lang=None;self.robots=None;self.canonical=None;self.alt={};self.images=[];self.title=False
        self.feed(source)
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=="html": self.lang=a.get("lang")
        if tag=="title": self.title=True
        if a.get("id"):
            if a["id"] in self.ids:self.dupes.add(a["id"])
            self.ids.add(a["id"])
        if tag=="meta" and a.get("name")=="robots":self.robots=a.get("content")
        if tag=="link":
            if a.get("rel")=="canonical":self.canonical=a.get("href")
            if a.get("rel")=="alternate" and a.get("hreflang"):self.alt[a["hreflang"]]=a.get("href")
        for k in ("href","src","poster","data-href-en","data-href-ja","data-href-zh-hant"):
            if a.get(k):self.refs.append((tag,k,a[k]))
        for k in ("srcset","imagesrcset"):
            for x in a.get(k,"").split(","):
                if x.strip():self.refs.append((tag,k,x.strip().split()[0]))
        if tag=="img":self.images.append(a)
    def handle_startendtag(self,tag,attrs):self.handle_starttag(tag,attrs)
def local_path(src,value):
    if not value or value.startswith(("mailto:","tel:","data:","javascript:","blob:")):return None
    origin=SITE+src.removesuffix("index.html")
    u=urllib.parse.urlsplit(urllib.parse.urljoin(origin,value))
    if u.netloc not in ("www.roytaro.com","roytaro.com"):return None
    target=urllib.parse.unquote(u.path).lstrip("/")
    return target
def exists(p):
    if not p:return (ROOT/"index.html").is_file()
    f=(ROOT/p).resolve()
    if not f.is_relative_to(ROOT):return False
    return f.is_file() or (f/"index.html").is_file()
def check_local():
    paths=tracked(); docs={}; external=set()
    for p in sorted(paths):
        if not p.endswith(".html"):continue
        try:doc=Document((ROOT/p).read_text(encoding="utf-8"));docs[p]=doc
        except Exception as e:error(f"HTML parse: {p}: {e}");continue
        if doc.dupes:warn(f"Duplicate IDs: {p}: {', '.join(sorted(doc.dupes))}")
        for tag,k,url in doc.refs:
            loc=local_path(p,url)
            if loc is not None and not exists(loc):error(f"Missing internal resource: {p} -> {loc}")
            elif loc is None and tag=="a" and url.startswith(("http://","https://")):
                external.add(url)
        for im in doc.images:
            if "alt" not in im:warn(f"Image missing alt: {p}: {im.get('src','')}")
        if p.startswith("zh-hant/") and p.endswith("index.html") and doc.lang!="zh-Hant":error(f"Wrong Chinese language tag: {p}")
    stats["HTML pages"]=len(docs)
    stats["External links"]=len(external)
    w=load("data/works.json")["works"]; z=load("data/works-zh-hant.json")["works"]
    e=load("data/exhibitions.json")["exhibitions"]; ze=load("data/exhibitions-zh-hant.json")["exhibitions"]
    stats["Works"]=len(w);stats["Exhibitions"]=len(e)
    for a,b,label in [(w,z,"works"),(e,ze,"exhibitions")]:
        ai=[x["id"] for x in a];bi=[x["id"] for x in b]
        if len(ai)!=len(set(ai)) or len(bi)!=len(set(bi)):error(f"Duplicate IDs: {label}")
        if set(ai)!=set(bi):error(f"Chinese data out of sync: {label}")
    zby={x["id"]:x for x in z}
    routes=["","works/","exhibitions/","projects/","about/","contact/","works/atlas/"]
    routes += ["works/"+x["slug"]+"/" for x in w]
    routes += ["exhibitions/"+x["slug"]+"/" for x in e if x.get("has_page")]
    for x in w:
        zh=zby.get(x["id"],{})
        for l in ("en","ja"):
            if x.get("description_"+l) and x.get("description_author_verified_"+l) is not True:error(f"Unapproved artist description: {x['id']} {l}")
        if zh.get("description_zh") and (not x.get("description_ja") or x.get("description_author_verified_ja") is not True or zh.get("description_translation_from_verified_ja") is not True):error(f"Unapproved Chinese translation: {x['id']}")
        if x.get("description_ja") and not zh.get("description_zh"):error(f"Missing Chinese description: {x['id']}")
        for k in ("title_ja","medium_ja","description_ja","context_ja"):
            if x.get(k)!=zh.get(k):error(f"Stale Chinese source: {x['id']} {k}")
        for im in x.get("images",[]):
            for k in ("path","thumb","medium"):
                if im.get(k) and not exists(im[k]):error(f"Missing artwork image: {im[k]}")
        if not zh.get("title_zh") or not zh.get("medium_zh"):error(f"Missing Chinese metadata: {x['id']}")
    for pfx in PFX.values():
        for route in routes:
            p=pfx+route+"index.html"
            if p not in docs:error(f"Missing language page: {p}")
    if any(p.startswith("zh-hant/poetry/") for p in docs):error("Chinese Poetry page must not exist")
    sitemap=ET.parse(ROOT/"sitemap.xml")
    locs={v.text for v in sitemap.iter("{http://www.sitemaps.org/schemas/sitemap/0.9}loc")}
    for pfx in PFX.values():
        for route in routes:
            if SITE+pfx+route not in locs:error(f"Sitemap missing: {pfx+route}")
    for loc in locs:
        if not loc or not exists(local_path("index.html",loc) or ""):error(f"Invalid sitemap URL: {loc}")
        if re.search(r"/(?:poetry|worlding)/",loc or ""):warn(f"Protected route in sitemap: {loc}")
    robots=(ROOT/"robots.txt").read_text()
    for item in ("User-agent: GPTBot","User-agent: ClaudeBot","User-agent: OAI-SearchBot","Disallow: /poetry","Disallow: /worlding","Disallow: /zh-hant/worlding","Allow: /zh-hant/exhibitions"):
        if item not in robots:error(f"AI crawler policy missing: {item}")
    # Check actual rules, not just presence: exact agent groups and key policy routes.
    groups=[];agents=[];rules=[]
    for line in robots.splitlines():
        line=line.split("#",1)[0].strip()
        if not line or ":" not in line:continue
        k,v=(x.strip() for x in line.split(":",1));k=k.lower()
        if k=="user-agent":
            if rules:groups.append((agents,rules));agents=[];rules=[]
            agents.append(v.lower())
        elif k in ("allow","disallow"):rules.append((k,v))
    if agents:groups.append((agents,rules))
    def allowed(agent,path):
        match=[r for a,r in groups if agent.lower() in a] or [r for a,r in groups if "*" in a]
        applicable=[(len(v),k=="allow") for rs in match for k,v in rs if v and path.startswith(v)]
        return max(applicable,default=(0,True))[1]
    for agent in ("GPTBot","ClaudeBot","Google-Extended"):
        for p in ("/works/jade-sun/","/zh-hant/works/","/worlding/","/poetry/","/contact/"):
            if allowed(agent,p):error(f"AI training unexpectedly allowed: {agent} {p}")
        for p in ("/exhibitions/","/zh-hant/exhibitions/","/about/"):
            if not allowed(agent,p):error(f"AI training policy mismatch: {agent} {p}")
    for agent in ("OAI-SearchBot","Claude-SearchBot"):
        for p in ("/worlding/","/poetry/"):
            if allowed(agent,p):error(f"AI search unexpectedly allowed: {agent} {p}")
        if not allowed(agent,"/works/"):error(f"Works unexpectedly blocked: {agent}")
    for p in ("worlding/index.html","poetry/index.html","ja/poetry/index.html"):
        if p in docs and "noindex" not in (docs[p].robots or ""):error(f"Noindex missing: {p}")
    js=(ROOT/"js/worlding.js").read_text()
    for fragment in ("var POEM_LANG = LANG === 'zh-Hant' ? 'en' : LANG;","prepareCorpus(res[1].poems,res[3].translations,POEM_LANG)","selectPoem(r,poems,POEM_LANG)","var pool=(POEM_LANG==='ja'?"):
        if fragment not in js:error("Worlding Chinese English-only poetry guard changed")
    for p in ("js/main.js","js/atlas.js","js/worlding.js","js/gallery.js"):
        if (ROOT/p).exists():
            run=subprocess.run(["node","--check",str(ROOT/p)],capture_output=True,text=True)
            if run.returncode:error(f"JavaScript syntax: {p}")
    # Total tracked working-tree size (not historical Git object size).
    size=sum((ROOT/p).stat().st_size for p in paths if (ROOT/p).is_file())
    stats["Tracked files (MiB)"]=round(size/1048576,1)
    if size>850*1048576:warn("Tracked files exceed 850 MiB; review the GitHub Pages size budget")
    for p in paths:
        if (ROOT/p).is_file() and (ROOT/p).stat().st_size>50*1048576:warn(f"Large file over 50 MiB: {p}")
    return external
def safe_url(url):
    u=urllib.parse.urlsplit(url);return urllib.parse.urlunsplit((u.scheme,u.netloc,u.path,"",""))
def probe(url,method="GET",limit=1024*1024):
    # Only publicly routed HTTPS/HTTP hosts. Avoid local addresses and authenticated URLs.
    u=urllib.parse.urlsplit(url)
    if u.scheme not in ("http","https") or u.username or u.password or not u.hostname:return None,0,"Unsupported URL"
    if u.hostname in ("localhost","127.0.0.1","::1") or u.hostname.endswith(".local"):return None,0,"Skipped local address"
    t=time.monotonic()
    try:
        req=urllib.request.Request(url,method=method,headers={"User-Agent":"RoyTaroSiteHealth/1.0","Accept":"text/html,*/*;q=0.8"})
        with urllib.request.urlopen(req,timeout=15) as r:
            r.read(limit);return r.status,time.monotonic()-t,None
    except urllib.error.HTTPError as e:return e.code,time.monotonic()-t,str(e.code)
    except Exception as e:return None,time.monotonic()-t,type(e).__name__
def check_live(external):
    targets=["","ja/","zh-hant/","works/","ja/works/","zh-hant/works/","works/atlas/","zh-hant/works/atlas/","worlding/?lang=zh-hant","exhibitions/","projects/","ja/projects/","zh-hant/projects/","about/","contact/","robots.txt","sitemap.xml"]
    def check(p):
        status,elapsed,msg=probe(SITE+p)
        if status!=200:
            time.sleep(3);status,elapsed,msg=probe(SITE+p)
        if status!=200:error(f"Public website unavailable: /{p} ({status or msg})")
        elif elapsed>8:warn(f"Slow public response (>8s): /{p} ({elapsed:.1f}s)")
        return p,round(elapsed,2)
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:stats["Public response seconds"]=dict(pool.map(check,targets))
    def extcheck(url):
        status,_,_=probe(url,"HEAD",0)
        if status in (404,410,405,403):status,_,_=probe(url,"GET",1024)
        if status in (404,410):
            status,_,_=probe(url,"GET",1024)
            if status in (404,410):warn(f"External link returned {status}: {safe_url(url)}")
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:list(pool.map(extcheck,sorted(external)))
def main():
    parser=argparse.ArgumentParser();parser.add_argument("--live",action="store_true");parser.add_argument("--report",required=True);args=parser.parse_args()
    try:
        ext=check_local()
        if args.live:check_live(ext)
    except Exception as e:error(f"Health check crashed: {type(e).__name__}: {e}")
    report=["Roy Taro website — automated health report","","Problems: "+str(len(errors)),"Warnings: "+str(len(warnings)),"","## Problems",*(["- "+s for s in sorted(errors)] or ["None"]),"","## Warnings",*(["- "+s for s in sorted(warnings)] or ["None"]),"","## Metrics",*["- "+k+": "+str(v) for k,v in stats.items()]]
    body="\n".join(report)+"\n";Path(args.report).write_text(body,encoding="utf-8");print(body)
    return 1 if errors or warnings else 0
if __name__=="__main__":sys.exit(main())
