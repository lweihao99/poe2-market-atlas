import json
import unittest
from item_database import directory_rows, directories

class database_tests(unittest.TestCase):
    def test_only_safe_category_routes(self):
        source='<a href="/us/Gloves_str#ModifiersCalc">Gloves</a><a href="/us/../account#ModifiersCalc">invalid</a>'
        self.assertEqual(directories(source),['Gloves_str'])

    def test_name_and_base_are_not_confused(self):
        card='<div class="flex-grow-1 ms-2"><div><a class="UniqueItem" href="/us/Example"><span class="uniqueName">Example</span> <span class="uniqueTypeLine">Steel Sword</span></a></div><div>One Hand Swords</div><div class="requirements">Requires: Level 10, 11 Str, 15 Dex</div><div class="explicitMod"><span>10%</span> more</div></div></div>'
        row=directory_rows(card,card.replace('/us/','/cn/').replace('>Example<','>示例<'),'Unique_item')[0]
        self.assertEqual((row['base'],row['zh'],row['level'],row['str'],row['dex']),('Steel Sword','示例',10,11,15))
        self.assertEqual(row['lines'],['10% more'])

    def test_mod_pairing_requires_numeric_and_family_agreement(self):
        def page(rows):
            return 'new ModsView('+json.dumps({'gen':{'1':'Prefix'},'normal':rows})+')'
        mod={'Name':'Flat','Level':'6','ModGenerationTypeID':'1','str':'Add 4','ModFamilyList':['Damage']}
        local=dict(mod,Name='数值',str='增加 4')
        row=directory_rows(page([mod]),page([local]),'Wands')[0]
        self.assertEqual((row['side'],row['ilvl'],row['cn']),('Prefix',6,['增加 4']))
        for wrong in [[dict(local,Level='2')],[dict(local,str='增加 3')],[local,local]]:
            self.assertNotIn('cn',directory_rows(page([mod]),page(wrong),'Wands')[0])

class tooltip_tests(unittest.TestCase):
    def test_links_keep_translated_order_and_separate_mutations(self):
        from item_database import match_popup_names, resolve_popups
        title='<div class="flex-grow-1 ms-2"><div><a href="/us/One"><span class="uniqueName">One</span><span class="uniqueTypeLine">Helmet</span></a></div>'
        skill='<div class="implicitMod"><a class="gemitem" href="/us/Arc">Arc</a></div>'
        term='<div class="explicitMod"><span class="KeywordPopups" data-hover="?s=test">Rage</span></div>'
        extra='<div class="flex-grow-1 ms-2"><a href="One">One</a><div class="mutatedMods"><div class="poe2 mutatedMod"><div>Extra effect</div></div></div>'
        page=title+skill+term+'</div></div>'+extra
        local=title+term.replace('Rage','愤怒')+skill+'</div></div>'+extra
        rows=directory_rows(page,local,'Unique_item')
        self.assertEqual(len(rows),1)
        self.assertEqual(rows[0]['refs'],[['@Arc'],['Rage']])
        self.assertEqual(rows[0]['cn_refs'],[['愤怒'],['@Arc']])
        self.assertEqual(rows[0]['mutations']['lines'],['Extra effect'])
        resolve_popups(rows+[dict(kind='keyword',name='Rage',slug='Rage')],match_popup_names(page,local))
        self.assertEqual(rows[0]['popup_ids'],{'愤怒':'Rage'})
        self.assertNotIn('?s=test',json.dumps(rows))


