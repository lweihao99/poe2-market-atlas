"""Daily public drop references. Only validated item names leave this process."""
import html
import json
from pathlib import Path
import re
import time
import urllib.request

def boss_names(text,entry):
    if 'id="Drops"' not in text:return []
    section=text.split('id="Drops"',1)[1].split('<h2',1)[0]
    names=re.findall(r'item-hoverbox(?:&#95;|_)_activator">[^\n]{0,2000}?<a [^>]+>([^<]{2,90})</a>',section)
    for name in entry['names']:
        if name.startswith("Sevira's ") and name in section:names.append(name)
    names=list(dict.fromkeys(html.unescape(name) for name in names))[:90]
    return names if set(entry['names']).intersection(names) else []

def refresh_boss_sources(root,send,stop_event):
    catalog=json.loads((root/'atlas/src/lib/boss_catalog.json').read_bytes())
    marker=root/'.local-pob/runner/boss-sources.json'
    try:previous=json.loads(marker.read_bytes())
    except (ValueError,OSError):previous={}
    packet={}
    for entry in catalog:
        if stop_event.is_set():return 0
        key=entry['key']
        if not entry['names'] or 0<=time.time()-previous.get(key,0)<86400:continue
        if not entry['link'].startswith('https://www.poe2wiki.net/wiki/'):continue
        request=urllib.request.Request(entry['link'],headers={'User-Agent':'AtlasPrice/1.0'})
        try:
            with urllib.request.urlopen(request,timeout=10) as response:
                names=boss_names(response.read(1400000).decode('utf8'),entry)
            if names:packet[key]=names
        except (OSError,ValueError):pass
        if stop_event.wait(0.65):return 0
    if not packet:return 0
    accepted=send('boss-reference',{'items':packet})['accepted']
    for key in accepted:previous[key]=time.time()
    marker.write_text(json.dumps(previous),encoding='utf8')
    return len(accepted)
