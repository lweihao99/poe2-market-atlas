import json
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch,Mock

import overlay_labels as labels
import overlay_prices as prices
from atlas_overlay import parse_copy


class market_labels(unittest.TestCase):
    def setUp(self):
        self.now=time.time()
        self.cache=dict(time=self.now,league='Test',divine=200,rows={},fetched={})
        self.cache['_gem_check']=float('inf')
        prices.index_gems(self.cache,[])

    def quote(self,name,kind,price,base='',variant=''):
        entry=[name,base,price,False,200,kind,variant]
        self.cache['rows'].setdefault(prices.clean(name),[]).append(entry)
        self.cache['fetched'][kind]=self.now

    def test_change_season_refreshes_bulk_and_keeps_good_translations_on_failure(self):
        with tempfile.TemporaryDirectory() as directory:
            folder=Path(directory)/'db'
            folder.mkdir()
            path=folder/'overlay-labels.json'
            source=folder.parent/'overlay-quotes.json'
            stop=Mock()
            stop.wait.return_value=False
            stop.is_set.return_value=False
            def mock_source(url,limit):
                lang=url.split('/')[-2]
                items={'us':['Old','New Key'],'cn':['旧物品','新钥匙'],'tw':['舊物品','新鑰匙']}[lang]
                pairs=list(enumerate(items))
                if lang=='tw':pairs.reverse()
                return ''.join(f'<a class="whiteitem NewSeasonClass" href="/{lang}/Item_{index}">{name}</a>' for index,name in pairs)
            with patch.object(labels,'pages',{'Currency_Exchange':2}),patch.object(labels,'download',side_effect=mock_source) as get:
                source.write_text(json.dumps({'league':'Current'}))
                labels.refresh_labels(folder,stop,self.now)
                labels.refresh_labels(folder,stop,self.now+60)
                self.assertEqual(get.call_count,3)
                source.write_text(json.dumps({'league':'Next'}))
                labels.refresh_labels(folder,stop,self.now+120)
                self.assertEqual(get.call_count,6)
                current=json.loads(path.read_bytes())
                self.assertIn(['New Key','','新鑰匙',''],current['groups']['Currency_Exchange-tw'])
                get.side_effect=OSError()
                source.write_text(json.dumps({'league':'Future'}))
                labels.refresh_labels(folder,stop,self.now+180)
                fallback=json.loads(path.read_bytes())
                self.assertEqual(fallback['groups'],current['groups'])
                self.assertEqual(fallback['retry'],['Currency_Exchange'])
                get.side_effect=mock_source
                labels.refresh_labels(folder,stop,self.now+3600)
                self.assertEqual(get.call_count,12)
                self.assertEqual(json.loads(path.read_bytes())['retry'],[])

    def test_uncut_gems_use_explicit_gem_level_not_item_level(self):
        title='Uncut Skill Gem (Level 8)'
        self.quote(title,'UncutGems',20)
        prices.localize(self.cache,[[title,'',name,''] for name in ['未切割的技能宝石（等级 8）','未切割的技能寶石（等級 8）']])
        for item in ['未切割的技能宝石（等级 8）','未切割技能寶石（等級 8）','未切割的技能寶石\n--------\n等級：8']:
            found=parse_copy('物品种类：技能宝石\n稀有度：宝石\n'+item+'\n--------\n物品等级：75',self.cache)[0]
            self.assertEqual(found[0],'20 ex')
        for item in ['未切割的技能宝石','未切割的技能宝石（等级 9）','未切割的技能宝石（等级 8）\n--------\n等级：9']:
            self.assertIsNone(parse_copy('稀有度：宝石\n'+item+'\n--------\n物品等级：8',self.cache)[0])

    def test_tablet_affixes_and_rarity(self):
        name='Abyss Tablet'
        for rarity,price in [('Normal',2),('Rare',8),('Magic',4)]:
            self.quote(name,'PrecursorTablets',price,name,rarity)
        prices.localize(self.cache,[[name,'','深淵碑牌','']])
        for item,price in [('中\n深淵碑牌',2),('稀有\n黃金\n深淵碑牌',8),('魔法\n燃燒的深淵碑牌',4)]:
            found=parse_copy('稀有度：'+item,self.cache)[0]
            self.assertTrue(found[0].startswith(f'{price} ex'))

    def test_same_unique_name_requires_base_and_retains_runic_tier(self):
        self.quote('One','UniqueWeapons',10,'Sword')
        self.quote('One','UniqueWeapons',40,'Runeforged Sword')
        self.quote('Two','UniqueArmours',20,'Shield')
        prices.localize(self.cache,[['One','Sword','同名','剑'],['Two','Shield','同名','盾'],
                                    ['','Runeforged Sword','','符锻剑']])
        for base,price in [('剑',10),('盾',20),('符锻剑',40)]:
            item=parse_copy('稀有度：传奇\n同名\n'+base,self.cache)[0]
            self.assertTrue(item[0].startswith(f'{price} ex'))
        self.assertIsNone(parse_copy('稀有度：传奇\n同名',self.cache)[0])

    def test_ambiguous_plain_base_does_not_use_only_available_quote(self):
        self.cache['bases']={'One':[dict(name='One',level=81,upper=81,stamp=self.now,price=10,median=12,listings=15)]}
        prices.localize(self.cache,[['','One','','重名'],['','Two','','重名']])
        found,reason,hint=parse_copy('稀有度：普通\n重名\n--------\n物品等级：81',self.cache)
        self.assertIsNone(found)
        self.assertEqual(reason,'variant')
        self.assertIn('重名',hint)

    def test_coverage_counts_variants_once_and_tolerates_clock_drift(self):
        self.quote('Key','Fragments',30)
        self.quote('Other','Fragments',40)
        self.cache['fetched']['Fragments']=self.now+35
        groups={'group-cn':[['Key','','钥匙',''],['Other','','其他','']],
                'group-tw':[['Key','','鑰匙','']]}
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/'overlay-labels.json'
            path.write_text(json.dumps({'updated':self.now,'groups':groups}))
            with patch.object(prices,'label_file',path):
                coverage=prices.label_coverage(self.cache)
                self.assertEqual((coverage['label_ready'],coverage['label_total']),(1,2))
                self.assertEqual(coverage['label_gaps'],'Fragments')
                self.cache['fetched']['Fragments']=self.now-8000
                self.assertEqual(prices.label_coverage(self.cache)['label_total'],0)
