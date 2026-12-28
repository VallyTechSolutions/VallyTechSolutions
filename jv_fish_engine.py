
"""
JV FISH ENGINE v1 - works like TinyFish, built by VallyTechSolutions
JV Search  : goal/query -> web results
JV Fetch   : URL -> clean text + phones, WhatsApp, emails, links
JV Agent   : goal in plain English -> search + fetch + extract leads
JV Monitor : watch a URL, detect change
API        : /search /fetch /agent /monitor /health

Run local:  python jv_fish_engine.py
Render:     Start Command: python jv_fish_engine.py  (uses $PORT)
No API key needed for v1. Add LLM later for smarter clicking/forms.
"""
import os, re, json, hashlib, urllib.request, urllib.parse
from http.server import BaseHTTPRequestHandler, HTTPServer
from html.parser import HTMLParser

UA = {"User-Agent": "Mozilla/5.0 JVFish/1.0"}

class TextExtractor(HTMLParser):
    def __init__(self):
        super().__init__(); self.parts=[]; self.links=[]; self.skip=False; self.title=""; self.in_title=False
    def handle_starttag(self, tag, attrs):
        d=dict(attrs)
        if tag in ("script","style","noscript"): self.skip=True
        if tag=="title": self.in_title=True
        if tag=="a" and d.get("href"): self.links.append(d["href"])
    def handle_endtag(self, tag):
        if tag in ("script","style","noscript"): self.skip=False
        if tag=="title": self.in_title=False
    def handle_data(self, data):
        t=data.strip()
        if not t or self.skip: return
        if self.in_title: self.title=t
        self.parts.append(t)

def http_get(url, timeout=20):
    req=urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read().decode("utf-8", errors="ignore"), r.geturl()

def clean_phone(p):
    p=re.sub(r"[^\d+]", "", p)
    if p.startswith("0") and len(p)==10: p="27"+p[1:]
    return p.lstrip("+")

def jv_fetch(url):
    """TinyFetch equivalent"""
    if not url.startswith("http"): url="https://"+url
    html, final = http_get(url)
    ex=TextExtractor(); ex.feed(html)
    text="\n".join(ex.parts)
    phones=sorted({clean_phone(p) for p in re.findall(r"(?:\+27|0)[\s\-]?\d{2}[\s\-]?\d{3}[\s\-]?\d{4}", text)})
    emails=sorted(set(re.findall(r"[\w\.-]+@[\w\.-]+\.\w+", text)))
    wa=[l for l in ex.links if "wa.me" in l or "whatsapp" in l]
    wa_numbers=sorted({clean_phone(re.search(r"wa\.me/(\d+)",l).group(1)) for l in wa if re.search(r"wa\.me/(\d+)",l)})
    return {
        "url": final, "title": ex.title,
        "text": text[:8000],
        "phones": phones, "whatsapp": wa_numbers or phones,
        "emails": emails,
        "links": list(dict.fromkeys(urllib.parse.urljoin(final,l) for l in ex.links))[:50],
        "has_website": True,
    }

def jv_search(query, limit=10):
    """TinySearch equivalent - DuckDuckGo HTML, no key"""
    url="https://html.duckduckgo.com/html/?q="+urllib.parse.quote(query)
    html,_=http_get(url)
    results=[]
    for m in re.finditer(r'class="result__a" href="([^"]+)"[^>]*>(.*?)</a>', html, re.S):
        link=urllib.parse.unquote(m.group(1))
        if "uddg=" in link: link=urllib.parse.parse_qs(urllib.parse.urlparse(link).query).get("uddg",[""])[0]
        title=re.sub("<.*?>","",m.group(2)).strip()
        if link.startswith("http"): results.append({"title":title,"url":link})
        if len(results)>=limit: break
    return {"query":query,"results":results}

def jv_agent(goal, limit=10):
    """
    TinyAgent v1 equivalent for lead jobs.
    Example goal: "find 10 hair salons in Cape Town with WhatsApp numbers"
    It searches, fetches each result, extracts contacts.
    Form-filling / login clicking = v2 with Playwright (see jv_browser.py)
    """
    search=jv_search(goal, limit=limit)
    leads=[]
    for r in search["results"]:
        try:
            page=jv_fetch(r["url"])
            leads.append({
                "name": page["title"] or r["title"],
                "url": r["url"],
                "phone": page["phones"][0] if page["phones"] else "",
                "whatsapp": page["whatsapp"][0] if page["whatsapp"] else "",
                "email": page["emails"][0] if page["emails"] else "",
                "status": "new",
            })
        except Exception as e:
            leads.append({"name":r["title"],"url":r["url"],"phone":"","whatsapp":"","email":"","status":"fetch_failed","error":str(e)[:120]})
    hot=[l for l in leads if l["whatsapp"]]
    return {"goal":goal,"total":len(leads),"hot_leads":len(hot),"leads":leads,
            "next_step":"Load hot_leads into Lead Hunter, tap Send on WhatsApp"}

_monitor={}
def jv_monitor(url):
    page=jv_fetch(url)
    h=hashlib.sha256(page["text"].encode()).hexdigest()
    changed = url in _monitor and _monitor[url]!=h
    _monitor[url]=h
    return {"url":url,"hash":h,"changed_since_last_check":changed,"title":page["title"]}

class Handler(BaseHTTPRequestHandler):
    def _send(self,obj,code=200):
        body=json.dumps(obj,indent=2).encode()
        self.send_response(code); self.send_header("Content-Type","application/json")
        self.send_header("Access-Control-Allow-Origin","*"); self.end_headers(); self.wfile.write(body)
    def do_GET(self):
        u=urllib.parse.urlparse(self.path); q=urllib.parse.parse_qs(u.query)
        get=lambda k: q.get(k,[""])[0]
        try:
            if u.path=="/health": self._send({"jv_fish":"alive","tools":["search","fetch","agent","monitor"]})
            elif u.path=="/fetch": self._send(jv_fetch(get("url")))
            elif u.path=="/search": self._send(jv_search(get("q"), int(get("limit") or 10)))
            elif u.path=="/agent": self._send(jv_agent(get("goal"), int(get("limit") or 10)))
            elif u.path=="/monitor": self._send(jv_monitor(get("url")))
            else: self._send({"error":"use /health /search?q= /fetch?url= /agent?goal= /monitor?url="},404)
        except Exception as e: self._send({"error":str(e)},500)
    def log_message(self,*a): pass

if __name__=="__main__":
    port=int(os.environ.get("PORT",8000))
    print(f"JV Fish Engine live on port {port}")
    HTTPServer(("0.0.0.0",port),Handler).serve_forever()
