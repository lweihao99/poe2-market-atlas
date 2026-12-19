import unittest

from boss import rotation,evaluate_pair,safe_pair,summarize


def profile(**changes):
    stats=dict(FrenzyChargesMax=3,Life=2100,LifeUnreserved=2100,ManaUnreserved=600,
               LifeCost=0,ManaCost=0,TotalEHP=20000,TotalDPS=200,AverageDamage=100,Speed=2,
               LifeLeechRateOverTime=0,LifeLeechDuration=1,LifeRegenRecovery=0,
               RageRegenRecovery=0,MaximumRage=40,FireResist=60)
    stats.update(changes)
    return dict(base=stats,rage=dict(stats,Rage=40),parry=stats,supports=[],paths=[])


class TestBoss(unittest.TestCase):
    def test_charge_limit_and_one_cost_per_use(self):
        pair=profile(FrenzyChargesMax=4,LifeCost=10),profile(LifeCost=300)
        row=rotation(pair,balls=4,seconds=3)
        self.assertEqual(row['strikes'],12)
        self.assertEqual(row['low'],1780)
        self.assertEqual(row['cycles'],1)
        self.assertEqual(rotation(pair,balls=0)['dps'],0)

    def test_mana_stop(self):
        row=rotation((profile(ManaCost=310),profile()))
        self.assertEqual(row['blocked'],'Mana')
        self.assertEqual(row['dps'],0)

    def test_leech_refresh_not_stack(self):
        pair=profile(),profile(LifeLeechRateOverTime=100,LifeCost=600)
        row=rotation(pair,seconds=3)
        self.assertLessEqual(row['end_life'],1600)
        self.assertEqual(rotation(pair,seconds=3,leech=False)['end_life'],1500)

    def test_ramp_and_no_automatic_bonus(self):
        attack=profile(RageRegenRecovery=3)
        attack['rage']['AverageDamage']=150
        pair=profile(RageRegenRecovery=3),attack
        self.assertLess(rotation(pair,rage_mode='cold')['dps'],rotation(pair)['dps'])
        self.assertLess(rotation(pair)['dps'],rotation(pair,rage_mode='full')['dps'])
        self.assertLess(rotation(pair)['strikes'],rotation(pair,bonus=True)['strikes'])

    def test_preserve_mechanics_and_guard_defences(self):
        initial=profile(),profile()
        self.assertFalse(safe_pair(initial,(profile(FireResist=54),profile())))
        self.assertFalse(safe_pair(initial,(profile(),profile(SpiritUnreserved=-1))))
        current=dict(evaluate_pair(initial,{}),id=1)
        changed=(profile(),profile(AverageDamage=200))
        trial=dict(evaluate_pair(changed,{'remove':'Heightened Charges'}),id=2)
        report=summarize([current,trial],{1:initial,2:changed},{},initial)
        self.assertEqual(report['best']['id'],1)
