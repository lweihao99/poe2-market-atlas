import json
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch
import runner

class RunnerTests(unittest.TestCase):
    def test_brain_task_does_not_run_upgrade_simulation(self):
        with patch.object(runner,'run_player_tool',return_value={'status':'completed','data':{'p80_cost_exalted':200}}) as tool_call, patch.object(runner,'analyze_build') as base_call:
            report_data,cache_hit=runner.calculate_job({}, {'preset':'brain_craft','league':'Test','tool_options':{'base':'Wand'}})
            self.assertEqual(report_data['report_type'],'brain_tool_result')
            self.assertEqual(report_data['task'],'craft')
            self.assertFalse(cache_hit)
            base_call.assert_not_called()
            tool_call.assert_called_once()

    def test_brain_build_tools_cannot_use_another_season(self):
        with self.assertRaises(ValueError):
            runner.calculate_job({'league':'Old'}, {'preset':'brain_filter','league':'New'})

    def test_failed_brain_task_is_not_a_completed_report(self):
        with patch.object(runner,'run_player_tool',return_value={'status':'failed','error_type':'Timeout'}):
            with self.assertRaises(ValueError):
                runner.calculate_job({}, {'preset':'brain_sleeper','league':'Test'})

    def test_dpapi_roundtrip(self):
        raw_bytes=b'local-test-only'
        self.assertEqual(runner.protect_data(runner.protect_data(raw_bytes),True),raw_bytes)

    def test_unpriced_peer_simulation_and_cache(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            report_data={'candidates':[], 'warnings':[]}
            job_data={'preset':'current_peer','league':'Runes of Aldur','budget':100}
            with patch.object(runner.time,'time',return_value=time.time()+1), patch.object(runner,'runner_path',Path(temporary_directory)), patch.object(runner,'prepare_inputs',return_value=('build','name',[{'code':'peer'}])), patch.object(runner,'engine_identity',return_value='engine'), patch.object(runner,'audit_build',return_value={'status':'failed'}), patch.object(runner,'analyze_build',return_value=report_data) as simulate_build:
                self.assertFalse(runner.calculate_job({},job_data)[1])
                self.assertTrue(runner.calculate_job({},job_data)[1])
                simulate_build.assert_called_once()
                self.assertFalse(simulate_build.call_args.kwargs['auto_market'])
                self.assertTrue(simulate_build.call_args.kwargs['include_reference_candidates'])
                runner.calculate_job({},dict(job_data,budget=50))
                self.assertEqual(simulate_build.call_count,2)

    def test_wrong_league_rejected_before_reading_files(self):
        with self.assertRaises(ValueError):
            runner.prepare_inputs({'league':'Runes of Aldur'},{'preset':'current_peer','league':'Standard'})

    def test_listing_candidates_passed_and_price_invalidates_cache(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            candidate_data={'raw':'item','price_divine':2,'slot':'Ring 1'}
            job_data={'preset':'listing_compare','league':'Runes of Aldur','budget':100,'candidates':[candidate_data]}
            with patch.object(runner.time,'time',return_value=time.time()+1), patch.object(runner,'runner_path',Path(temporary_directory)), patch.object(runner,'prepare_inputs',return_value=('build','name',[{'code':'peer'}])), patch.object(runner,'engine_identity',return_value='engine'), patch.object(runner,'audit_build',return_value={'status':'failed'}), patch.object(runner,'analyze_build',return_value={'candidates':[], 'warnings':[]}) as simulate_build:
                report_data,_=runner.calculate_job({},job_data)
                self.assertEqual(report_data['analysis_mode'],'listing_compare')
                self.assertEqual(simulate_build.call_args.kwargs['manual_candidates'],[candidate_data])
                self.assertFalse(simulate_build.call_args.kwargs['include_reference_candidates'])
                self.assertTrue(runner.calculate_job({},job_data)[1])
                job_data['candidates'][0]['price_divine']=3
                self.assertFalse(runner.calculate_job({},job_data)[1])
