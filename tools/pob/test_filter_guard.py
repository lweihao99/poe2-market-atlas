from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import patch
import filter_guard as guard


class GuardTests(unittest.TestCase):
    def setUp(self):
        work=tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.root=Path(work.name)
        self.folder=self.root/'game'
        self.folder.mkdir()
        self.ini=self.folder/'poe2_production_Config.ini'
        self.original=b'[UI]\r\nitem_filter=TestAB12\r\nitem_filter_loaded_successfully=TestAB12\r\n'
        self.ini.write_bytes(self.original)
        self.manifest=self.root/'appmanifest_2694490.acf'
        self.manifest.write_text('"appid" "2694490"\n"buildid" "1"\n"LastUpdated" "1"\n"StateFlags" "4"')
        guard.save_state(self.root/'filter-guard.json',dict(enabled=True,manifest=str(self.manifest)))
        guard.save_state(self.root/'filter-sync.json',dict(enabled=True,target_directory=str(self.folder)))
        self.log=self.root/'common'/'Path of Exile 2'/'logs'/'Client.txt'
        self.log.parent.mkdir(parents=True)
        self.log.touch()

    def event(self,result,name='TestAB12',prefix=''):
        with self.log.open('a') as f:
            f.write(f'2026/12/17 10:33:40 4978640 ddd28938 [INFO Client 4232] {prefix}[Item Filter] Finished reloading online filter {name}. Result: {result}. Hash: 123. Type: Normal. Message: \n')

    def test_wait_for_exit_and_preserve_config(self):
        self.event('false')
        self.assertEqual(guard.guard_tick(self.root,100,lambda:False)[0]['guard_status'],'retry')
        self.assertEqual(guard.guard_tick(self.root,200,lambda:False)[0]['guard_status'],'queued')
        self.assertEqual(self.ini.read_bytes(),self.original)
        self.assertEqual(guard.guard_tick(self.root,210,lambda:True)[0]['guard_status'],'fallback')
        self.assertEqual(self.ini.read_bytes(),self.original.replace(b'item_filter=TestAB12',b'item_filter=Atlas_Emergency.filter'))
        self.assertEqual((self.folder/guard.fallback_name).read_bytes(),guard.fallback_bytes)
        self.assertEqual(next((self.root/'filter-guard-backups').glob('*.ini')).read_bytes(),self.original)

    def test_retry_success_and_ignore_chat(self):
        self.event('false',prefix='#other: ')
        self.event('false','Else')
        self.assertEqual(guard.guard_tick(self.root,100)[0]['guard_status'],'pending')
        self.event('false')
        self.assertEqual(guard.guard_tick(self.root,110)[0]['guard_status'],'retry')
        self.event('true')
        self.assertEqual(guard.guard_tick(self.root,300,lambda:True)[0]['guard_status'],'loaded')
        self.assertEqual(self.ini.read_bytes(),self.original)

    def test_patch_forces_audit_but_stale_log_not_used(self):
        self.event('false')
        with patch.object(guard,'check_filter_patch',return_value=[]) as check:
            guard.guard_tick(self.root,100)
            self.manifest.write_text('"appid" "2694490"\n"buildid" "2"\n"LastUpdated" "2099999999"\n"StateFlags" "4"')
            self.assertEqual(guard.guard_tick(self.root,300,lambda:True)[0]['guard_status'],'pending')
            check.assert_called_with(self.root,force=True)

    def test_do_not_clobber_edits_or_other_selection(self):
        self.event('false')
        guard.guard_tick(self.root,100)
        self.ini.write_bytes(self.original.replace(b'TestAB12',b'NewAB123'))
        self.assertEqual(guard.guard_tick(self.root,300,lambda:True)[0]['guard_status'],'pending')
        self.assertFalse(guard.emergency_switch(self.root,self.folder,self.ini,self.original,'TestAB12',lambda:True))

    def test_managed_repair_in_place_and_backup(self):
        raw=b'#realm:poe2\nShow\n    BaseType == "Crimson Silver"\n    CustomAlertSound "missing.mp3" 200\n    DisableDropSound True\n'
        target=self.folder/'Atlas_Auto_L5.filter'
        target.write_bytes(raw)
        guard.save_state(self.root/'filter-sync-state.json',dict(filename=target.name,installed_hash=guard.file_hash(raw)))
        self.assertEqual(guard.audit_installed(self.root,self.folder,set())[target.name],'repaired')
        self.assertIn('Sanguar Oil',target.read_text())
        self.assertIn('PlayAlertSound',target.read_text())
        self.assertEqual(next((self.root/'filter-backups').glob('*.filter')).read_bytes(),raw)
        target.write_bytes(raw)
        self.assertEqual(guard.audit_installed(self.root,self.folder,set())[target.name],'edited')
