import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch, Mock
import brain_link


class BrainLinkTests(unittest.TestCase):
    def test_missing_install_is_visible(self):
        with tempfile.TemporaryDirectory() as temporary_directory, patch.object(brain_link, 'integration_path', Path(temporary_directory)):
            self.assertEqual(brain_link.audit_build('private-code')['status'], 'unavailable')

    def test_adapter_failure_preserves_base_workflow(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            root_path = Path(temporary_directory)
            python_path = root_path / 'brain-env/Scripts/python.exe'
            python_path.parent.mkdir(parents=True)
            python_path.touch()
            manifest_path = root_path / 'brain-cache/pob2/manifest.json'
            manifest_path.parent.mkdir(parents=True)
            manifest_path.write_text(json.dumps({'pob2_commit': 'test'}))
            child_process = Mock(returncode=0)
            child_process.communicate.return_value = ('not json', '')
            with patch.object(brain_link, 'integration_path', root_path), patch.object(brain_link.subprocess, 'Popen', return_value=child_process) as launch_process:
                self.assertEqual(brain_link.audit_build('private-code')['status'], 'failed')
                self.assertNotIn('private-code', str(launch_process.call_args))
                self.assertIn('private-code', child_process.communicate.call_args.args[0])
