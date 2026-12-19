import test from 'node:test';
import assert from 'node:assert/strict';
import {build_catalog,select_builds,cost_profiles,freshness_status,render_cost_freshness} from './public/build-catalog.js';
test('recommendations filter by mechanism and skill, then rank by chosen goal',()=>{
 assert.equal(select_builds('all','survival')[0].id,'ed_lich');
 assert.equal(select_builds('all','leveling')[0].id,'ed_lich');
 assert.equal(select_builds('图腾','mapping',' ARC ')[0].id,'arc_totems');
 assert.equal(select_builds('召唤指令','mapping','arc').length,0);
 assert.deepEqual(select_builds('远程攻击','bossing').map(build_row=>build_row.type),['远程攻击','远程攻击']);
 assert.ok(build_catalog.every(build_row=>build_row.scores.length===4&&build_row.scores.every(score_value=>score_value>=1&&score_value<=10)&&build_row.reasons.length===4&&build_row.guide&&build_row.updated));
});
test('cost ranking keeps unknown budgets last and filters entry gates',()=>{
 assert.equal(select_builds('all','budget').at(-1).id,'djinn');
 assert.equal(select_builds('all','balanced').at(-1).id,'djinn');
 assert.deepEqual(select_builds('all','budget','','low').map(build_row=>build_row.id),['ed_lich','ice_shot']);
 assert.equal(select_builds('all','budget','','gated')[0].id,'tactician');
 assert.equal(cost_profiles.djinn.entry_score,null);
 const cost_html=render_cost_freshness(build_catalog.find(build_row=>build_row.id==='tactician'));
 assert.match(cost_html,/当前赛季启动总价：<b>待核价/);
 assert.match(cost_html,/15–20 神圣石/);
 assert.match(cost_html,/不是当前报价，不计入预算匹配/);
});
test('review expiry is independent of author update and does not claim compatibility',()=>{
 assert.equal(freshness_status('2026-07-21','2026-11-29','2026-11-30T12:00:00Z').review_current,true);
 assert.equal(freshness_status('2026-11-29','2026-11-29','2026-12-14T12:00:00Z').review_current,false);
 assert.equal(freshness_status('invalid','invalid').review_current,false);
 assert.equal(select_builds('all','balanced','','all','recent','2026-12-14T12:00:00Z').length,0);
 assert.match(render_cost_freshness(build_catalog[0]),/版本／赛季兼容性：待验证/);
});

test('stage evidence never crosses seasons or substitutes leveling for endgame',async()=>{
 const {catalog_stage_reports,render_catalog_evidence}=await import('./public/build-catalog.js');
 const {catalog_samples}=await import('./public/catalog-sample.js');
 const sample_data=catalog_samples[0];
 assert.equal(catalog_stage_reports('arc_totems','Other',[sample_data]).length,0);
 assert.equal(catalog_stage_reports('ice_shot',sample_data.league,[sample_data]).length,0);
 const matched_rows=catalog_stage_reports('arc_totems',sample_data.league,[sample_data]);
 assert.equal(matched_rows[0].catalog_evidence.stage,'leveling');
 const html_text=render_catalog_evidence('arc_totems',sample_data.league,[sample_data],Date.parse(sample_data.generated_at)+7*3600000);
 assert.match(html_text,/结果需重算/);
 assert.match(html_text,/不能据此证明终局可用/);
 assert.match(html_text,/完整启动造价：待核价/);
 assert.match(html_text,/自定义修正/);
});

import {guide_active,parse_video_guides,parse_vault_index,collect_guides,visible_guides,season_guides} from './season-guides.js'
import {filter_guides} from './public/season-discovery.js'

