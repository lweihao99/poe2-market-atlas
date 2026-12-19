import unittest
from trade_search import make_trade_search,reference_league
class TradeSearchTests(unittest.TestCase):
 def test_ring_filters_preserve_implicit_and_explicit_values(self):
  stats_data={'result':[{'entries':[{'id':'implicit.mana','text':'#% increased maximum Mana'},{'id':'explicit.mana','text':'#% increased maximum Mana'},{'id':'explicit.flat','text':'# to maximum Mana'}]}]}
  result=make_trade_search({'raw':'Rarity: RARE\nTest\nMnemonic Ring\nImplicits: 1\n9% increased maximum Mana\n+268 to maximum Mana\n9% increased maximum Mana','base':'Mnemonic Ring','rarity':'RARE'},stats_data,'Runes of Aldur',20)
  self.assertTrue(result['complete'])
  self.assertEqual([row['id'] for row in result['query']['query']['stats'][0]['filters']],['implicit.mana','explicit.flat','explicit.mana'])
  self.assertEqual(result['query']['query']['stats'][0]['filters'][1]['value'],{'min':268,'max':268})
 def test_unknown_mod_does_not_silently_broaden_search(self):
  result=make_trade_search({'raw':'Implicits: 0\nUnknown mechanic','base':'Ring'}, {'result':[]},'Runes of Aldur',20)
  self.assertFalse(result['complete'])
  self.assertEqual(result['unmapped'],['Unknown mechanic'])
 def test_reference_season(self):
  self.assertEqual(reference_league('https://poe.ninja/poe2/builds/runesofaldur/character/a/b'),'Runes of Aldur')
  self.assertIsNone(reference_league('https://evil.example/poe2/builds/runesofaldur'))
