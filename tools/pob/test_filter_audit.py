from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from filter_audit import audit_and_repair,inspect_filter
from filter_sync import commit_filter_batch
from filter_audio import apply_sounds


class FilterAudit(unittest.TestCase):
    def test_public_reference_only_exact_names_and_alert_types(self):
        from filter_sync import public_reference
        known=' '.join('"Known %d"'%i for i in range(1100))
        books=[f'# VERSION: 1.2.3\n# TYPE: {level}\nHide\n BaseType == {known}\n'
               'Show\n BaseType == "New" # "Secret"\n PlayAlertSound 6 300\n'
               'Show\n Rarity Unique\n BaseType == "Coat"\n MinimapIcon 0 Red Star\n'
               'Show\n BaseType == "Stack"\n StackSize >= 10\n PlayAlertSound 6 300\n'
               'Show\n BaseType "Inexact"\n PlayAlertSound 6 300\n'
               for level in ('0-SOFT','4-VERY-STRICT','6-UBER-PLUS-STRICT')]
        data=public_reference(books,123)
        self.assertEqual(data['checked'],123000)
        self.assertEqual(len(data['names']),1103)
        self.assertEqual([data['names'][key] for key in ('New','Coat','Stack')],['111','222','000'])
        with self.assertRaises(ValueError):public_reference(books[:-1],123)
        with self.assertRaises(ValueError):public_reference([books[0].replace('1.2.3','2'),*books[1:]],123)

    def setUp(self):
        self.payload=dict(divine_price=200,thresholds=[100,10,1],audit_rows=[
            ['Chaos Orb','Currency','',0,10,10,1000],
            ['Silver Charm','UniqueCharms','Unique',0,2,2,1],
            ['Tribal Bow','Base','Normal',0,60,60,1,82,82]])
        self.text=('# Atlas PoE2 economy highlights v1\nShow\n    BaseType == "Chaos Orb"\n    StackSize >= 1000\n    PlayAlertSound 9 300\n'
                   'Show\n    BaseType == "Silver Charm"\n    Rarity Unique\n    PlayAlertSound 6 300\n'
                   'Hide\n    BaseType == "Tribal Bow" "Chaos Orb"\n')
    def test_correct_hidden_stack_and_false_bell_then_replay(self):
        text,report=audit_and_repair(self.text,self.payload,Path('.'),False)
        self.assertGreater(report['hidden'],0)
        self.assertEqual(report['alerts'],1)
        self.assertIn('StackSize >= 20\n    StackSize <= 99',text)
        self.assertIn('ItemLevel >= 82\n    ItemLevel <= 82',text)
        self.assertIn('Rarity Unique\n    Corrupted False',text)
        self.assertFalse(inspect_filter(text,self.payload,Path('.'),False)[0])
        self.assertEqual(audit_and_repair(text,self.payload,Path('.'),False)[0],text)
    def test_native_sound_and_manual_voice(self):
        header='# Atlas PoE2 economy highlights v1\nShow\n    BaseType == "Divine Orb"\n'
        text=header+'    PlayAlertSound 6 300\n    DisableDropSound True\n'
        with tempfile.TemporaryDirectory() as tmp:
            folder=Path(tmp)
            (folder/'音效').mkdir()
            (folder/'音效'/'神圣石.mp3').write_bytes(b'voice')
            self.assertIn('PlayAlertSound 6 300',apply_sounds(text,folder))
            custom={'Divine Orb':('a'*64,125)}
            self.assertIn('Atlas_',apply_sounds(text,folder,custom))
            self.assertIn('PlayAlertSound 6 300',apply_sounds(text.replace('Show\n','Show\n    StackSize >= 2\n'),folder,custom))
    def test_new_unknown_drop_and_louder_divine_contrast(self):
        from filter_audio import install_value_tones
        from filter_sync import validate_overlay
        with tempfile.TemporaryDirectory() as tmp:
            folder=Path(tmp)
            install_value_tones(folder)
            text='# Atlas PoE2 economy highlights v1\n'
            for name,band in [('Expensive','6 300'),('Very Expensive','10 300'),('Ordinary','5 200')]:
                text+=f'Show\n    BaseType == "{name}"\n    PlayAlertSound {band}\n    DisableDropSound True\n\n'
            validate_overlay(text)
            audio=apply_sounds(text,folder)
            self.assertIn('PlayAlertSound 6 300',audio)
            self.assertIn('atlas-double-v1.mp3" 300',audio)
            self.assertIn('atlas-wood-v1.mp3" 200',audio)
            payload=dict(divine_price=200,thresholds=[100,10,1],audit_rows=[['New Gem','Reference','',0,0,0,1]])
            fixed,report=audit_and_repair(audio+'Hide\n    BaseType == "New Gem"\n',payload,folder,True)
            self.assertEqual(report['hidden'],1)
            self.assertFalse(inspect_filter(fixed,payload,folder,True)[0])
            self.assertEqual(fixed.count('PlayAlertSound 6 300'),1)

    def test_partial_install_rolls_back(self):
        with tempfile.TemporaryDirectory() as tmp:
            paths=[Path(tmp)/f'L{i}.filter' for i in range(1,7)]
            for path in paths:path.write_bytes(b'previous')
            original=Path.replace
            def reject_last(source,target):
                if target==paths[-1]:raise OSError('injected I/O error')
                return original(source,target)
            with patch.object(Path,'replace',reject_last),self.assertRaises(OSError):
                commit_filter_batch([(path,b'previous',b'new') for path in paths])
            self.assertTrue(all(path.read_bytes()==b'previous' for path in paths))
            self.assertEqual(len(list(Path(tmp).iterdir())),6)
    def test_preserve_manual_edits(self):
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'L5.filter'
            path.write_bytes(b'manual edit')
            with self.assertRaises(ValueError):commit_filter_batch([(path,b'previous',b'new')])
            self.assertEqual(path.read_bytes(),b'manual edit')
