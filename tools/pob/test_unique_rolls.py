import datetime
import json
import tempfile
import time
import unittest
from pathlib import Path

from overlay_effects import make_book,effect_reader
from unique_market import collect,market_name,refresh_market
from unique_rolls import analyze,templates

def item(lines,cn=None,tw=None):
    return {'rolls':templates(dict(lines=lines,cn=cn or []),tw or [])}

def score(entry,body,corrupt=False):
    return analyze(entry,'Rarity: Unique\nA\nB\n--------\n'+body,corrupt,[])

def sample(now):
    segments=[]
    for key,lo,hi,hits,other in [('low',20,22,10,35),('mid',22,28,20,45),('high',28,30,70,20)]:
        segments.append(dict(key=key,status='ok',range_min=lo,range_max=hi,range_min_inclusive=key!='mid',range_max_inclusive=key!='mid',
                             expensive=dict(listings=hits,listings_capped=False),below_p90=dict(listings=other,listings_capped=False),
                             snapshot_time=now))
    feature=dict(text='#% increased bonuses gained from left Equipped Ring',min=20,max=30,feature_type='roll_band',
                 mapping_status='mapped',status='ok',trade_stat_type='explicit',segments=segments)
    return dict(unique=dict(id=14,unique_name='Ingenuity',base_type='Utility Belt'),league=dict(name='League',id=4),
                market_context=dict(snapshot_time=now),affixes=dict(items=[feature]))

class roll_tests(unittest.TestCase):
    def setUp(self):
        self.now=int(time.time())-1
        self.data=sample(datetime.datetime.fromtimestamp(self.now,datetime.timezone.utc).isoformat())
        self.row=self.data['unique']
        self.entry=item(['(20—30)% increased bonuses gained from left Equipped Ring',
                         '(20—30)% increased bonuses gained from right Equipped Ring'])
        self.both='30% increased bonuses gained from left Equipped Ring\n28% increased bonuses gained from right Equipped Ring'

    def test_exact_formats(self):
        entry=item(['Adds (8—12) to (14—20) Physical Damage','(10—15)% increased Attack Speed'],
                   ['攻击速度提高 (10—15)%','附加 (8—12) - (14—20) 物理伤害'],
                   ['附加(8—12)至(14—20)物理傷害','增加(10—15)%攻擊速度'])
        for body in ['附加 12 至 20 物理傷害\n增加14%攻擊速度','攻击速度提高 14%\n附加 12 - 20 物理伤害',
                     'Adds 12 to 20 Physical Damage\r\n14(10-15)% increased Attack Speed']:
            result,pages=score(entry,body)
            self.assertIn('物理输出双高',result)
            self.assertIn('高档 80%',pages[0][1])
        self.assertNotIn('满值',score(entry,'Adds 12 to 14 Physical Damage')[0])
        self.assertIsNone(score(entry,'15% increased Attack Speed (rune)\nAdds 12 to 20 Physical Damage to spells'))

    def test_negative_reversed_decimal_and_unknown(self):
        entry=item(['(-10—-5)% to all Maximum Elemental Resistances','Life Flasks gain (0.3—0.5) charges per Second',
                    'Skills have (-2—-1) seconds to Cooldown','(30—20)% unknown','30% increased Movement Speed'])
        for body in ['-5% to all Maximum Elemental Resistances','Life Flasks gain 0.5 charges per Second',
                     'Skills have -2 seconds to Cooldown']:
            self.assertIn('满值',score(entry,body)[0])
        self.assertIn('区间位置',score(entry,'30% unknown')[1][0][1])
        self.assertIn('暂不评级',score(entry,'Skills have -3 seconds to Cooldown')[0])
        self.assertIsNone(score(entry,'30% increased Movement Speed'))

    def test_duplicate_and_ambiguous(self):
        entry=item(['+(5—7) to all Attributes','+(50—100) to all Attributes'])
        result,pages=score(entry,'+7 to all Attributes (implicit)\n+55 to all Attributes')
        self.assertIn('满值',result)
        self.assertIn('低档',pages[0][1])
        entry=item(['(6—15)% increased Rarity of Items found','(25—-25)% reduced Rarity of Items found'])
        self.assertIsNone(score(entry,'12% increased Rarity of Items found'))
        self.assertIn('稀有度增益 23%',score(entry,'23% increased Rarity of Items found')[0])

    def test_split_markets(self):
        def read():return collect(self.data,self.row,'League',4,self.now)
        signals=read()
        self.assertEqual(len(signals),1)
        raw='A\n--------\n'+self.both
        result,pages=analyze(self.entry,raw,False,signals)
        self.assertIn('双戒增幅',result)
        self.assertIn('★',result)
        self.assertIn('70/100',pages[1][1])
        self.assertNotIn('★',analyze(self.entry,raw,True,signals)[0])
        self.assertNotIn('双高',analyze(self.entry,raw,True,signals)[0])
        self.assertIn('未达',analyze(self.entry,raw.replace('30%','21%'),False,signals)[1][1][1])
        self.assertFalse(collect(self.data,self.row,'Other',4,self.now))
        self.assertFalse(collect(self.data,dict(self.row,base_type='Other'), 'League',4,self.now))
        self.assertFalse(collect(self.data,self.row,'League',4,self.now+8*86400))
        feature=self.data['affixes']['items'][0]
        feature['segments'][0]['below_p90']['listings_capped']=True
        self.assertFalse(read())
        feature['segments'][0]['below_p90']['listings_capped']=False
        feature['segments'][2]['expensive']['listings']=3
        self.assertFalse(read())
        feature['segments'][2]['expensive']['listings']=70
        feature['status']='partial'
        self.assertFalse(read())

    def test_background_index_and_pagination(self):
        from threading import Event
        with tempfile.TemporaryDirectory() as root:
            folder=Path(root)/'db'
            folder.mkdir()
            path=folder/'effects.json'
            row=dict(name='Ingenuity',base='Utility Belt',kind='unique',slug='Ingenuity',
                     lines=['(20—30)% increased bonuses gained from left Equipped Ring'])
            path.write_text(json.dumps(make_book([row],{},'v','1')))
            quotes=dict(time=self.now,league='League')
            (folder.parent/'overlay-quotes.json').write_text(json.dumps(quotes))
            calls=[]
            def request(url):
                calls.append(url)
                return {'/currency':dict(league_name='League',league_id=4),'/uniques?league_id=4':[self.row],
                        '/uniques_v3/14/affixes?league_id=4&include-fallback=false':self.data}[url]
            refresh_market(folder,Event(),request)
            self.assertTrue((folder/market_name).is_file())
            reader=effect_reader(path)
            def panel(more,body=self.both,cache=quotes):
                return reader.for_copy(dict(**row,rarity='unique'),'header\n--------\n'+body,None,'brief',more,0,7,cache)
            self.assertIn('★',panel(False)[2])
            self.assertIn('原版区间',panel(True)[0])
            self.assertIn('MTM',panel(True)[0])
            self.assertIn('低档',panel(True,self.both.replace('30%','21%'))[1])
            self.assertNotIn('★',panel(False,cache=dict(quotes,league='Other'))[2])
            self.assertNotIn('★',panel(False,cache=dict(quotes,time=0))[2])
            self.assertEqual(len(calls),3)
