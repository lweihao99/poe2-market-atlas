import datetime
import json
from pathlib import Path
import tempfile
import unittest
from filter_sync import file_hash,sync_filter,validate_overlay


class LevelProtection(unittest.TestCase):
    def test_preview_and_installed_tones_are_identical_and_distinct(self):
        from filter_audio import apply_sounds,check_sounds,install_value_tones
        with tempfile.TemporaryDirectory() as tmp:
            folder=Path(tmp)
            install_value_tones(folder)
            install_value_tones(folder)
            hashes=set()
            for band,tone in [('5 265','wood'),('8 280','ding'),('10 290','double'),('9 300','crown')]:
                name='Divine Orb' if tone=='ding' else 'Breachstone'
                overlay=f'# Atlas PoE2 economy highlights v1\nShow\n    BaseType == "{name}"\n    PlayAlertSound {band}\n    DisableDropSound True\n'
                audio=apply_sounds(overlay,folder)
                filename=f'atlas-{tone}-v1.mp3'
                self.assertIn(filename,audio)
                self.assertNotIn('PlayAlertSound',audio)
                self.assertEqual(len(check_sounds(audio,folder)),1)
                data=(folder/'音效'/filename).read_bytes()
                self.assertEqual(data,(Path(__file__).resolve().parents[2]/'public'/filename).read_bytes())
                hashes.add(file_hash(data))
            self.assertEqual(len(hashes),4)

    def test_lineage_names_purple_alert_and_custom_override(self):
        from filter_audio import apply_sounds
        from filter_sync import level_overlay,verify_highlights
        text=('# Atlas PoE2 economy highlights v1\n# Atlas value bands v2\n\n'
              '# Quantities 1,1,1,1,1,1\nShow\n    BaseType == "Mórrigan\'s Insight"\n'
              '    SetFontSize 45\n    PlayEffect Purple\n    MinimapIcon 0 Purple Triangle\n'
              '    PlayAlertSound 3 280\n    DisableDropSound True\n\n'
              '# Quantities 0,0,0,0,1,1\nShow\n    BaseType == "Oisín\'s Oath"\n    DisableDropSound True\n')
        payload=dict(overlay_text=text,policy_version=3,thresholds=[100,10,1])
        with tempfile.TemporaryDirectory() as tmp:
            result=level_overlay(payload,5)
            verify_highlights(result,[["Mórrigan's Insight",'',0]])
            alerts=apply_sounds(result,Path(tmp),{},{"Mórrigan's Insight"})
            self.assertIn('PlayAlertSound 3 280',alerts)
            self.assertEqual(alerts.count('PlayAlertSound'),1)
            custom=apply_sounds(result,Path(tmp),{"Mórrigan's Insight":('b'*64,200)})
            self.assertEqual(custom.count('CustomAlertSound'),1)
            self.assertEqual(custom.count('DisableDropSound True'),2)
            self.assertNotIn('PlayAlertSound',custom)
        for replacement in ['Mórrigan"\nHide','Mórrigan#','Mórrigan\\']:
            with self.assertRaises(ValueError):validate_overlay(text.replace('Mórrigan',replacement))


    def test_material_voices_and_quiet_catalysts(self):
        from filter_audio import apply_sounds
        from filter_sync import level_overlay
        text=('# Atlas PoE2 economy highlights v1\n# Atlas value bands v2\n\n'
              '# Quantities 5,5,5,5,5,6\nShow\n    StackSize >= 5\n    BaseType == "Neural Catalyst"\n'
              '    PlayAlertSound 4 230\n    DisableDropSound True\n\n'
              '# Quantities 0,0,0,0,1,1\nShow\n    BaseType == "Neural Catalyst"\n    DisableDropSound True\n')
        payload=dict(overlay_text=text,policy_version=3,thresholds=[100,10,1])
        with tempfile.TemporaryDirectory() as tmp:
            result=apply_sounds(level_overlay(payload,6),Path(tmp))
            self.assertEqual(result.count('PlayAlertSound'),1)
            self.assertIn('PlayAlertSound 4 230',result)
            self.assertIn('StackSize >= 6',result)
            self.assertEqual(result.count('DisableDropSound True'),2)
            custom=apply_sounds(result,Path(tmp),{'Neural Catalyst':('a'*64,173)})
            self.assertEqual(custom.count('CustomAlertSound'),2)
            self.assertEqual(custom.count('DisableDropSound True'),2)
            self.assertNotIn('PlayAlertSound',custom)
        with self.assertRaises(ValueError):validate_overlay(text.replace('4 230','4 301'))

    def test_charm_protection_and_divine_stack_have_distinct_alerts(self):
        from filter_audio import apply_sounds
        from filter_sync import level_overlay
        text=('# Atlas PoE2 economy highlights v1\n# Atlas value bands v2\n\n'
              '# Quantities 1,1,1,1,1,1\nShow\n    Rarity Normal Magic\n'
              '    Corrupted False\n    Mirrored False\n    Quality <= 17\n'
              '    ItemLevel >= 83\n    BaseType == "Ruby Charm"\n    DisableDropSound True\n\n')
        for size,alert in [(50,'10 290'),(10,'8 280'),(9,'5 265'),(1,'2 195')]:
            text+='# Quantities '+','.join([str(size)]*6)+'\nShow\n    BaseType == "Chaos Orb"\n    PlayAlertSound '+alert+'\n    DisableDropSound True\n\n'
        payload=dict(overlay_text=text,policy_version=3,thresholds=[100,10,1])
        for level in range(1,7):
            overlay=level_overlay(payload,level)
            custom={'Ruby Charm':('b'*64,200),'Chaos Orb':('a'*64,230)}
            audio=apply_sounds(overlay,Path('.'),custom)
            self.assertNotIn('b'*64,audio)
            self.assertEqual(audio.count('CustomAlertSound'),2)
            self.assertEqual(audio.count('PlayAlertSound 8 280'),1)
            self.assertEqual(audio.count('PlayAlertSound 10 290'),1)
            self.assertEqual(audio.count('DisableDropSound True'),5)
        for replacement in ['Quality <= 200','Quality <= 17\nHide','Rarity Magic Unique']:
            with self.assertRaises(ValueError):validate_overlay(text.replace('Quality <= 17',replacement))

    def test_patch_removes_empty_rules_without_broadening_hide(self):
        from filter_sync import compatible_rules
        rules='Hide\n    BaseType == "Retired"\n    Rarity Normal\nShow\n    BaseType == "Keep" "Retired"\n    SetFontSize 45\n'
        self.assertEqual(compatible_rules(rules,{'Retired'}),'Show\n    BaseType == "Keep"\n    SetFontSize 45\n')

    def test_patch_needs_complete_references(self):
        from filter_sync import retired_bases
        previous='BaseType == "Retired" "Keep"'
        with self.assertRaises(ValueError):retired_bases(previous,['','', ''])
        books=[f'# TYPE: {i}-TEST\nBaseType == '+' '.join(f'"Item{x}"' for x in range(1100)) for i in [0,4,6]]
        books[2]+='\nBaseType == "Keep"'
        self.assertEqual(retired_bases(previous,books),['Retired'])

    def test_stack_audio(self):
        from filter_audio import apply_sounds
        from filter_sync import level_overlay
        with tempfile.TemporaryDirectory() as directory:
            folder=Path(directory)
            (folder/'音效').mkdir()
            (folder/'音效'/'混沌石.mp3').touch()
            text='# Atlas PoE2 economy highlights v1\n\n# Quantities 2,2,2,2,2,6\nShow\n    StackSize >= 2\n    BaseType == "Chaos Orb"\n    PlayAlertSound 2 195\n    DisableDropSound True\n'
            result=level_overlay(dict(policy_version=3,thresholds=[100,10,1],overlay_text=text),6)
            self.assertIn('StackSize >= 6',result)
            self.assertIn('PlayAlertSound 2 195',apply_sounds(result,folder))
            custom=apply_sounds(result,folder,{'Chaos Orb':('a'*64,150)})
            self.assertEqual(custom.count('CustomAlertSound'),1)
            self.assertEqual(custom.count('DisableDropSound True'),1)
            self.assertNotIn('PlayAlertSound',custom)

    def test_strict_filter_keeps_high_drops_and_rejects_missing_rules(self):
        from filter_sync import level_overlay
        text='# Atlas PoE2 economy highlights v1\n\n'
        for name,price in [('Divine Orb',200),('Chaos Orb',4)]:
            text+=f'# {name} | {price} exalted\nShow\n    BaseType == "{name}"\n    SetFontSize 42\n    PlayAlertSound 2 200\n\n'
        payload=dict(overlay_text=text,policy_version=3,thresholds=[100,10,1],required_rules=[['Divine Orb','',0]])
        self.assertIn('Chaos Orb',level_overlay(payload,1))
        self.assertNotIn('Chaos Orb',level_overlay(payload,5))
        self.assertIn('Divine Orb',level_overlay(payload,6))
        payload['required_rules'].append(['Absent','',0])
        with self.assertRaises(ValueError):level_overlay(payload,6)


