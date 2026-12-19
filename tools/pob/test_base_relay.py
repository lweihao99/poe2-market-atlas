import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import base_relay


class BaseRelayTests(unittest.TestCase):
    def test_exact_league_normal_only(self):
        item={'nameEn':'Tribal Bow','latestDay':'2026-12-18','baseKind':'normal',
              'bands':{'82':{'listings':10,'p25Ex':20,'medianEx':28},'81':{'listings':9}}}
        book={'league':'Test','asOfDay':'2026-12-18','windowDays':14,'items':[item,dict(item,baseKind='exceptional_normal')]}
        stream=json.dumps({'initial':book},separators=(',',':'))
        html=''.join('<script>self.__next_f.push('+json.dumps([1,part])+')</script>' for part in (stream[:17],stream[17:]))
        self.assertEqual(len(base_relay.normal_prices(html,'Test')[1]),1)
        with self.assertRaises(ValueError):base_relay.normal_prices(html,'Other')

    def test_failed_ack_retries_without_downloading_again(self):
        sent=[]
        def fetch(route,request):
            sent.append(request)
            return {'base_ack':request['base_feed']['checked'] if len(sent)>1 else None}
        payload={'league':'Test','base_health':{'need_82':True}}
        with tempfile.TemporaryDirectory() as root,patch('base_relay.normal_82',return_value=[['Gold Ring',10,20,'2026-12-18T00:00:00Z']]) as prices:
            for _ in range(3):base_relay.relay_bases(Path(root),payload,fetch)
            self.assertEqual(prices.call_count,1)
            self.assertEqual(len(sent),2)
            self.assertEqual(sent[0],sent[1])
            base_relay.relay_bases(Path(root),dict(payload,league='Next'),fetch)
            self.assertEqual(prices.call_count,2)

    def test_wrong_league_skips_secondary(self):
        with patch('base_relay.public_page',return_value='{"league_id":3,"league_name":"Other"}') as fetch:
            self.assertEqual(base_relay.normal_82('Test',0),[])
            self.assertEqual(fetch.call_count,1)
