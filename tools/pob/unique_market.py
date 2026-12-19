"""Public MTM cohort comparisons. No request depends on a copied item."""
import datetime
import json
import time
import urllib.request
from pathlib import Path

market_name='overlay-unique-market.json'
max_age=7*86400

def timestamp(value):
    date=datetime.datetime.fromisoformat(value)
    return (date if date.tzinfo else date.replace(tzinfo=datetime.timezone.utc)).timestamp()

def comparison(counts,band,stamp):
    (hits,total),(baseline,other)=counts
    if not (total>=20 and other>=20 and 10<=hits<=total and 5<=baseline<=other):return
    high=hits/total
    normal=baseline/other
    pooled=(hits+baseline)/(total+other)
    # Discard small differences, thin tails and unstable ratios.
    if high-normal<max(.08,3*(pooled*(1-pooled)*(1/total+1/other))**.5) or high<1.4*normal:return
    return dict(band=band,stamp=stamp,counts=counts,delta=high-normal)

def signals(feature,now):
    if feature['status']!='ok' or feature['mapping_status']!='mapped':return []
    groups=('expensive','below_p90')
    if feature['feature_type']!='roll_band' or feature['min']>=feature['max']:return []
    segments={s['key']:s for s in feature['segments']}
    bands=[segments[key] for key in ('low','mid','high')]
    if bands[0]['range_min']!=feature['min'] or bands[-1]['range_max']!=feature['max']:return []
    for first,second in zip(bands,bands[1:]):
        if first['range_max']!=second['range_min'] or first['range_max_inclusive']==second['range_min_inclusive']:return []
    # Rebuild totals from normal-range segments only. An individual capped
    # search cannot provide a comparable distribution, even with a share field.
    for s in bands:
        if s['status']!='ok' or s.get('derived') or not 0<=now-timestamp(s['snapshot_time'])<=max_age:return []
        for key in groups:
            n=s[key]['listings']
            if s[key]['listings_capped'] or type(n)!=int or n<0:return []
    stamp=min(timestamp(s['snapshot_time']) for s in bands)
    results=[]
    for s in (bands[0],bands[-1]):
        counts=[(s[key]['listings'],sum(b[key]['listings'] for b in bands)) for key in groups]
        result=comparison(counts,s['key'],stamp)
        if result:
            result.update(bounds=[s['range_min'],s['range_max']],inclusive=[s['range_min_inclusive'],s['range_max_inclusive']])
            results.append(result)
    return results

def collect(payload,row,league,league_id,now):
    if payload['league']['name']!=league or payload['league']['id']!=league_id:return
    if any(payload['unique'][key]!=row[key] for key in ('id','unique_name','base_type')):return
    context=payload.get('market_context')
    if not context or not 0<=now-timestamp(context['snapshot_time'])<=max_age:return
    result=[]
    for feature in payload['affixes']['items']:
        try:
            for signal in signals(feature,now):
                signal.update(text=feature['text'],limits=[feature['min'],feature['max']],kind=feature['trade_stat_type'])
                result.append(signal)
        except (ValueError,TypeError,KeyError,AttributeError):continue
    return result

def public_json(path):
    from runner import NoRedirect
    request=urllib.request.Request('https://api.meetthemarket.gg'+path,headers={'User-Agent':'AtlasPrice/1.0'})
    with urllib.request.build_opener(NoRedirect).open(request,timeout=6) as response:
        return json.loads(response.read(2000000))

def refresh_market(folder,stop_event,read_public=public_json):
    from effect_sources import read_cache,save_cache
    now=time.time()
    quotes=read_cache(folder.parent/'overlay-quotes.json')
    league=quotes.get('league')
    if not league or not 0<=now-quotes.get('time',0)<7200:return
    path=folder/market_name
    data=read_cache(path)
    if data.get('league')!=league:data=dict(league=league,items={},checked={})
    if now-data.get('updated',0)<3400:return
    context=read_public('/currency')
    league_id=context.get('league_id')
    if context.get('league_name')!=league or type(league_id)!=int or league_id<=0:return
    catalog=read_public(f'/uniques?league_id={league_id}')
    items=data['items']
    checked=data['checked']
    queue=[]
    for row in catalog:
        if type(row.get('id'))!=int or row.get('priority_tier')=='probably_dead':continue
        priority=row.get('priority_tier')=='top'
        last=checked.get(str(row['id']),0)
        if now-last>=(86400 if priority else 3*86400):queue.append((not priority,last,row))
    # Bound background traffic. Always work through the public catalogue,
    # regardless of stash activity or local lookup history.
    for _,_,row in sorted(queue,key=lambda task:task[:2])[:12]:
        if stop_event.wait(1):break
        key=str(row['id'])
        try:
            payload=read_public(f'/uniques_v3/{key}/affixes?league_id={league_id}&include-fallback=false')
            result=collect(payload,row,league,league_id,now)
            if result is not None:
                items[key]=dict(name=row['unique_name'],base=row['base_type'],signals=result)
            checked[key]=now
        except urllib.error.HTTPError as error:
            if error.code==429 or error.code>=500:break
            checked[key]=now
        except (OSError,ValueError,KeyError,TypeError):break
    data['updated']=now
    save_cache(path,data)

class market_reader:
    def __init__(self,folder):
        self.path=Path(folder)/market_name
        self.stamp=None
        self.data={}

    def index(self,quotes):
        now=time.time()
        if not quotes or not quotes.get('league') or not 0<=now-quotes.get('time',0)<7200:return {}
        try:
            stamp=self.path.stat().st_mtime_ns
            if stamp!=self.stamp:
                self.data=json.loads(self.path.read_bytes())
                self.stamp=stamp
            if self.data.get('league')!=quotes['league']:return {}
            result={}
            for item in self.data['items'].values():
                key=(item['name'],item['base'])
                result[key]=[] if key in result else [s for s in item['signals'] if 0<=now-s['stamp']<=max_age]
            return result
        except (OSError,ValueError,KeyError,TypeError,AttributeError):return {}

    def lookup(self,entry,quotes):
        return self.index(quotes).get((entry['name'],entry['base']),[])
