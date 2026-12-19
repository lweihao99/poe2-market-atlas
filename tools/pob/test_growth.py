import unittest
import xml.etree.ElementTree as element_tree
from analyze import evaluate_upgrade, stat_keys
from growth import build_growth_plan

class GrowthTests(unittest.TestCase):
    def test_defence_loss_and_point_budget(self):
        baseline_data={'TotalDPS':100,'TotalEHP':100,'Life':100}
        engine_data={'baseline':baseline_data,'growth':{'paths':[
            {'name':'unsafe','points':1,'nodes':[],'stats':{'TotalDPS':200,'TotalEHP':90,'Life':100}},
            {'name':'safe','points':3,'nodes':[],'stats':{'TotalDPS':110,'TotalEHP':110,'Life':100}}]}}
        plan_data=build_growth_plan(engine_data,element_tree.fromstring('<PathOfBuilding2><Tree><Spec/></Tree></PathOfBuilding2>'),{},evaluate_upgrade,stat_keys)
        self.assertFalse(plan_data['budgets'][0]['paths'][0]['checks_passed'])
        self.assertEqual(plan_data['budgets'][1]['paths'][0]['name'],'safe')
        self.assertEqual(plan_data['stage_count'],1)
        self.assertNotIn('price_divine',plan_data['budgets'][1]['paths'][0])

    def test_missing_damage_is_not_recommended(self):
        plan_data=build_growth_plan({'baseline':{'Life':100},'growth':{'probes':[{'name':'life','stats':{'Life':200}}]}},element_tree.fromstring('<PathOfBuilding2/>'),{},evaluate_upgrade,stat_keys)
        self.assertFalse(plan_data['probes'][0]['checks_passed'])

if __name__=='__main__':unittest.main()
