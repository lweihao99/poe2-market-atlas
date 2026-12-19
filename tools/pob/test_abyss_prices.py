import json
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import patch

import overlay_prices as prices
import overlay_labels as labels
from atlas_overlay import parse_copy
from companion import recheck_quotes


class abyss_prices(unittest.TestCase):
    def setUp(self):
        self.now=time.time()
        self.cache=dict(league='Current',time=self.now,divine=200,fetched={'Ritual':self.now,'Abyss':self.now},rows={})
        self.items=[
            ('Omen of the Sovereign','至高预兆','領主之兆','Ritual'),
            ('Omen of the Liege','领主预兆','諸侯之兆','Ritual'),
            ('Omen of Abyssal Echoes','深渊回响预兆','深淵迴響之兆','Ritual'),
            ("Tecrod's Gaze",'测试凝视','測試凝視','Abyss')]
        for index,(title,_,_,kind) in enumerate(self.items):
            self.cache['rows'][prices.clean(title)]=[[title,'',index+1,False,200,kind,'']]
        self.pairs=[[name,'',alias,''] for name,cn,tw,_ in self.items for alias in (cn,tw)]

    def test_cross_category_locales_and_stack(self):
        prices.localize(self.cache,self.pairs)
        for index,(title,cn,tw,_) in enumerate(self.items):
            for alias in (title,cn,tw):
                result,reason,_=parse_copy('稀有度：通貨\n'+alias+'\n--------\n堆疊數量：3/10',self.cache)
                self.assertEqual(reason,'matched')
                self.assertEqual(result[2],title)
                self.assertTrue(result[0].endswith(' ≈ '+str(3*(index+1))+' ex'),result[0])
        rows=[dict(name='領主之兆',rarity='通貨',league=league,resolved=0) for league in ['Current','Past']]
        recheck_quotes(rows,self.cache)
        self.assertEqual(rows[0]['retry_price'],'单价 1 ex')
        self.assertFalse(rows[0]['resolved'])
        self.assertNotIn('retry_price',rows[1])
        self.cache['fetched']['Ritual']-=8000
        self.assertEqual(parse_copy('稀有度：通貨\n領主之兆',self.cache)[1],'stale')

    def test_hot_reload_rejects_ambiguous_names(self):
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/'overlay-labels.json'
            with patch.object(prices,'label_file',path):
                path.write_text(json.dumps({'groups':{'tw':self.pairs}}))
                self.assertEqual(prices.identify('領主之兆',self.cache,exact=True)[2],'Omen of the Sovereign')
                path.write_text(json.dumps({'groups':{'tw':self.pairs+[['Omen of the Liege','','領主之兆','']]}}))
                self.cache['_label_check']=0
                self.assertIsNone(prices.identify('領主之兆',self.cache,exact=True))
                self.assertTrue(prices.identify('諸侯之兆',self.cache,exact=True))

    def test_upgrade_refreshes_new_directories_by_route(self):
        with tempfile.TemporaryDirectory() as directory:
            folder=Path(directory)
            path=folder/'overlay-labels.json'
            path.write_text(json.dumps(dict(updated=self.now,groups={'other':[]})))
            for index,language in enumerate(['us','cn','tw']):
                rows=self.items[:3]
                if index:rows.reverse()
                data=''.join(f'<div class="flex-grow-1 ms-2"><a class="whiteitem Omen" href="/{language}/{item[0].replace(" ","_")}">{item[index]}</a>' for item in rows)
                (folder/(language+'-Omen')).write_text(data,encoding='utf8')
            with patch.object(labels,'pages',{'Omen':3}),patch.object(labels,'download',side_effect=AssertionError):
                labels.refresh_labels(folder,threading.Event(),self.now)
            result=json.loads(path.read_bytes())['groups']
            self.assertIn('other',result)
            self.assertIn(['Omen of the Sovereign','','領主之兆',''],result['Omen-tw'])
