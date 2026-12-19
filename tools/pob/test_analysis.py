import base64
import unittest
import zlib
from analyze import decode_build,evaluate_upgrade,config_warnings

class AnalysisTests(unittest.TestCase):
    def test_balanced_ranking_rejects_damage_with_defence_loss(self):
        baseline_data={'TotalDPS':100,'TotalEHP':100,'Life':100,'FireResist':75}
        result_data=evaluate_upgrade(baseline_data,{**baseline_data,'TotalDPS':150,'Life':90},1)
        self.assertFalse(result_data['eligible'])
        self.assertIn('Life 下降超过 5%',result_data['blocked_reasons'])

    def test_positive_valid_upgrade_and_price_normalization(self):
        baseline_data={'TotalDPS':100,'TotalEHP':100,'Life':100,'FireResist':75}
        next_data={**baseline_data,'TotalDPS':120,'TotalEHP':110}
        cheap_result=evaluate_upgrade(baseline_data,next_data,1)
        dear_result=evaluate_upgrade(baseline_data,next_data,2)
        self.assertTrue(cheap_result['eligible'])
        self.assertAlmostEqual(cheap_result['value_score'],dear_result['value_score']*2)

    def test_reservation_and_attributes_gate(self):
        self.assertEqual(len(config_warnings({'SpiritUnreserved':-1,'Str':10,'ReqStr':20})),2)
        baseline_data={'TotalDPS':100,'TotalEHP':100}
        self.assertFalse(evaluate_upgrade(baseline_data,{'TotalDPS':200,'TotalEHP':100,'SpiritUnreserved':-1},1)['eligible'])

    def test_no_improvement_missing_price_and_resist_loss(self):
        baseline_data={'TotalDPS':100,'TotalEHP':100,'ColdResist':75}
        self.assertFalse(evaluate_upgrade(baseline_data,baseline_data,1)['eligible'])
        self.assertFalse(evaluate_upgrade(baseline_data,{**baseline_data,'TotalDPS':120},0)['eligible'])
        self.assertFalse(evaluate_upgrade(baseline_data,{**baseline_data,'TotalDPS':120,'ColdResist':74},1)['eligible'])

    def test_share_code_and_xml_validation(self):
        xml_text='<PathOfBuilding2><Build level="90"/></PathOfBuilding2>'
        share_code=base64.urlsafe_b64encode(zlib.compress(xml_text.encode())).decode().rstrip('=')
        self.assertEqual(decode_build(share_code)[0],xml_text)
        with self.assertRaises(ValueError):decode_build('<PathOfBuilding/>')
        with self.assertRaises(ValueError):decode_build('<!DOCTYPE a><PathOfBuilding2><Build/></PathOfBuilding2>')

if __name__=='__main__':
    unittest.main()
