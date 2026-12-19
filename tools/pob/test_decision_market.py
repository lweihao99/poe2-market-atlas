import datetime
import unittest
from analyze import evaluate_upgrade
from decision_market import decide,load_quotes,price_row

class TestDecisions(unittest.TestCase):
    def setUp(self):
        self.now=datetime.datetime.now(datetime.timezone.utc)
        self.report=dict(baseline=dict(CombinedDPS=100,TotalEHP=200,FireResist=58,FullDPS=None),
                         sync_check=dict(consistent=True,tree_verified=True),growth_plan={},budget_divine=1)
        self.quotes={'whetstone':dict(name='w',unit=.01,volume=100,at=self.now.isoformat())}

    def book(self,league,category):
        return dict(league=league,fetchedAt=self.now.isoformat(),data={'core':{'primary':'exalted','rates':{'divine':.005}},
          'lines':[dict(id='whetstone',primaryValue=2,volumePrimaryValue=500)]})

    def test_rate_and_category(self):
        rows,errors=load_quotes('New',self.book)
        self.assertEqual(errors,[])
        self.assertEqual(rows['whetstone']['unit'],.01)
        self.assertEqual(rows['whetstone']['volume'],2.5)

    def test_wrong_league_and_expired(self):
        self.assertFalse(load_quotes('New',lambda league,category:self.book('Old',category))[0])
        self.assertFalse(load_quotes('New',self.book,self.now+datetime.timedelta(hours=1))[0])

    def test_partial_and_low_volume(self):
        row={'materials':{'whetstone':20,'missing':1}}
        self.assertIsNone(price_row(row,self.quotes,2)['cost'])
        self.quotes['whetstone']['volume']=.02
        self.assertIn('成交量偏低',price_row(row,self.quotes,2)['notes'])

    def trial(self,kind='quality',count=1,**stats):
        return dict(kind=kind,before='a',after='b',old_stats=['+8 to Maximum Rage'],materials={'whetstone':count},
                    stats=dict(dict(CombinedDPS=110,TotalEHP=200,FireResist=58),**stats))

    def result(self,*rows):
        return decide(self.report,{'restored':True,'rows':rows},self.quotes,[],evaluate_upgrade)

    def test_balance_and_budget(self):
        data=self.result(self.trial(count=3),self.trial(count=2),self.trial(count=101),self.trial(FireResist=55),
                         self.trial(TotalEHP=175),self.trial(LifeCost=300),self.trial('support'),self.trial('swap'))
        self.assertEqual([row['cost'] for row in data['paid']],[.02,.03])
        self.assertEqual(len(data['review']),2)
        self.assertEqual(len(data['skills']),1)
        self.assertEqual(data['protected'],['a'])
        self.assertFalse(data['swaps'])

    def test_incomplete(self):
        self.report['import_gaps']={'items':['Ring 2']}
        self.assertIn('blocked',self.result(self.trial()))
