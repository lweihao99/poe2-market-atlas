import unittest
from catalog_validation import catalog_evidence

class CatalogEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.build_code='<PathOfBuilding2><Build/><Config><Input name="customMods" string="100% more Damage"/></Config></PathOfBuilding2>'
        self.report_data={'current_profile':{'level':67,'skill_names':['Explosive Grenade']},'equipped':{'Weapon 1 Swap':{},'Ring 1':{}},'baseline':{'Life':1000,'Str':10,'ReqStr':20,'FireResist':-20}}
        self.job_data={'catalog_id':'arc_totems','stage':'leveling','source_url':'https://pobb.in/example','budget':10,'gear_quotes':{'Weapon 1':4,'Helmet':7}}

    def test_partial_quotes_never_become_startup_total(self):
        evidence_data=catalog_evidence(self.report_data,self.job_data,self.build_code)
        self.assertEqual(evidence_data['gear_cost']['subtotal_divine'],4)
        self.assertIsNone(evidence_data['gear_cost']['equipped_total_divine'])
        self.assertIsNone(evidence_data['gear_cost']['within_budget'])
        self.assertIsNone(evidence_data['gear_cost']['full_startup_total'])
        self.assertEqual(evidence_data['gear_cost']['ignored_slots'],['Helmet'])
        self.assertEqual(evidence_data['gear_cost']['missing_slots'],['Ring 1'])
        self.assertTrue(evidence_data['custom_mods'])
        self.assertFalse(evidence_data['skill_match'])
        self.assertEqual(len(evidence_data['configuration_issues']),2)

    def test_full_equipped_quotes_still_exclude_other_startup_costs(self):
        self.job_data['gear_quotes']['Ring 1']=8
        evidence_data=catalog_evidence(self.report_data,self.job_data,self.build_code)
        self.assertEqual(evidence_data['gear_cost']['equipped_total_divine'],12)
        self.assertFalse(evidence_data['gear_cost']['within_budget'])
        self.assertIsNone(evidence_data['gear_cost']['full_startup_total'])
