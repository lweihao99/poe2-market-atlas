import {createRoot as create_root} from 'react-dom/client'
import {useEffect as use_effect,useState as use_state,useMemo as use_memo,useRef as use_ref} from 'react'
import {GameplayUtilities} from './components/GameplayUtilities'
import {BossingROITracker} from './components/BossingROITracker'
import {CraftingEVCalculator} from './components/CraftingEVCalculator'
import {UnidGamblePanel} from './components/UnidGamblePanel'
import {ArbitrageRadar} from './components/ArbitrageRadar'
import {MarketSpikeAlerts} from './components/MarketSpikeAlerts'
import {league,get_market,apply_prices,clear_prices,get_alerts} from './lib/api'
import {QuickSearchModal} from './components/QuickSearchModal'
const panels={'刷图与仓库':GameplayUtilities,'首领收益':BossingROITracker,'做装成本':CraftingEVCalculator,'未鉴定估值':UnidGamblePanel,'套利雷达':ArbitrageRadar,'价格提醒':MarketSpikeAlerts}
const panel_ids=['map','boss','craft','unid','radar','alerts']
function active_panel(){return Object.keys(panels)[panel_ids.indexOf(location.hash.slice(1))]||'刷图与仓库'}
function atlas_app(){
 const [notice,set_notice]=use_state(()=>new URLSearchParams(location.search).has('season_changed'))
 use_effect(()=>{
  if(!notice)return
  const url=new URL(location.href)
  url.searchParams.delete('season_changed')
  history.replaceState(history.state,'',url)
 },[notice])
 const [active,set_active]=use_state(active_panel)
 use_effect(()=>{
  const change=()=>set_active(active_panel())
  window.addEventListener('hashchange',change)
  return ()=>window.removeEventListener('hashchange',change)
 },[])
 const [focus,set_focus]=use_state('')
 const [loading,set_loading]=use_state(true)
 const [error,set_error]=use_state('')
 const [market,set_market]=use_state({items:[],rates:{},missing:[]})
 const [revision,set_revision]=use_state(0)
 const refresh_local=async()=>set_revision(value=>value+1)
 const pending=use_ref(false)
 const [clock,tick]=use_state(Date.now)
 const refresh=async()=>{
  if(pending.current)return
  pending.current=true
  set_loading(true)
  try{set_market(await get_market());set_error('')}catch(reason){set_error(reason.message||'读取失败，请重试')}
  finally{pending.current=false;tick(Date.now());set_loading(false)}
 }
 use_effect(()=>{refresh()},[])
 use_effect(()=>{
  const wake=()=>{
   const now=Date.now()
   tick(now)
   if(!document.hidden&&(!market.oldest||now-market.oldest>=50*60000))refresh()
  }
  const timer=setInterval(wake,60000)
  document.addEventListener('visibilitychange',wake)
  return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',wake)}
 },[market.oldest])
 const expired=market.oldest&&clock-market.oldest>=3600000
 const items=use_memo(()=>apply_prices(market.items),[market,revision])
 const rates=market.rates
 const overrides=items.filter(row=>row.price_source==='manual')
 const alerts=expired?[]:get_alerts(market.items,rates)
 const [search_open,set_search_open]=use_state(false)
 const inspect_item=name=>{set_search_open(false);set_focus(name);location.hash='alerts'}
 if(!market.oldest)return <main className="studio-main studio-loading"><div className="studio-spinner"/><a href="/#market">← 市场行情</a><h1>异界工具 · {league}</h1><p role="status">{error||'正在校验赛季报价与汇率…'}</p><button disabled={loading} onClick={refresh}>重新获取</button></main>
 const panel=panels[active]
 const props={initialPresetId:new URLSearchParams(location.search).get('jewel')||undefined,league,items:active==='价格提醒'||active==='套利雷达'?market.items:items,rates,baseCurrency:'exalted',token:'',onLoadMock:refresh,loading,onMarketUpdated:refresh_local,alerts,leagues:[league],onAlertsChanged:refresh_local,onJumpToAlert:inspect_item,initialFocusItem:focus}
 return <main className="studio-main" data-panel={active}>
 {notice&&<p role="status" className="text-sm text-amber-200">原赛季已不在行情列表，已切换至 {league}，旧账本仍按赛季保留。 <button className="sample-link" onClick={()=>set_notice(false)}>知道了</button></p>}
 <header className="studio-bar"><span>异界工具　/　{active}</span>
 <select aria-label="异界赛季" value={league} onChange={event=>{localStorage.setItem('poe2-league',event.target.value);location.assign('/atlas.html?league='+encodeURIComponent(event.target.value)+location.hash)}}>{(market.seasons.length?market.seasons:[league]).map(name=><option key={name}>{name}</option>)}</select></header>
 <div className="studio-title"><h1>{active}</h1>
 <div><button onClick={()=>set_search_open(true)}>搜索物品</button><button disabled={loading} onClick={refresh}>{loading?'正在同步…':'刷新行情'}</button></div></div>
 <QuickSearchModal open={search_open} league={league} items={items} rates={rates} baseCurrency="exalted" onClose={()=>set_search_open(false)} onInspectItem={inspect_item} onQuickAlert={item=>inspect_item(item.name)}/>
 <details className="studio-sources"><summary><i/> {rates.divineToExalted.toFixed(2)} EX / div　·　{market.covered}/{market.total} 类行情　·　{new Date(market.oldest).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})} 更新{market.missing.length?' · 部分缺价':''}</summary>
 <div role="status" className="text-sm text-slate-300 leading-6 rounded-lg p-4 bg-[#161c26]">
 {error||('poe.ninja · '+market.items.length+' 项参考价 · 报价满 50 分钟自动刷新 · 提醒和记录仅保存在此浏览器')}
 {market.missing.length>0&&<details><summary className="text-amber-300 cursor-pointer">{market.missing.length} 个分类缺少报价或汇率</summary>{market.missing.join(' / ')}</details>}
 <p>行情覆盖 {market.covered}/{market.total} 类 · 最早采集 {new Date(market.oldest).toLocaleString('zh-CN')} · 已按底材拆分 {market.conflicts} 个同名物品</p>
 <p>1 神圣 ≈ {rates.divineToExalted.toFixed(2)} 崇高 · 1 混沌 ≈ {rates.chaosToExalted.toFixed(2)} 崇高</p>

 </div>
 <p className="text-sm text-amber-300">做装指引不自动填补缺价。高级试算使用自设概率和替代价。套利雷达对照官方小时成交与市场参考价。异动优先读取同赛季云端快照，手动定价不触发提醒。</p>
 </details>
 {overrides.length>0&&<details className="studio-sources"><summary>{overrides.length} 项手动定价 · 查看原价或恢复行情</summary>
  <div className="av-panel">{overrides.map(row=>{
   const live=market.items.find(item=>item.normalized_name===row.normalized_name)
   return <div key={row.normalized_name} className="av-line"><div><b>{row.name} · {row.avg_price} {row.unit}</b>
    <small>手填于 {new Date(row.updated_at).toLocaleString('zh-CN')} · {live?Number(live.avg_price.toPrecision(5))+' EX 市场参考':'暂无市场参考'}
    {clock-Date.parse(row.updated_at)>=72*3600000?' · 超过 72 小时，请核价':''}</small></div>
    <button onClick={()=>{clear_prices(row.name);refresh_local()}}>恢复行情</button></div>
  })}
  <button onClick={()=>{if(window.confirm('清除本赛季全部手动定价并恢复行情？')){clear_prices();refresh_local()}}}>清除本赛季手动定价</button></div>
 </details>}
 {error&&!expired&&<p role="alert">{error} · 暂用一小时内的行情，稍后自动重试。</p>}
 {expired?<p role="alert">上次快照已超过一小时，暂停计算和提醒。{error||'正在刷新…'}</p>:<div className="studio-tool">{React.createElement(panel,props)}</div>}
 <footer className="text-xs text-slate-400">基于 <a href="https://github.com/lweihao99/poe2-atals">lweihao99 / poe2-atals</a> · MIT<details><summary>许可说明</summary><pre className="whitespace-pre-wrap">{license_text}</pre></details></footer>
 </main>
}
import React from 'react'
import license_text from '../license.txt'
create_root(document.getElementById('root')).render(React.createElement(atlas_app))
