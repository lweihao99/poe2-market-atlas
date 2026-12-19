import unittest
from season_collect import parse_public_summary


class SeasonCollectTests(unittest.TestCase):
    def test_exact_league_and_multiselect_percentages(self):
        body_text='League\nTime machine\nLatest snapshot\nClass A\n60%\nClass B\n40%\nITEMS\nRare Ring\n90%\nActual Unique\n50%\nMAIN SKILLS\nSkill A\n70%\nSkill B\n60%\nSPIRIT SKILLS\nOther\n80%\nFound 1,000 characters.'
        result_data=parse_public_summary(body_text,'Test League','https://poe.ninja/poe2/builds/testleague','Test League',80)
        self.assertEqual(result_data['sample_size'],1000)
        self.assertEqual(result_data['dimensions']['item_usage'],[{'key':'Actual Unique','share_pct':50}])
        self.assertEqual(len(result_data['dimensions']['ninja_main_skill']),2)
        self.assertIsNone(result_data['snapshot_at'])
        with self.assertRaises(ValueError):
            parse_public_summary(body_text,'Test League','https://poe.ninja/poe2/builds/testleague','Other League',80)
        with self.assertRaises(ValueError):
            parse_public_summary('Loading...','Test League','https://poe.ninja/poe2/builds/testleague','Test League',80)
