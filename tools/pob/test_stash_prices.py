import time
import unittest

from atlas_overlay import parse_copy


class StashPrices(unittest.TestCase):
    def setUp(self):
        self.cache = {
            'divine': 200, 'fetched': {'Currency': time.time()},
            'rows': {'chaosorb': [['Chaos Orb', '', 5, False, 200, 'Currency']]}
        }

    def test_corrupted_unique_needs_matching_base_and_version(self):
        cache=self.cache
        cache['fetched']['UniqueJewels']=time.time()
        row=['The Adorned','Diamond',60,False,200,'UniqueJewels','']
        cache['corrupted']={'theadorned':[row]}
        header='Rarity: Unique\nThe Adorned\nDiamond\n--------\n'
        self.assertIsNone(parse_copy(header,cache)[0])
        text=header+'Corrupted'
        self.assertIn('60 ex · 已腐化',parse_copy(text,cache)[0][0])
        self.assertEqual(parse_copy(text.replace('Diamond','Ruby'),cache)[1],'base')
        ambiguous=parse_copy(text.replace('The Adorned\n',''),cache)
        self.assertIsNone(ambiguous[0])
        self.assertIn('请鉴定',ambiguous[2])
        cache['fetched']['UniqueJewels']-=7300
        self.assertEqual(parse_copy(text,cache)[1],'stale')

    def test_currency_ocr_rejects_ambiguous_edits(self):
        from overlay_prices import identify
        for label in ('Chaps Orb','Chao Orb','Chaoss Orb'):
            self.assertIn('请核名',identify(label,self.cache)[0])
        other=dict(rows=dict(self.cache['rows'],chantorb=[['Chant Orb','',3,False,200,'Currency']]),divine=200)
        self.assertIsNone(identify('Chant Orbs',other,exact=True))
        self.assertIsNone(identify('Chaot Orb',other))

    def test_supplemental_prices(self):
        from overlay_prices import market_references,identify
        now=time.time()
        import datetime
        stamp=datetime.datetime.fromtimestamp(now-3600,datetime.timezone.utc).isoformat()
        market=dict(snapshot_time=stamp,total_listings=11,median_estimated_exalted=5)
        def read_public(path):
            if path=='/currency':return dict(league_name='A',league_id=17)
            self.assertIn('league_id=17',path)
            if path.endswith('Maps'):return [dict(base_name='Djinn Barya',root_category='Maps',market=market)]
            return [dict(base_name='Lavish Wombgift',root_category='Wombgift',market=market)]
        self.assertFalse(market_references('B',read_public,now))
        self.assertFalse(market_references('A',read_public,now+7*86400))
        self.cache['references']=market_references('A',read_public,now)
        text='Rarity: Currency\nLavish Wombgift'
        self.assertEqual(parse_copy(text,self.cache)[1],'reference')
        self.assertIn('混合等级',identify('Djinn Barya',self.cache)[0])
        self.assertIsNone(identify('Barya',self.cache))
        self.cache['rows']['lavishwombgift']=[['Lavish Wombgift','',7,False,200,'Currency']]
        self.assertEqual(parse_copy(text,self.cache)[0][0],'7 ex')
        market['total_listings']=9
        self.assertFalse(market_references('A',read_public,now))

    def test_diamond_comparison_is_not_a_quote(self):
        self.cache['corrupted']={name:[[name,'Diamond',value,False,200,'UniqueJewels','']]
                                 for name,value in [('X',10),('Y',100)]}
        self.cache['fetched']['UniqueJewels']=time.time()+5
        text='Rarity: Unique\nDiamond\n--------\nCorrupted'
        found,reason,message=parse_copy(text,self.cache)
        self.assertIsNone(found)
        self.assertIn('10–100 ex',message)
        self.cache['fetched']['UniqueJewels']-=8000
        self.assertNotIn('10–100 ex',parse_copy(text,self.cache)[2])

    def base_book(self):
        import datetime
        from overlay_prices import index_bases
        stamp=datetime.datetime.now(datetime.timezone.utc).isoformat()
        packet={'league':'A','rows':[dict(name='Greatsword',level=level,upper=upper,stamp=time.time(),at=stamp,price=price,median=price+1,listings=32)
                                     for level,upper,price in [(75,79,20),(80,80,30),(81,81,70),(83,None,110)]]}
        self.assertTrue(index_bases(packet,'A',time.time()-60))
        self.assertFalse(index_bases(packet,'A',time.time()-600))
        self.assertFalse(index_bases(packet,'B',time.time()))
        self.assertFalse(index_bases(packet,'A',time.time()+90000))
        self.cache['bases']=index_bases(packet,'A',time.time())

    def test_white_base_copy(self):
        self.base_book()
        header='Rarity: Normal\nSuperior Greatsword\n--------\nRequirements:\nLevel: 80\n'
        for level,price in [(79,20),(80,30),(81,70),(84,110)]:
            found=parse_copy(header+'Item Level: '+str(level),self.cache)[0]
            self.assertTrue(found[0].startswith(str(price)+' EX'))
        for suffix in ['','Item Level: 82','Item Level: 80\nCorrupted','Item Level: 80\nMirrored']:
            self.assertIsNone(parse_copy(header+suffix,self.cache)[0])
        self.assertIsNone(parse_copy(header.replace('Normal','Rare')+'Item Level: 80',self.cache)[0])
        self.assertIn('70 EX',parse_copy('稀有度：普通\n宏偉巨劍\n--------\n物品等級：81',self.cache)[0][0])

    def test_alt_q_tooltip(self):
        from atlas_overlay import base_tooltip
        self.base_book()
        title=(100,50,250,74,'Greatsword')
        req=(100,100,250,120,'Level: 80')
        item=(100,140,250,160,'Item Level: 81')
        self.assertEqual(base_tooltip([title,req],self.cache),[])
        self.assertIn('70 EX',base_tooltip([title,req,item],self.cache)[0][4])
        self.assertIn('30 EX',base_tooltip([title,(60,120,160,140,'物品等级：'),(165,120,190,140,'80')],self.cache)[0][4])
        self.assertFalse(base_tooltip([title,item,(100,175,250,195,'Item Level: 79')],self.cache))
        self.assertFalse(base_tooltip([title,item,(100,25,250,45,'Unique Name')],self.cache))

    def quote(self, size):
        return parse_copy('Item Class: Stackable Currency\r\nRarity: Currency\r\n'
                          'Chaos Orb\r\n--------\r\nStack Size: '+size, self.cache)

    def test_season_currency(self):
        from overlay_prices import categories,clean
        self.assertIn('Forgemarks',categories)
        for name in ['Undying Hide','Crimson Leather','Bloodvial of Eldra','Bloodvial of Rithva']:
            self.cache['rows'][clean(name)]=[[name,'',12,False,200,'Forgemarks']]
            result=parse_copy('Rarity: Currency\n'+name+'\n--------\nStack Size: 3/10',self.cache)
            self.assertEqual(result[0][0],'12 ex × 3 ≈ 36 ex')
    def test_bulk_stash(self):
        for size in ['1,200/20', '1200/5000', '1\u202f200/20', '1200']:
            self.assertEqual(self.quote(size)[0][0], '5 ex × 1200 ≈ 30 div')

    def test_bad_quantity_keeps_unit_price(self):
        self.assertIn('单价 5 ex', self.quote('?/20')[0][0])

    def test_stale_price(self):
        self.cache['fetched']['Currency'] -= 7301
        self.assertEqual(self.quote('2/20')[1], 'stale')

    def test_six_digit_stack(self):
        self.assertIn('× 100000', self.quote('100,000/20')[0][0])

    def test_exact_copy_never_guesses_ocr(self):
        self.assertEqual(parse_copy('Rarity: Currency\nChaos 0rb', self.cache)[1], 'missing')

    def test_tablet_rarity(self):
        self.cache['rows']['ritualtablet'] = [
            ['Ritual Tablet', 'Ritual Tablet', price, False, 200, 'PrecursorTablets', rarity]
            for price, rarity in [(3, 'Rare'), (8, 'Magic')]
        ]
        rare = parse_copy('Rarity: Rare\nSome Name\nRitual Tablet', self.cache)
        magic = parse_copy('Rarity: Magic\nRich Ritual Tablet of Luck', self.cache)
        self.assertTrue(rare[0][0].startswith('3 ex'))
        self.assertTrue(magic[0][0].startswith('8 ex'))
        self.assertEqual(parse_copy('Rarity: Normal\nRitual Tablet', self.cache)[1], 'variant')

    def test_unique_base(self):
        self.cache['rows']['widowhail'] = [
            ['Widowhail', 'Crude Bow', 2, False, 200, 'UniqueWeapons', ''],
            ['Widowhail', 'Runeforged Crude Bow', 88, False, 200, 'UniqueWeapons', '']
        ]
        header = 'Rarity: Unique\nWidowhail\n'
        self.assertTrue(parse_copy(header+'Crude Bow', self.cache)[0][0].startswith('2 ex'))
        self.assertEqual(parse_copy(header+'Missing Bow', self.cache)[1], 'base')

    def test_no_guess_for_random_equipment_or_unknown_item(self):
        for rarity in ('Rare','Magic'):
            details={}
            result=parse_copy('Rarity: '+rarity+'\nChaos Orb\nIron Ring',self.cache,details)
            self.assertEqual(result,(None,'ignored',''))
            self.assertEqual(details,{})
        self.assertEqual(parse_copy('Rarity: Currency\nUnknown Token', self.cache)[1], 'missing')

    def test_warning_is_not_a_name(self):
        details={}
        header='Item Class: Stackable Currency\nRarity: Currency\nYou cannot use this item. Its stats will be ignored\n--------\n'
        result=parse_copy(header+'Chaos Orb\n--------\nStack Size: 2/20',self.cache,details)
        self.assertEqual(details['name'],'Chaos Orb')
        self.assertEqual(result[0][0],'5 ex × 2 ≈ 10 ex')

    def test_refresh_interval(self):
        from atlas_overlay import refresh_ticks
        complete={'coverage':24,'expected':24,'base_count':800}
        self.assertEqual(refresh_ticks(complete),360)
        for changes in ({'coverage':23},{'retained':['Currency']},{'base_count':0}):
            self.assertEqual(refresh_ticks({**complete,**changes}),30)

    def test_local_history(self):
        import companion
        import tempfile
        from pathlib import Path
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as folder, patch.object(companion,'state_dir',Path(folder)):
            details={}
            _,reason,_=parse_copy('Rarity: Unique\nUnknown\nRing\n--------\nPrivate note',self.cache,details)
            for league in ('A','B','A'):
                companion.record_lookup(details,reason,league)
            companion.record_lookup(details,'matched','A')
            path=Path(folder)/'unpriced.json'
            rows=companion.read_data(path)['rows']
            self.assertEqual(len(rows),2)
            self.assertEqual(rows[0]['count'],2)
            self.assertTrue(rows[0]['resolved'])
            self.assertFalse(rows[1]['resolved'])
            self.assertNotIn('Private note',path.read_text())

    def test_localized_unique_uses_exact_variant_and_corruption(self):
        from overlay_prices import localize
        cache=self.cache
        cache['rows']['one']=[['One','Runeforged Shield',500,False,200,'UniqueArmours'],['One','Shield',20,False,200,'UniqueArmours']]
        cache['corrupted']={'one':[['One','Shield',60,False,200,'UniqueArmours']]}
        cache['fetched']['UniqueArmours']=time.time()
        localize(cache,[['One','Shield','第一件','盾牌']])
        text='物品種類: 盾牌\n稀有度: 傳奇\n第一件\n盾牌\n--------\n'
        self.assertIn('20 ex',parse_copy(text,cache)[0][0])
        self.assertIn('60 ex',parse_copy(text+'已污染',cache)[0][0])
        self.assertEqual(parse_copy(text.replace('盾牌','其他盾牌'),cache)[1],'base')
        self.assertIsNone(parse_copy(text.replace('第一件\n盾牌','第一件'),cache)[0])

    def test_prevent_alias_collisions(self):
        from overlay_prices import localize
        localize(self.cache,[['Chaos Orb','','同名',''],['Divine Orb','','同名','']])
        self.assertNotIn('同名',self.cache['rows'])

    def test_chinese_stacks_and_ocr(self):
        from overlay_prices import localize
        from atlas_overlay import locate
        localize(self.cache,[['Chaos Orb','','測試石','']])
        self.assertIn('25 ex',parse_copy('稀有度: 通貨\n測試石\n--------\n堆疊數量：5／10',self.cache)[0][0])
        def engine(image,use_cls):
            return [([(0,0),(50,20)],'測試石',.99),([(0,25),(50,45)],'堆疊數量：5／10',.99)],None
        self.assertIn('25 ex',locate(engine,None,(0,0),self.cache)[0][4])

    def test_base_missing_level_and_exceptional_do_not_get_exact_prices(self):
        self.cache['bases']={'Hood':[dict(name='Hood',zh='測試兜',stamp=time.time(),level=81,upper=81,price=220,median=250,listings=11)]}
        text='物品種類: 头盔\n稀有度: 中\n測試兜\n--------\n物品等級: 82'
        price,reason,message=parse_copy(text,self.cache)
        self.assertIsNone(price)
        self.assertIn('仅参考 iLv 81',message)
        self.assertNotIn('仅参考',parse_copy(text.replace('82','85'),self.cache)[2])
        exact=parse_copy(text.replace('82','81'),self.cache)
        self.assertEqual(exact[1],'matched')
        self.assertIn('1.1 div',exact[0][0])
        self.assertEqual(parse_copy(text.replace('82','81').replace('測試兜','卓越 測試兜'),self.cache)[1],'reference')
        self.assertIsNone(parse_copy(text+'\n已污染',self.cache)[0])

    def test_recheck_does_not_resolve_historic_failure(self):
        from companion import recheck_quotes
        self.cache.update(league='Here',time=time.time())
        self.cache['rows']['ring']=[['Ring','Ruby Ring',25,False,200,'UniqueAccessories']]
        data=[dict(league=season,name='Ring',base='Ruby Ring',rarity='unique',resolved=0) for season in ('Here','Old')]
        recheck_quotes(data,self.cache)
        self.assertIn('25 ex',data[0]['retry_price'])
        self.assertFalse(data[0]['resolved'])
        self.assertNotIn('retry_price',data[1])
