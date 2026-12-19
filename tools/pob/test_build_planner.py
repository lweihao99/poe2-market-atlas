import json
import tempfile
import unittest
from pathlib import Path
from build_planner import install_guide

class GuideTests(unittest.TestCase):
    def test_native_guide(self):
        with tempfile.TemporaryDirectory() as work_dir:
            folder=Path(work_dir)
            data=json.dumps(dict(name='../A',passives=['abc',dict(id='xyz',level_interval=[1,70])]))
            target=folder/install_guide(data,folder)
            self.assertEqual(target.read_text(),data)
            self.assertEqual(install_guide(data,folder),target.name)
            target.write_text('manually changed')
            with self.assertRaises(ValueError):install_guide(data,folder)
            with self.assertRaises(ValueError):install_guide('{"name":"bad","passives":[{}]}',folder)
            self.assertEqual(target.read_text(),'manually changed')
