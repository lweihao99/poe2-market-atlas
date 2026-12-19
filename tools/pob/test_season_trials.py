import datetime
import unittest
from unittest.mock import patch
from xml.etree import ElementTree

from season_trials import get_code, inventory, market_index, parse_unique_index, price_parts

class season_trial_tests(unittest.TestCase):
    def test_only_direct_public_builds(self):
        for url in ['https://poe.ninja/poe2/profile/a','https://pobb.in.evil.org/abcd','https://pobb.in/abcde?a=1','https://poe.ninja/poe2/pob/../admin']:
            with self.assertRaises(ValueError):get_code(url)
        with patch('season_trials.download',return_value='eN'+'a'*115) as read:
            self.assertEqual(len(get_code('https://poe.ninja/poe2/pob/abc23')),117)
            self.assertEqual(read.call_args.args[0],'https://poe.ninja/poe2/pob/raw/abc23')

    def test_correlated_items_and_socketed_jewels(self):
        root=ElementTree.fromstring('<PathOfBuilding2><Tree activeSpec="1"><Spec treeVersion="1_0"><Sockets><Socket itemId="7"/></Sockets></Spec></Tree><Skills><SkillSet id="1"/></Skills><Items activeItemSet="1"><ItemSet id="1"/><ItemSet id="2"><Slot itemId="8"/></ItemSet></Items></PathOfBuilding2>')
        items=root.find('Items')
        for ident in range(1,9):
            if ident<7:ElementTree.SubElement(items.find('ItemSet'),'Slot',itemId=str(ident),name=str(ident))
            ElementTree.SubElement(items,'Item',id=str(ident)).text='Rarity: UNIQUE\nSame\nRing\nRune: Iron Rune'
        ElementTree.SubElement(items.find('ItemSet'),'Slot',itemId='1',name='swap')
        parts,other,tree=inventory(root)
        self.assertEqual(parts[('unique','Same','Ring')],7)
        self.assertEqual(parts[('socket','Iron Rune','')],7)
        self.assertEqual(other,[])
        self.assertEqual(tree,'1_0')

    def test_price_needs_exact_base_league_and_timestamp(self):
        now=1700000000
        stamp=datetime.datetime.fromtimestamp(now,datetime.timezone.utc).isoformat()
        line={'name':'X','baseType':'Ring','primaryValue':50,'listingCount':20}
        book={'fetchedAt':stamp,'data':{'core':{'primary':'exalted','rates':{'divine':.01},'league':'Test'},'lines':[line]}}
        books={'UniqueAccessories':book}
        key=('unique','X','Ring')
        index=market_index(books,'Test',now)
        self.assertEqual(index[key][0]['unit'],.5)
        self.assertFalse(market_index(books,'Other',now))
        self.assertFalse(market_index(books,'Test',now+3601))
        self.assertNotIn('unit',price_parts({('unique','X','Runemastered Ring'):1},index,{})[0])
        book['data']['lines'].append(line)
        self.assertNotIn('unit',price_parts({key:1},market_index(books,'Test',now),{})[0])

    def test_db_is_metadata_only(self):
        page='<a href="/us/An_Item"><span class="uniqueName">An Item</span> <span class="uniqueTypeLine">Ring</span></a><div class="requirements">Requires: <span>Level 20</span>'
        db=parse_unique_index(page)
        row=price_parts({('unique','An Item','Ring'):1},{},db)[0]
        self.assertEqual(row['required'],20)
        self.assertEqual(row['db'],'An_Item')
        self.assertNotIn('unit',row)
