import time
import unittest
from overlay_prices import identify


class OverlayPrices(unittest.TestCase):
    def setUp(self):
        self.cache = {
            'divine': 190.4,
            'fetched': {'Currency': time.time(), 'UniqueWeapons': time.time()},
            'rows': {
                'chaosorb': [['Chaos Orb', '', 6.5, False, 190.4, 'Currency']],
                'exaltedorb': [['Exalted Orb', '', 1, False, 190.4, 'Currency']],
                'greatershard': [['Greater Shard', 'Bow', 153.6, False, 153.6, 'UniqueWeapons']],
            }
        }

    def test_quantity_and_unit_price(self):
        for label in ('3x Chaos Orb', 'Chaos Orb ×3', 'Chaos Orb (3)'):
            self.assertEqual(identify(label, self.cache)[0], '6.5 ex × 3 ≈ 19.5 ex')

    def test_independent_rates(self):
        self.assertEqual(identify('Greater Shard', self.cache)[0], '1 div · 未腐化参考')

    def test_ocr_uncertainty(self):
        self.assertIn('请核名', identify('Chaos 0rb', self.cache)[0])
        self.assertIsNone(identify('Greater Chaos Orb', self.cache))

    def test_expired_book(self):
        self.cache['fetched']['Currency'] -= 7300
        self.assertIsNone(identify('Exalted Orb', self.cache))

    def test_partial_refresh_excludes_stale_and_other_seasons(self):
        from overlay_prices import retain_categories
        self.cache.update(version=3, league='A')
        self.cache['fetched']['UniqueWeapons'] -= 7300
        fresh = dict(version=3, league='B', rows={}, fetched={})
        retain_categories(fresh, self.cache, time.time())
        self.assertFalse(fresh['rows'])
        fresh['league'] = 'A'
        retain_categories(fresh, self.cache, time.time())
        self.assertNotIn('greatershard', fresh['rows'])
        self.assertIn('上次报价', identify('Chaos Orb', fresh)[0])
