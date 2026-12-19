import unittest

from item_lab import check_trial


class ItemLabTests(unittest.TestCase):
    def test_requirements_skill_and_survival(self):
        before = dict(skill='Arc', CombinedDPS=100, SpiritUnreserved=0, TotalEHP=100,
                      LightningResist=75, PhysicalMaximumHitTaken=100)
        after = dict(before, skill='Default', Int=40, ReqInt=62, LightningResist=50,
                     PhysicalMaximumHitTaken=89, SpiritUnreserved=-10)
        trial = dict(after=after, granted_before='Arc', original_unique=True)
        check_trial(trial, dict(before=before, level=95, unsupported=['x']), dict(level=94, tree_verified=True))
        for word in ('主技能', '等级', '智慧缺 22', '精魂'):
            self.assertIn(word, ' '.join(trial['conflicts']))
        for word in ('电抗下降', '物理承伤上限', '技能变化', '原有传奇', 'PoB2'):
            self.assertIn(word, ' '.join(trial['warnings']))

    def test_balanced_boundary(self):
        before = dict(skill='Arc', CombinedDPS=100, SpiritUnreserved=0, TotalEHP=100)
        trial = dict(after=dict(before, CombinedDPS=115, TotalEHP=95))
        check_trial(trial, dict(before=before), dict(level=94, tree_verified=True))
        self.assertFalse(trial['warnings'] or trial['conflicts'])
