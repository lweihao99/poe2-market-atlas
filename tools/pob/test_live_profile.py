import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import xml.etree.ElementTree as element_tree

from analyze import check_version
import character_sync
import live_profile
from mechanisms import weapon_suffix, build_profile


def example():
    return """<PathOfBuilding2><Build mainSocketGroup="1" level="80"/>
    <Items activeItemSet="1" weaponSet="3">
    <Item id="1">Rarity: NORMAL
Sword</Item><Item id="2">Rarity: NORMAL
Staff</Item><Item id="3">Rarity: NORMAL
Bow</Item>
    <ItemSet id="1" weaponSet="3"><Slot name="Weapon 1" itemId="1"/>
    <Slot name="Weapon 1 Swap" itemId="2"/><Slot name="Weapon 1 Set 3" itemId="3"/></ItemSet></Items>
    <Skills><Skill set1="true" set2="false"><Gem nameSpec="Attack"/><Gem nameSpec="Boost" skillId="SupportBoost"/></Skill>
    <Skill set1="true" set2="true"><Gem nameSpec="Spin"/><Gem nameSpec="Speed" skillId="SupportSpeed"/></Skill></Skills>
    <Config><Input name="questAct 1FreythornKing In The Mists" boolean="true"/>
    <Input name="questAct 3Azak BogIgnagduk" boolean="false"/></Config>
    <Tree activeSpec="1"><Spec nodes="1" treeVersion="1_0"/></Tree></PathOfBuilding2>"""


class live_tests(unittest.TestCase):
    def test_numeric_and_legacy_sets(self):
        tree=element_tree.fromstring(example())
        item_set=tree.find('.//ItemSet')
        self.assertEqual(build_profile(tree)['equipped']['Weapon 1']['base'],'Bow')
        item_set.set('weaponSet','2')
        self.assertEqual(build_profile(tree)['equipped']['Weapon 1']['base'],'Staff')
        item_set.attrib.pop('weaponSet')
        item_set.set('useSecondWeaponSet','true')
        self.assertEqual(weapon_suffix(item_set),' Swap')
        item_set.set('weaponSet','4')
        with self.assertRaises(ValueError):
            weapon_suffix(item_set)

    def test_version_gate(self):
        with tempfile.TemporaryDirectory() as directory:
            for version in ('0.26.0','0.25.0','unknown'):
                (Path(directory)/'manifest.xml').write_text('<PoBVersion><Version number="'+version+'"/></PoBVersion>')
                if version=='unknown':
                    with self.assertRaises(ValueError):
                        check_version(Path(directory))
                else:
                    self.assertEqual(check_version(Path(directory)),version)

    def test_select_and_restrict(self):
        def probe(code):
            number=int(element_tree.fromstring(code).find('Items').get('weaponSet'))
            return dict(weapon_set=number,rows=[dict(index=1,name='Attack',dps=5000 if number==2 else 1),
                                               dict(index=2,name='Spin',dps=10*number)])
        data={'equipment':[{'inventoryId':'Weapon2'}]}
        with patch.object(live_profile,'_probe',side_effect=probe):
            code,selection=live_profile.select_profile(example(),data,{})
            self.assertEqual((selection['skill'],selection['weapon_set']),('Spin',2))
            self.assertEqual(element_tree.fromstring(code).find('Build').get('mainSocketGroup'),'2')
            _,manual=live_profile.select_profile(example(),data,{'skill':'attack'})
            self.assertEqual(manual['weapon_set'],1)
            with self.assertRaises(ValueError):
                live_profile.select_profile(example(),data,{'skill':'Attack','weapon_set':2})

    def test_no_double_count(self):
        with tempfile.TemporaryDirectory() as directory,patch.object(live_profile,'workspace_path',Path(directory)):
            path=Path(directory)/'.local-pob/character-sync'
            path.mkdir(parents=True)
            data={'name':'test','class':'test','league':'test'}
            (path/'quest-confirmations.json').write_text(json.dumps({**data,'confirmed':list(live_profile.spirit_flags)}))
            code,added=live_profile.confirmed_rewards(example(),data)
            self.assertEqual(added,30)
            self.assertEqual(live_profile.confirmed_rewards(code,data)[1],0)
            self.assertEqual(live_profile.confirmed_rewards(example(),{**data,'league':'another'})[1],0)

    def test_cross_league_rejected(self):
        with self.assertRaises(ValueError):
            character_sync.validate_character({'name':'example_exile','league':'old'},'new')

    def test_empty_response_no_stale_fallback(self):
        with self.assertRaises(ValueError):
            character_sync.validate_character({'name':'example_exile','league':'new','equipment':[]},'new')
