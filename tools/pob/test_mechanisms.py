import unittest
import xml.etree.ElementTree as element_tree
from mechanisms import build_profile,compare_peer,mechanism_gate

def example_profile():
    return {'ascendancy':'Gemling Legionnaire','tree_version':'0_5','active_skills':['ArcPlayer','SummonMetaTotemSpellTotemPlayer'],'support_skills':['SupportA','SupportB','SupportC','SupportD'],'locked_slots':['Weapon 1'],'equipped':{'Weapon 1':{'name':'Core wand','base':'Wand','raw':'core'},'Amulet':{'raw':'+45 to Spirit','mechanism_lines':['+45 to Spirit']}}}

class MechanismTests(unittest.TestCase):
    def test_matching_uses_skills_not_equipment_identity(self):
        current_profile=example_profile()
        self.assertTrue(compare_peer(current_profile,example_profile())['matched'])
        peer_profile=example_profile();peer_profile['active_skills']=['SnipePlayer']
        self.assertFalse(compare_peer(current_profile,peer_profile)['matched'])
        peer_profile=example_profile();peer_profile['equipped']['Weapon 1']['name']='Unrelated wand'
        self.assertTrue(compare_peer(current_profile,peer_profile)['matched'])

    def test_one_support_difference_is_disclosed(self):
        peer_profile=example_profile();peer_profile['support_skills'][-1]='SupportOther'
        match_result=compare_peer(example_profile(),peer_profile)
        self.assertTrue(match_result['matched'])
        self.assertEqual(match_result['support_overlap'],0.75)
        self.assertEqual(len(match_result['support_differences']),2)

    def test_support_changes_are_context_not_build_rejection(self):
        peer_profile=example_profile();peer_profile['support_skills']=['SupportOther']
        self.assertTrue(compare_peer(example_profile(),peer_profile)['matched'])

    def test_core_and_resource_cannot_be_removed_for_dps(self):
        candidate_data={'slot':'Weapon 1','raw':'Rarity: UNIQUE\nOther\nWand'}
        self.assertTrue(mechanism_gate(example_profile(),candidate_data,[{'name':'peer'}]))
        candidate_data={'slot':'Amulet','raw':'Rarity: RARE\nNew amulet\nAmber Amulet\n+100% damage'}
        self.assertTrue(mechanism_gate(example_profile(),candidate_data,[{'name':'peer'}]))
        candidate_data['raw']+='\n+45 to Spirit'
        self.assertEqual(mechanism_gate(example_profile(),candidate_data,[{'name':'peer'}]),[])
        self.assertTrue(mechanism_gate(example_profile(),candidate_data,[]))

    def test_profile_uses_active_skill_and_item_sets(self):
        root_node=element_tree.fromstring('''<PathOfBuilding2><Build ascendClassName="Gemling Legionnaire" mainSocketGroup="1" level="99"/><Skills activeSkillSet="2"><SkillSet id="1"><Skill><Gem skillId="Wrong"/></Skill></SkillSet><SkillSet id="2"><Skill><Gem skillId="ArcPlayer" nameSpec="Arc"/><Gem skillId="SupportA"/><Gem skillId="Disabled" enabled="false"/></Skill></SkillSet></Skills><Tree activeSpec="1"><Spec treeVersion="0_5"/></Tree><Items activeItemSet="1"><Item id="1">Rarity: UNIQUE\nCore\nWand</Item><Item id="2">Rarity: UNIQUE\nSwap\nWand</Item><ItemSet id="1" useSecondWeaponSet="true"><Slot name="Weapon 1" itemId="1"/><Slot name="Weapon 1 Swap" itemId="2"/></ItemSet></Items></PathOfBuilding2>''')
        profile_data=build_profile(root_node)
        self.assertEqual(profile_data['active_skills'],['ArcPlayer'])
        self.assertEqual(profile_data['equipped']['Weapon 1']['name'],'Swap')

if __name__=='__main__':unittest.main()