const guide_now=Date.parse('2026-12-17T12:00:00Z')
const guide_league='Crystal Shores'
const video_fixture='<h1>PoE 2 Builds – 2.4 Crystal Shores</h1><span class="build-card-tag--date build-card-date-slot">2d ago</span><div class="build-card" data-class-slug="duelist"><div class="build-card-portrait"><img alt="Master-at-Arms"></div><a href="https://www.youtube.com/watch?v=12ab34cd56e" class="build-card-title">Cyclone Build Guide</a><span class="build-card-tag--version build-card-tag--version-current">2.4 Crystal</span><a class="build-card-tag--author">Alice &amp; Bob</a><a href="https://invalid.site/" class="build-card-tag--ext">Invalid</a></div>'
const vault_fixture='<a href="/poe2/guides/crystal-shores">Crystal Shores</a><a href="/poe2/guides/release">2.4 Release</a><a data-slug="witch" href="/poe2/witch/">Witch</a><a href="/poe2/witch/lich/minions"><div class="GuideCard_guideCardTitle__abc">Minion Leveling Guide (Patch 2.4.1)</div></a><a href="/poe2/witch/lich/old"><div class="GuideCard_guideCardTitle__abc">Old Guide (Patch 2.3.8)</div></a>'
const detail_fixture='<p class="AuthorInfo_authorName__abc">Nora</p> Updated: <time dateTime="2026-12-15T10:00:00Z"></time>'
const serve_guide=async url=>url.includes('poebuilds.cc')?video_fixture:url.endsWith('minions')?detail_fixture:vault_fixture
test('season detection excludes permanent, special and hardcore leagues',()=>{
 assert.equal(guide_active(['Standard','Early Access','Hardcore','HC Test','SSF Test','Test'].map(id=>({id}))),'Test')
 assert.equal(guide_active([{id:'Standard'}]),undefined)
})
test('real source shapes require matching league, patch, date and safe destinations',async()=>{
 const packet=await collect_guides(guide_league,null,guide_now,serve_guide)
 assert.equal(packet.rows.length,2)
 assert.equal(packet.patch,'2.4')
 assert.equal(packet.rows.find(row=>row.updated).author,'Nora')
 assert.equal(packet.rows.find(row=>row.published).author,'Alice & Bob')
 assert.equal(packet.rows.find(row=>row.published).extra,undefined)
 assert.equal(filter_guides(packet,guide_league,{query:'女巫 nora',stage:'leveling'},guide_now).length,1)
 assert.equal(filter_guides(packet,guide_league,{days:1},guide_now).length,0)
 assert.equal(filter_guides(packet,'Standard',{},guide_now).length,0)
 assert.equal(filter_guides(packet,'HC Crystal Shores',{},guide_now).length,2)
 assert.throws(()=>parse_vault_index(vault_fixture,'Other'),/season/)
 assert.throws(()=>parse_video_guides(video_fixture.replace('2d ago','14d ago'),guide_league,guide_now),/empty/)
 assert.throws(()=>parse_video_guides(video_fixture.replace('2.4 Crystal</span>','1.9 Crystal</span>'),guide_league,guide_now),/empty/)
})
test('season and patch rollovers do not inherit stale rows or manufacture update dates',async()=>{
 const packet=await collect_guides(guide_league,null,guide_now,serve_guide)
 const later=guide_now+3600000
 const refreshed=await collect_guides(guide_league,packet,later,serve_guide)
 assert.equal(refreshed.rows.find(row=>row.published).published,packet.rows.find(row=>row.published).published)
 const new_season=await collect_guides('Marble Shores',packet,later,serve_guide)
 assert.equal(new_season.rows.length,0)
 const source=async url=>(await serve_guide(url)).replaceAll('Crystal','Marble').replaceAll('2.4','2.5')
 const next=await collect_guides('Marble Shores',packet,later,source)
 assert.equal(next.patch,'2.5')
 assert.equal(next.rows.length,2)
 const expired=await collect_guides(guide_league,null,guide_now,async url=>(await serve_guide(url)).replace('2026-12-15','2026-11-15'))
 assert.equal(expired.rows.length,1)
})
test('patch changes are monotonic within a season while sources update out of sync',async()=>{
 const first=await collect_guides(guide_league,null,guide_now,serve_guide)
 const changed=async url=>url.includes('poebuilds.cc')?video_fixture:(await serve_guide(url)).replaceAll('2.4','2.10')
 const later=await collect_guides(guide_league,first,guide_now+3600000,changed)
 assert.equal(later.patch,'2.10')
 assert.equal(later.failures.video,'version')
 assert.deepEqual(later.rows.map(row=>row.author),['Nora'])
 const stale=await collect_guides(guide_league,later,guide_now+7200000,serve_guide)
 assert.equal(stale.patch,'2.10')
 assert.ok(stale.rows.every(row=>row.patch.startsWith('2.10.')))
})
test('unrelated videos and mismatched versions are excluded even with companion links',()=>{
 const fixture=video_fixture.replace('https://invalid.site/','https://mobalytics.gg/poe-2/builds/example')
 for(const title of ['How to find a pet','PoE 2 Patch 2.3.8b Build Guide','[2.3] Starter']) {
  assert.throws(()=>parse_video_guides(fixture.replace('Cyclone Build Guide',title),guide_league,guide_now),/empty/)
 }
 assert.equal(parse_video_guides(fixture.replace('Cyclone','2.9 million DPS Cyclone'),guide_league,guide_now).rows.length,1)
})
test('a failed source retains only same-season records for at most 48 hours',async()=>{
 const packet=await collect_guides(guide_league,null,guide_now,serve_guide)
 const stale=await collect_guides(guide_league,packet,guide_now+3600000,async()=>{throw Error('offline')})
 assert.equal(stale.success,guide_now)
 assert.equal(stale.rows.length,2)
 assert.equal(visible_guides(stale,guide_now+48*3600000).length,0)
 assert.equal(visible_guides({...packet,rows:packet.rows.map(row=>({...row,updated:guide_now-14*86400000}))},guide_now).length,0)
})
test('hourly collection is deduplicated and writes to season-specific storage',async()=>{
 const saved=new Map()
 const env={DB:{prepare:()=>({bind:(owner,kind,league,value)=>({first:async()=>saved.get(league),run:async()=>saved.set(league,{value})})})}}
 const original_fetch=globalThis.fetch
 let calls=0
 try{
  globalThis.fetch=async url=>{calls++;return new Response(await serve_guide(url))}
  await Promise.all([season_guides(env,guide_league,guide_now),season_guides(env,guide_league,guide_now)])
  assert.equal(calls,4)
  assert.equal(saved.size,1)
  await season_guides(env,guide_league,guide_now+1000,true)
  assert.equal(calls,4)
  await season_guides(env,guide_league,guide_now+3600000)
  assert.equal(calls,8)
  const old=JSON.parse(saved.get(guide_league).value)
  delete old.revision
  old.rows.push({...old.rows[0],url:'https://pobb.in/old'})
  saved.set(guide_league,{value:JSON.stringify(old)})
  const renewed=await season_guides(env,guide_league,guide_now+3601000)
  assert.equal(renewed.rows.length,2)
  assert.equal(calls,12)
 }finally{globalThis.fetch=original_fetch}
})

