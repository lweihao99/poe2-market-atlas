import unittest

from jewel_paths import conditional, eligible, ruby_combinations, ruby_mods


class JewelTests(unittest.TestCase):
    def test_combinations(self):
        variants = ruby_combinations()
        self.assertEqual(len(set(variants)),53)
        self.assertEqual(len(ruby_mods),8)
        for group in variants:
            self.assertLessEqual(len([id for id in group if id<5]),2)
            self.assertLessEqual(len([id for id in group if id>=5]),2)

    def test_exclude_recent_hit_swing(self):
        nodes = {42:{'stats':["100% increased Evasion Rating if you haven't been Hit Recently"]}}
        self.assertTrue(conditional(nodes,[42]))

    def test_reject_sustain_or_long_fight_loss(self):
        base = dict(dps=100,long=120,life=-10,mana=20,stable=False,blocked=False,ehp=8000)
        self.assertTrue(eligible(base,dict(base,life=-5)))
        self.assertFalse(eligible(base,dict(base,dps=135,life=-12)))
        self.assertFalse(eligible(base,dict(base,dps=160,long=90)))
        self.assertFalse(eligible(base,dict(base,ehp=7500)))
