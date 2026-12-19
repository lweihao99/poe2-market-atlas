import json
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import patch

import overlay_prices as prices
from overlay_labels import refresh_gems
from atlas_overlay import parse_copy,locate
from companion import recheck_quotes

class lineage_prices(unittest.TestCase):
    def setUp(self):
        self.now=time.time()
        self.cache=dict(league='Current',time=self.now,divine=200,fetched={'LineageSupportGems':self.now},rows={})
        self.items=[
            ["Tacati's Ire",'塔卡提之怒','特卡蒂的憤怒',True],
            ["Lundara's Gale",'兰拉之飓风','倫達之風',False],
            ["Brutus' Brain",'布鲁特斯之脑','布魯特斯的腦',True],
            ["Oisín's Oath",'誓言','誓言',True],
        ]
        for index in (0,1,3):
            title=self.items[index][0]
            self.cache['rows'][prices.clean(title)]=[[title,'',2 if not index else 260,not index,200,'LineageSupportGems','']]
        self.install(self.items)

    def install(self,items):
        prices.index_gems(self.cache,items)
        self.cache['_gem_check']=float('inf')

    def test_copy_all_locales_and_missing_tag(self):
        for text in ['物品種類: 輔助寶石\n稀有度：寶石\n特卡蒂的憤怒','稀有度: 宝石\n塔卡提之怒',
                     'Rarity: Gem\nTacati’s Ire','物品種類: 輔助寶石\n特卡蒂的憤怒']:
            result,reason,_=parse_copy(text+'\n--------\n等級: 1',self.cache)
            self.assertEqual(reason,'matched')
            self.assertEqual(result,('2 ex · 低流动 · 血脉辅助',False,"Tacati's Ire"))
        self.assertIn('1.3 div',parse_copy('稀有度: 寶石\n倫達之風',self.cache)[0][0])
        self.assertEqual(parse_copy("Rarity: Gem\nOisin's Oath",self.cache)[0][2],"Oisín's Oath")
        self.assertEqual(self.cache['_gems']['bilingual'],3)

    def test_no_wrong_item_on_missing_ambiguous_stale_or_other_category(self):
        text='稀有度: 寶石\n布魯特斯的腦'
        self.cache['rows']['布魯特斯的腦']=[['Other','',777,False,200,'Currency']]
        self.assertIn('暂无血脉宝石报价',parse_copy(text,self.cache)[2])
        self.install(self.items+[["Other",'','布魯特斯的腦',True]])
        self.assertIn('歧义',parse_copy(text,self.cache)[2])
        self.cache['fetched']['LineageSupportGems']-=8000
        self.assertEqual(parse_copy('稀有度: 寶石\n特卡蒂的憤怒',self.cache)[1],'stale')
        self.assertIsNone(prices.identify('特卡蒂的憤怒',self.cache))

    def test_recheck_keeps_actual_copy_pending(self):
        rows=[dict(name='特卡蒂的憤怒',league=league,rarity='寶石',resolved=0) for league in ['Current','Old']]
        recheck_quotes(rows,self.cache)
        self.assertEqual(rows[0]['canonical'],"Tacati's Ire")
        self.assertIn('2 ex',rows[0]['retry_price'])
        self.assertEqual(rows[0]['resolved'],0)
        self.assertNotIn('retry_price',rows[1])

    def test_ocr_nearby_stack_does_not_multiply_gem_price(self):
        def engine(image,use_cls):
            return [([(0,0),(50,20)],'特卡蒂的憤怒',.99),([(0,25),(45,45)],'堆疊數量：5／10',.99)],None
        self.assertEqual(locate(engine,None,(0,0),self.cache)[0][4],'2 ex · 低流动 · 血脉辅助')

    def test_refresh_matches_routes_and_retains_complete_file(self):
        with tempfile.TemporaryDirectory() as home:
            folder=Path(home)
            for name in ['Support_Gems','cn-Support_Gems','tw-Support_Gems']:
                (folder/name).write_text(name)
            def cards(page,kind):
                order=range(401) if page=='Support_Gems' else reversed(range(401))
                return {(str(i),''):dict(name=page+str(i),tags='Support, Lineage') for i in order}
            with patch('overlay_labels.parse_cards',cards):refresh_gems(folder,threading.Event(),time.time())
            path=folder/'overlay-gems.json'
            old=path.read_bytes()
            self.assertEqual(json.loads(old)['items'][1],['Support_Gems1','cn-Support_Gems1','tw-Support_Gems1',True])
            with patch('overlay_labels.parse_cards',return_value={}):
                refresh_gems(folder,threading.Event(),time.time()-1)
            self.assertEqual(path.read_bytes(),old)