class supplemental_tests(unittest.TestCase):
    def setUp(self):
        import tempfile
        from pathlib import Path
        from unittest.mock import Mock
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.folder=Path(self.temp.name)
        self.stop=Mock()
        self.stop.wait.return_value=False
        self.path=self.folder/'effect-sources.json'
        self.row=dict(kind='unique',name='Future Ring',base='Ring',lines=['New Power'])
        self.page=dict(ns=0,title='Future Ring',revisions=[dict(revid=99,slots=dict(main=dict(content=(
            '|name = Future Ring\n|rarity_id = unique\n|base_item = Ring\n|explicit1 = NewPower1\n'
            '==Mechanics==\n{{c|mod|New Power}}: This effect grants [[Rage]] when you attack.\n==History==\nObsolete.'))))])
        self.now=2000000

    def sync(self):
        import effect_sources as es
        es.save_cache(self.path,dict(mods={'NewPower1':['New Power']},pob_at=self.now))
        def fetch(url,limit):
            self.assertIn('titles=Future+Ring',url)
            return json.dumps(dict(query=dict(pages=[self.page])))
        self.assertEqual(es.refresh_sources(self.folder,[self.row],self.stop,self.now,fetch,'1.0'),0)

    def test_future_stat_matches_only_exact_base_and_id_and_ignores_legacy_section(self):
        import effect_sources as es
        self.sync()
        wrong_base=dict(self.row,base='Amulet')
        wrong_stat=dict(self.row,lines=['Old Power'])
        es.enrich_effects(self.folder,[self.row,wrong_base,wrong_stat],self.now)
        self.assertEqual(self.row['mechanics'][0]['body'],'This effect grants Rage when you attack.')
        self.assertFalse(self.row['mechanics'][0]['translated'])
        for row in (wrong_base,wrong_stat):self.assertNotIn('mechanics',row)
        self.assertIsNone(es.parse_page(self.page,{'other ring'}))

    def test_offline_retry_and_season_invalidation(self):
        import effect_sources as es
        self.sync()
        def offline(url,limit):raise OSError()
        self.assertGreater(es.refresh_sources(self.folder,[self.row],self.stop,self.now+es.day,offline,'1.0'),0)
        fresh=dict(self.row)
        es.enrich_effects(self.folder,[fresh],self.now+es.day)
        self.assertEqual(fresh['wiki_rev'],99)
        es.enrich_effects(self.folder,[self.row],self.now+es.max_age)
        self.assertNotIn('mechanics',self.row)
        es.refresh_sources(self.folder,[self.row],self.stop,self.now+es.day,offline,'1.1')
        self.assertFalse(es.read_cache(self.path)['pages'])

    def test_inert_pob_and_changed_explanation(self):
        import effect_sources as es
        source='["UniqueDivineFlight1"] = { affix = "", "Divine Flight", statOrder = {} }\nerror("do not run")'
        mods=es.parse_pob(source)
        self.assertEqual(mods,{'UniqueDivineFlight1':['Divine Flight']})
        row=dict(lines=['Divine Flight'])
        page=dict(ids=list(mods),body='Divine Flight: This modifier now has different effects.')
        notes,_=es.extract_notes(row,page,mods)
        self.assertFalse(notes[0]['translated'])
        page['body']='Divine Flight: TBA.'
        self.assertFalse(es.extract_notes(row,page,mods)[0])
        page['body']='Divine Flight: This modifier causes the wearer to visually float. It does not have any other functional effects.'
        self.assertEqual(es.extract_notes(row,page,mods)[0][0]['zh'],'神圣斗魄')

    def test_release_update_bypasses_daily_cache(self):
        import item_database as db
        from unittest.mock import patch
        state=dict(schema=db.schema,revision=db.index_revision,at=self.now,oldest=self.now*1000,
                   effects=dict(checked=self.now*1000),release='1.0')
        (self.folder/'published.json').write_text(json.dumps(state))
        with patch.object(db,'download',return_value='PoE2DB >Release <small>1.0</small>'):
            self.assertEqual(db.refresh_database(self.folder,None,self.stop,self.now),'cached')
        self.stop.wait.return_value=True
        with patch.object(db,'download',return_value='PoE2DB >Release <small>1.1</small>'):
            with self.assertRaises(InterruptedError):db.refresh_database(self.folder,None,self.stop,self.now)

class wiki_detail_tests(unittest.TestCase):
    def test_only_clean_active_paragraphs_and_same_base(self):
        import wiki_details as w
        page=dict(title='One',base='Ring',checked=5,body="""{{main|Rage}}
The owner gains [[Rage]] when hit.
{| class="wikitable"
| old text
|}
Unconfirmed modifier.{{confirm}}
[[File:X|thumb|bad]]
A line with <script>bad()</script> tags.
Legacy modifiers
This old effect no longer works.""")
        self.assertEqual(w.paragraphs(page,{}),['The owner gains Rage when hit.'])
        cache=dict(pages={'one':page},pob_at=5)
        rows=[dict(kind='unique',name='One',base='Ring'),dict(kind='unique',name='One',base='Bow')]
        self.assertEqual(len(list(w.candidates(cache,rows,6))),1)
        self.assertEqual(list(w.candidates(cache,rows,5+w.max_age)),[])

    def test_translation_numbers_and_negation_cannot_drift(self):
        import wiki_details as w
        line='You cannot recover 10% of Mana for 5 seconds.'
        self.assertTrue(w.usable(line,'5 秒内无法恢复 10% 的魔力。'))
        for zh in ('5 秒内无法恢复 100% 的魔力。','5 秒内恢复 10% 的魔力。','<script>','???'):
            self.assertFalse(w.usable(line,zh))
        self.assertNotEqual(w.translation_key(line),w.translation_key(line+' More.'))

    def test_cached_translation_and_changed_source(self):
        from pathlib import Path
        import tempfile,wiki_details as w
        with tempfile.TemporaryDirectory() as tmp:
            folder=Path(tmp)
            line='Hits always grant 5 Rage.'
            row=dict(kind='unique',name='One',base='Ring')
            page=dict(title='One',base='Ring',checked=5,rev=111,body=line)
            w.save_cache(folder/'wiki-zh.json',{w.translation_key(line):'击中必定获得 5 点怒火。'})
            for body,expected in [(line,'machine'),(line.replace('5','15'),'original')]:
                w.save_cache(folder/'effect-sources.json',dict(pages={'one':dict(page,body=body)},pob_at=5))
                item=dict(row)
                w.enrich_wiki(folder,[item],6)
                self.assertEqual(item['wiki_details'][0]['source'],expected)
                self.assertEqual(item['wiki_details'][0]['en'],body)

    def test_popup_allowlist_and_card_scope(self):
        import wiki_details as w
        url='https://cdn.poe2db.tw/cache2/cn/Poe_Data_KeywordPopups_hover/'+'2'*64
        card='<div class="flex-grow-1 ms-2"><a href="/cn/One">One</a><span data-hover="'+url+'">别名</span>'
        self.assertEqual(list(w.popup_links(card)),[('One',url,'别名')])
        self.assertEqual(list(w.popup_links(card.replace('cdn.poe2db.tw','untrusted.example'))),[])
