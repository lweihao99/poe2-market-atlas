"""Relay only public normal-base statistics when the hosted fetch is unavailable."""
import concurrent.futures
import json
import re
import time
import urllib.parse
import urllib.request


def public_page(url):
    request=urllib.request.Request(url,headers={'User-Agent':'AtlasPrice/1.0'})
    with urllib.request.urlopen(request,timeout=8) as response:
        raw=response.read(5000001)
    if len(raw)>5000000:raise ValueError('Oversized public page')
    return raw.decode('utf-8-sig')


def normal_prices(html,league):
    chunks=re.findall(r'<script[^>]*>self\.__next_f\.push\((\[1,.*?\])\)</script>',html,re.S)
    stream=''.join(json.loads(chunk)[1] for chunk in chunks)
    start=stream.index('"initial":{"league"')+10
    book,_=json.JSONDecoder().raw_decode(stream,start)
    if book.get('league')!=league or book.get('windowDays')!=14:raise ValueError('Wrong league or period')
    rows=[]
    for item in book['items']:
        if item.get('baseKind')!='normal':continue
        for band,row in (item.get('bands') or {}).items():
            if not row or (row.get('listings') or 0)<10:continue
            rows.append([item['nameEn'],(item.get('names') or {}).get('zh-Hant',''),item.get('cls'),
                         item['latestDay'],band,row['listings'],row.get('p25Ex'),row.get('medianEx')])
    return book['asOfDay'],rows


def normal_82(league,now):
    import datetime
    origin='https://api.meetthemarket.gg'
    context=json.loads(public_page(origin+'/currency'))
    league_id=context.get('league_id')
    if context.get('league_name')!=league or type(league_id) is not int or league_id<1:return []
    def category_rows(category):
        rows=[]
        for item in json.loads(public_page(f'{origin}/bases?market=true&league_id={league_id}&root_category={category}')):
            market=item.get('market') or {}
            count=market.get('normal82_listings') or 0
            if count<10 or item.get('root_category')!=category:continue
            stamp=datetime.datetime.fromisoformat(market['snapshot_time'])
            if stamp.tzinfo is None:stamp=stamp.replace(tzinfo=datetime.timezone.utc)
            if -300<=now-stamp.timestamp()<86400:
                rows.append([item['base_name'],count,market.get('normal82_min_price_exalted'),stamp.isoformat()])
        return rows
    result=[]
    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        tasks=[pool.submit(category_rows,category) for category in ('Weapons','Armour','Accessories','Flasks')]
        for task in tasks:
            try:result.extend(task.result())
            except (OSError,ValueError,TypeError,KeyError):continue
    return result


def base_feed(directory,league,health):
    cache=directory/'base-relay.json'
    now=time.time()
    saved=json.loads(cache.read_bytes()) if cache.exists() else {}
    if saved.get('league')==league and now<saved.get('next',0):
        return None if saved.get('shared') else saved.get('packet')
    packet={'league':league,'checked':int(now*1000),'way':[],'n82':[]}
    if health.get('need_way'):
        try:
            url='https://www.poe2way.com/market/bases?'+urllib.parse.urlencode({'league':league})
            packet['day'],packet['way']=normal_prices(public_page(url),league)
        except (OSError,ValueError,TypeError,KeyError):pass
    if health.get('need_82'):
        try:packet['n82']=normal_82(league,now)
        except (OSError,ValueError,TypeError,KeyError):pass
    failed=(health.get('need_way') and not packet['way']) or (health.get('need_82') and not packet['n82'])
    if not packet['way'] and not packet['n82']:packet=None
    state={'league':league,'packet':packet,'next':now+(900 if failed else 9000)}
    temp=cache.with_suffix('.tmp')
    temp.write_text(json.dumps(state),encoding='utf-8')
    temp.replace(cache)
    return packet


def relay_bases(directory,payload,site_fetch):
    health=payload.get('base_health') or {}
    if not (health.get('need_way') or health.get('need_82')):return
    league=payload['league']
    packet=base_feed(directory,league,health)
    if not packet or len(json.dumps(packet,ensure_ascii=False).encode())>150000:return
    result=site_fetch('filter-download',{'league':league,'base_feed':packet,'feed_only':True})
    if result.get('base_ack')==packet['checked']:
        cache=directory/'base-relay.json'
        state=json.loads(cache.read_bytes())
        state['shared']=True
        temp=cache.with_suffix('.tmp')
        temp.write_text(json.dumps(state),encoding='utf-8')
        temp.replace(cache)
