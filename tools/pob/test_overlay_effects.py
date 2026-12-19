import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from overlay_effects import make_book,effect_reader,effect_panel
from atlas_overlay import parse_copy

class effect_tests(unittest.TestCase):
    def setUp(self):
        folder=tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.file=Path(folder.name)/'effects.json'
        self.row=dict(kind='unique',slug='One',name='One',zh='一号',base='Sword',zh_base='剑',
                      cn=['额外攻击','击中时获得怒火','hidden flag [1]'],mutations={'cn':['变异']},
                      mechanics=[dict(zh='测试',translated=True,body='攻击造成额外伤害。')])
        self.labels={'Unique_item-tw':[['One','Sword','壹號','劍']]}
        self.write_rows([self.row])
        self.reader=effect_reader(self.file)
        self.details=dict(rarity='unique',name='壹號',base='劍')

    def write_rows(self,rows):
        value=make_book(rows,self.labels,'v1','1.0')
        self.file.write_text(json.dumps(value),encoding='utf8')
        return value

    def test_exact_identity_all_languages(self):
        for name,base in [('One','Sword'),('一号','剑'),('壹號','劍')]:
            entry=self.reader.lookup(dict(self.details,name=name,base=base))
            self.assertEqual(entry['name'],'One')
            self.assertIn('攻击造成额外伤害',entry['sections'][0][1])
            self.assertNotIn('hidden',str(entry))
            self.assertNotIn('变异',str(entry))
        for changes in [dict(base='Runeforged Sword'),dict(name='壹'),dict(base=''),dict(rarity='rare')]:
            self.assertIsNone(self.reader.lookup(dict(self.details,**changes)))

    def test_conflicting_alias_is_not_guessed(self):
        self.write_rows([self.row,dict(self.row,slug='Other',name='Different')])
        self.assertIsNone(self.reader.lookup(dict(self.details,name='一号',base='剑')))

    def test_copy_without_price_and_f6(self):
        details={}
        raw='物品種類: 劍\n稀有度: 傳奇\n壹號\n劍\n--------\n物品等級: 84'
        result,reason,_=parse_copy(raw,None,details)
        self.assertEqual(reason,'stale')
        self.assertIn('额外伤害',self.reader.for_copy(details,raw,result,'brief',False,0,7)[1])
        self.assertIn('击中时',self.reader.for_copy(details,raw,result,'brief',True,1,7)[1])
        self.assertIn('额外伤害',self.reader.for_copy(details,raw,result,'full',True,10,7)[1])
        self.assertIsNone(self.reader.for_copy(details,raw,result,'off',False,11,7))
        self.assertIsNone(self.reader.for_copy(details,raw+'\n未鑑定',result,'brief',False,12,7))
        self.assertIsNone(self.reader.for_copy(details,raw,('20 ex',False,'Other'),'brief',False,13,7))

    def test_long_corrupted_and_translated(self):
        entry={'sections':[['Wiki 机翻','测试。'*100]]}
        brief=effect_panel(entry,True,'brief',False)
        self.assertIn('已腐化',brief[0])
        self.assertIn('机翻',brief[0])
        self.assertIn('F6',brief[0])
        self.assertTrue(brief[1].endswith('…'))
        pages=[effect_panel(entry,True,'full',False,n)[1] for n in range(2)]
        self.assertEqual(''.join(pages),entry['sections'][0][1])

    def test_refresh_and_missing_file(self):
        self.assertIsNotNone(self.reader.lookup(self.details))
        self.reader.stamp=-1
        self.write_rows([dict(self.row,mechanics=[],wiki_details=[dict(zh='新的机制',source='reviewed')])])
        self.assertIn('新的机制',str(self.reader.lookup(self.details)))
        self.file.write_text('{')
        self.assertIsNone(self.reader.lookup(self.details))
        self.file.unlink()
        self.assertIsNone(self.reader.lookup(self.details))

    def test_settings(self):
        import companion
        path=self.file.parent/'settings.json'
        with patch.object(companion,'settings_path',path):
            command=dict(action='settings',id='1',expires=1e15,seconds=4,font=11,effects='full')
            companion.execute(command,None)
            companion.execute(dict(command,id='2',effects='invalid'),None)
            self.assertEqual(companion.read_data(path)['effects'],'full')