import {rank_trials,score_trial} from './public/season-ranking.js'
import {current_trials} from './season-guides.js'
const share_a='https://poe.ninja/poe2/pob/abcd'
const share_b='https://pobb.in/abcd'
const mock_guides=[{share:share_a},{share:share_b}]
function mock_trial(share,cost){
 const stats={CombinedDPS:20000,TotalEHP:15000,PhysicalMaximumHitTaken:4000,FireMaximumHitTaken:9000,ColdMaximumHitTaken:9000,
  LightningMaximumHitTaken:9000,FireResist:75,ColdResist:75,LightningResist:75,ChaosResist:20,
  SpiritUnreserved:2,ManaUnreserved:300,Speed:3,EffectiveMovementSpeedMod:1.3}
 return {share,hash:share,selected:true,received:guide_now,parts:[{unit:cost,count:1,at:guide_now}],map:{...stats},boss:{...stats},flags:{Area:true}}
}
test('season ranking requires actual share links even when another source comes first',()=>{
 const combined=video_fixture.replace('</div><a href="https://www.youtube','</div><a href="'+share_b+'" class="build-card-tag--ext">share</a><a href="'+share_a+'" class="build-card-tag--ext">ninja</a><a href="https://www.youtube')
 assert.equal(parse_video_guides(combined,guide_league,guide_now).rows[0].share,share_a)
 assert.equal(parse_video_guides(video_fixture,guide_league,guide_now).rows[0].share,undefined)
})
test('budget, preference, reserve, repeated codes and unavailable prices change eligibility',()=>{
 const clear=mock_trial(share_a,3),boss=mock_trial(share_b,8)
 clear.flags.Movement=true
 clear.map.Speed=6
 boss.boss.CombinedDPS=150000
 const ranked=(budget,reserve,focus)=>rank_trials(mock_guides,[boss,clear,clear],budget,reserve,focus,guide_now)
 assert.equal(ranked(10,0,'boss')[0].trial.share,share_b)
 assert.equal(ranked(10,0,'clear')[0].trial.share,share_a)
 assert.deepEqual(ranked(10,3,'boss').map(row=>row.priority),[0,1])
 assert.equal(ranked(2,0,'clear').length,2)
 delete clear.parts[0].unit
 assert.equal(ranked(10,0,'clear')[1].priority,2)
 assert.equal(rank_trials([], [boss],10,0,'clear',guide_now).length,0)
})
test('expired quotes, author overrides, bad spirit, swap or minions cannot lead a budget',()=>{
 const row=mock_trial(share_a,2)
 assert.equal(score_trial(row,guide_now).blocked.length,0)
 for(const change of [{custom:true},{swap:true},{flags:{Minion:true}},{boss:{...row.boss,SpiritUnreserved:-1}},
  {parts:[{unit:1,count:1,at:guide_now,thin:true}]},{parts:[]},{missing_books:['UniqueJewels']}]){
  assert.ok(score_trial({...row,...change},guide_now).blocked.length)
 }
 assert.ok(score_trial(row,guide_now+7200001).blocked.length)
 assert.equal(score_trial({...row,flags:{Minion:true}},guide_now).scores.boss,undefined)
})
test('reports are isolated by league, patch, current share and time',()=>{
 const packet={league:guide_league,patch:'2.4',rows:[{share:share_a,published:guide_now,seen:guide_now,patch:'2.4'}]}
 const stored={league:guide_league,patch:'2.4',trials:[mock_trial(share_a,2),mock_trial(share_b,3)]}
 assert.equal(current_trials(packet,stored,guide_now).length,1)
 for(const change of [{league:'Another'},{patch:'2.5'},{rows:[]}]){
  assert.equal(current_trials({...packet,...change},stored,guide_now).length,0)
 }
 assert.equal(current_trials(packet,stored,guide_now+21600001).length,0)
})
