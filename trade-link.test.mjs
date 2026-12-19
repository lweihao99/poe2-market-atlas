import test from 'node:test';
import assert from 'node:assert/strict';
import {trade_link,build_trade_query,filter_role} from './public/advisor.js';
test('missing stat data still permits an explicit base search',()=>{
 const search_url=new URL(trade_link('Runes of Aldur',{source_type:'peer_reference',base:'Mnemonic Ring',rarity:'RARE'}));
 assert.equal(JSON.parse(search_url.searchParams.get('q')).query.type,'Mnemonic Ring');
});
test('verified stat filters and league are carried into trade URL',()=>{
 const candidate_row={source_type:'peer_reference',trade_search:{complete:true,league:'Runes of Aldur',query:{query:{type:'Mnemonic Ring',stats:[{type:'and',filters:[{id:'explicit.stat_1050105434',value:{min:268,max:268}}]}]}}}};
 const search_url=new URL(trade_link('Runes of Aldur',candidate_row));
 assert.equal(decodeURIComponent(search_url.pathname),'/trade2/search/poe2/Runes of Aldur');
 assert.equal(JSON.parse(search_url.searchParams.get('q')).query.stats[0].filters[0].value.min,228);
 assert.equal(trade_link('Forbidden Rites',candidate_row),null);
});
test('a listing from a different season must not override report season',()=>{
 assert.equal(trade_link('Runes of Aldur',{source_type:'listing_input',source_url:'https://www.pathofexile.com/trade2/search/poe2/Forbidden%20Rites/abc'}),null);
});

test('flexible filters preserve mechanics, omit vanity and allow better rolls',()=>{
 const search_data={conditions:['+50 to Spirit','+268 to maximum Mana','18% increased Rarity of Items found','-20% reduced effect'],query:{query:{stats:[{filters:[{id:'a',value:{min:50,max:50}},{id:'b',value:{min:268,max:268}},{id:'c',value:{min:18,max:18}},{id:'d',value:{min:-20,max:-20}}]}]}}};
 const filters=build_trade_query(search_data).query.stats[0].filters;
 assert.equal(filters.length,3);
 assert.deepEqual(filters[0].value,{min:50});
 assert.deepEqual(filters[1].value,{min:228});
 assert.deepEqual(filters[2].value,{min:-20,max:-20});
 assert.equal(search_data.query.query.stats[0].filters[1].value.min,268);
 assert.equal(filter_role('Grants Level 20 Arc'),'core');
 assert.equal(build_trade_query(search_data,0.85,['skip','skip','skip','skip']),null);
 assert.equal(build_trade_query(search_data,0.7,['core','flex','skip','skip']).query.stats[0].filters[1].value.min,188);
});

test('unmapped essential mods do not block the remaining search conditions',()=>{
 const candidate_row={base:'Solar Amulet',trade_search:{league:'Runes of Aldur',unmapped:['+50 to Spirit'],conditions:['+100 to maximum Mana'],query:{query:{type:'Solar Amulet',stats:[{type:'and',filters:[{id:'explicit.mana',value:{min:100,max:100}}]}]}}}};
 const search_url=new URL(trade_link('Runes of Aldur',candidate_row));
 assert.equal(JSON.parse(search_url.searchParams.get('q')).query.stats[0].filters[0].value.min,85);
 assert.equal(JSON.parse(new URL(trade_link('Runes of Aldur',candidate_row,0.85,['skip'])).searchParams.get('q')).query.stats[0].filters.length,0);
});

test('all generated searches use Instant Buyout even with older online-only reports',()=>{
 const candidate_row={base:'Solar Amulet',trade_search:{league:'Runes of Aldur',conditions:['+100 to maximum Mana'],query:{query:{status:{option:'online'},type:'Solar Amulet',stats:[{filters:[{id:'explicit.mana',value:{min:100,max:100}}]}]}}}};
 for(const roles of [[],['skip']])assert.equal(JSON.parse(new URL(trade_link('Runes of Aldur',candidate_row,0.85,roles)).searchParams.get('q')).query.status.option,'securable');
 assert.equal(JSON.parse(new URL(trade_link('Runes of Aldur',{base:'Solar Amulet'})).searchParams.get('q')).query.status.option,'securable');
});