class FilterSyncTests(unittest.TestCase):
    def test_season_switch(self):
        from filter_sync import sync_from_site
        with tempfile.TemporaryDirectory() as temporary_directory:
            root_path=Path(temporary_directory)
            config_path=root_path/'filter-sync.json'
            config_path.write_text(json.dumps(dict(enabled=True,league='Old',target_directory=temporary_directory)))
            old_path=root_path/'Atlas_Auto_Old.filter'
            old_path.write_text('old')
            payload_data=dict(league='New',starter=True,validation='structural_only',generated_at=datetime.datetime.now(datetime.timezone.utc).isoformat(),overlay_text='# Atlas PoE2 economy highlights v1\nShow\n    BaseType == "Divine Orb"\n')
            def fetch_data(route_name,request_data):return payload_data
            result=sync_from_site(config_path,fetch_data)
            self.assertEqual(result['status'],'starter')
            new_path=root_path/result['filename']
            self.assertTrue(new_path.read_text().endswith('Show\n'))
            payload_data.update(starter=False,overlay_text=payload_data['overlay_text'].replace('Divine','Exalted'))
            self.assertEqual(sync_from_site(config_path,fetch_data)['status'],'installed')
            payload_data.update(generated_at='2020-01-01T00:00:00Z')
            self.assertEqual(sync_from_site(config_path,fetch_data)['reason'],'stale')
            self.assertIn('Exalted',new_path.read_text())
            self.assertEqual(old_path.read_text(),'old')

    def test_install_backup_and_user_edit_protection(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            root_path=Path(temporary_directory)
            base_path=root_path/'base.filter'
            base_path.write_text('#realm:poe2\nShow # precious\n    Rarity Unique\nHide\n    Rarity Normal\n',encoding='utf-8')
            config_path=root_path/'filter-sync.json'
            config_path.write_text(json.dumps({'enabled':True,'league':'Test','target_directory':str(root_path),'target_name':'Atlas_Auto_Test.filter','base_path':str(base_path),'base_hash':file_hash(base_path.read_bytes())}),encoding='utf-8')
            payload_data={'league':'Test','generated_at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'validation':'structural_only','overlay_text':'# Atlas PoE2 economy highlights v1\nShow\n    BaseType == "Divine Orb"\n    SetFontSize 45\n'}
            self.assertEqual(sync_filter(config_path,payload_data)['status'],'installed')
            target_path=root_path/'Atlas_Auto_Test.filter'
            self.assertIn('Hide\n    Rarity Normal',target_path.read_text())
            self.assertEqual(sync_filter(config_path,payload_data)['status'],'current')
            payload_data['overlay_text']=payload_data['overlay_text'].replace('45','42')
            self.assertEqual(sync_filter(config_path,payload_data)['status'],'installed')
            self.assertEqual(len(list((root_path/'filter-backups').glob('*.filter'))),1)
            target_path.write_text('user edit',encoding='utf-8')
            with self.assertRaisesRegex(ValueError,'edited outside'):sync_filter(config_path,payload_data)
            self.assertEqual(target_path.read_text(),'user edit')
            payload_data['league']='Other'
            with self.assertRaisesRegex(ValueError,'season'):sync_filter(config_path,payload_data)
            payload_data['league']='Test'
            payload_data['generated_at']='2020-01-01T00:00:00Z'
            with self.assertRaisesRegex(ValueError,'stale'):sync_filter(config_path,payload_data)

    def test_reject_unsafe_and_unconditional_rules(self):
        for rule_text in ['Show\n','Hide\n    BaseType == "X"\n','Show\n    BaseType == "X"\n    Continue\n','Show\n    BaseType == "X"\n    CustomAlertSound "remote"\n']:
            with self.assertRaises(ValueError):validate_overlay('# Atlas PoE2 economy highlights v1\n'+rule_text)
