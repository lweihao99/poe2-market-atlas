import {createElement as create_element} from 'react'
import {drop_ledger} from './DropLedger'
import {boss_pages,boss_location,boss_path} from '../lib/boss_navigation.mjs'
import {ticket_board} from './TicketBoard'
import {season_simulator,read_config} from './SeasonSimulator'
import {format_boss_price,reviewed_sample} from '../lib/season_sim.mjs'
import {useEffect as use_effect,useState as use_state} from 'react'
import catalog from '../lib/boss_catalog.json'
import snapshots from '../lib/boss_samples.json'
import {buildTrade2SearchUrl as trade_link} from '../lib/poe2Tools'
import {convertPrice as convert_price} from '../shared/types'

const sheet='https://docs.google.com/spreadsheets/d/1IRxCqGEqWe3IuwZAjbDbdnTSe_LFwf8Xf3rT_LrR_Ds/edit?gid='
const season_name='Conquerors of Wraeclast'
const season_link='https://www.poe2wiki.net/wiki/Conquerors_of_Wraeclast'
const stamp=(time)=>new Date(time).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})
function Sample_panel({entry,evidence,league}){
 const samples=evidence?.samples??snapshots[entry.key]??[]
 const current=evidence?.wiki_at&&Date.now()-evidence.wiki_at<48*3600000
 const names=evidence?.names??[]
 const extra=names.filter(name=>!entry.names.includes(name))
 const changed=entry.names.filter(name=>!names.includes(name)&&!['Sevira\'s Devotion','Sevira\'s Malice'].includes(name))
 return <section className="space-y-3 rounded-xl border border-slate-700 bg-slate-900 p-4 text-sm">
  <div className="flex flex-wrap gap-3 justify-between"><strong>掉落依据与社区样本</strong>
   <div className="flex gap-4 text-amber-300"><a target="_blank" rel="noreferrer" href={entry.link}>{entry.names.length?'PoE 2 Wiki ↗':'PoE2DB ↗'}</a>
   {!!entry.gid&&<a target="_blank" rel="noreferrer" href={sheet+entry.gid}>Prohibited Library ↗</a>}</div>
  </div>
  <div className="text-slate-300 text-xs leading-6">
   {entry.names.length>0&&<p>{evidence?.wiki_at?(evidence.via_helper?'Wiki · 本机同步 ':'Wiki 最近读取 ')+stamp(evidence.wiki_at)+(current?'':' · 已过期'):'资料快照 · 2026-12-16'}{evidence?.samples_at?' · 样本表最近读取 '+stamp(evidence.samples_at):entry.gid?' · 使用存档样本':''}
   {evidence?.missing?.length?' · '+evidence.missing.join(' / ')+' 更新失败，保留上次资料':evidence===null?' · 正在核对来源':''}</p>}
   {entry.history&&<p>历史资料 · {entry.history}。不同来源可能重叠，不合并计数。</p>}
   <p>{reviewed_sample(entry,league,evidence)?'已有通过筛选的主池样本。':'尚无通过筛选的本赛季击杀率。'}历史样本不自动写入模型。</p>
  </div>
  {names.length>0&&(extra.length>0||changed.length>0)&&<details><summary className="cursor-pointer">来源差异 · 待核对</summary>
   {extra.length>0&&<p className="mt-2 text-xs">资料页其他物品或条件 · {extra.join('、')}</p>}
   {changed.length>0&&<p className="mt-2 text-xs">本次未识别 · {changed.join('、')}</p>}</details>}
  {samples.map((sample,index)=><details key={index} className="rounded-lg bg-slate-800 p-3">
    <summary className="cursor-pointer">v{sample.version} · {sample.tier||'难度未注明'} · {sample.runs?sample.runs+' 场 / ':''}{sample.total} 件 · 掉落构成</summary>
    <p className="text-xs text-slate-400 my-2">分母为总掉落件数，单场可产出多件。仅展示原表可核对的主池，未列明 {sample.total-sample.known} 件。</p>
    {sample.counts.map(row=><div key={row.label} className="grid grid-cols-2 py-1 text-xs"><span>{row.label}</span><span className="text-right">{row.hits} / {sample.total} · {(100*row.hits/sample.total).toFixed(1)}%</span></div>)}
  </details>)}
 </section>
}

import {jewel_catalog} from '../lib/jewel_catalog.mjs'
import {sale_options,identify_decision} from '../lib/identify.mjs'

export function Boss_guide({items,league,rates,open_model,open_classic,models}){
 const [books,set_books]=use_state({})
 const [use_unid,set_unid]=use_state(false)
 use_effect(()=>{
  let active=true
  async function load_books(){
   const rows=await Promise.all(['unidentified','standard','corrupted'].map(async variant=>{
    try{
     const reply=await fetch('/api/jewel-prices?league='+encodeURIComponent(league)+'&variant='+variant,{cache:'no-store'})
     if(reply.ok)return [variant,await reply.json()]
    }catch{}
    return [variant,null]
   }))
   if(active)set_books(Object.fromEntries(rows))
  }
  load_books()
  const timer=setInterval(load_books,3600000)
  return ()=>{active=false;clearInterval(timer)}
 },[league])
 const ex=value=>format_boss_price(value,rates.divineToExalted)
 const current=/^(?:HC )?Conquerors of Wraeclast$/i.test(league)
 const selection_key='boss-selection:v1:'+league
 function read_location(){
  let preferred_key
  try{preferred_key=sessionStorage.getItem(selection_key)}catch{}
  return boss_location(location.search,catalog,preferred_key,current?7:0)
 }
 const [{index,page},set_location]=use_state(read_location)
 use_effect(()=>{
  const restore=()=>{if(location.hash==='#boss')set_location(read_location())}
  window.addEventListener('popstate',restore)
  return ()=>window.removeEventListener('popstate',restore)
 },[])
 use_effect(()=>{try{sessionStorage.setItem(selection_key,catalog[index].key)}catch{}},[index,selection_key])
 function navigate(next_page,next_index=index){
  if(page!==next_page||index!==next_index){
   history.replaceState(history.state,'',boss_path(location.href,page,catalog[index]))
   history.pushState(null,'',boss_path(location.href,next_page,catalog[next_index]))
   set_location({index:next_index,page:next_page})
  }
  requestAnimationFrame(()=>{
   const bar=document.getElementById('boss-navigation')
   if(bar&&bar.getBoundingClientRect().top<=80)bar.parentElement.scrollIntoView({block:'start'})
  })
 }
 use_effect(()=>{
  const focus=event=>{
   const target=boss_location(event.detail,catalog,catalog[index].key,index)
   navigate(target.page,target.index)
  }
  window.addEventListener('boss-focus',focus)
  return ()=>window.removeEventListener('boss-focus',focus)
 },[index,page])
 function set_index(next_index){navigate(page,next_index)}
 const entry=catalog[index]
 const [configs,set_configs]=use_state(()=>Object.fromEntries(catalog.map(row=>[row.key,read_config('boss-scenario:v1:'+league+':'+row.key)])))
 function set_config(update_config){
  set_configs(prev=>({...prev,[entry.key]:typeof update_config==='function'?update_config(prev[entry.key]):update_config}))
 }
 const [evidence,set_evidence]=use_state({})
 const [cached_samples,set_cached_samples]=use_state({})
 use_effect(()=>{
  let active=true
  async function load_samples(){
   try{
    const response=await fetch('/api/boss-evidence?scope=cached',{cache:'no-store'})
    if(!response.ok)return
    const data=await response.json()
    if(active)set_cached_samples(data.entries??{})
   }catch{}
  }
  load_samples()
  const timer=setInterval(load_samples,3600000)
  return ()=>{active=false;clearInterval(timer)}
 },[league])
 const [drafts,set_drafts]=use_state({})
 const draft=drafts[entry.key]??{}
 function update(key,value){set_drafts(old=>({...old,[entry.key]:{...old[entry.key],[key]:value}}))}
 use_effect(()=>{
  if(!entry.names.length)return
  let active=true
  async function check(){
   try{
    const response=await fetch('/api/boss-evidence?key='+entry.key,{cache:'no-store'})
    if(!response.ok)throw Error()
    const result=await response.json()
    if(active)set_evidence(old=>({...old,[entry.key]:{...result,key:entry.key}}))
   }catch{if(active)set_evidence(old=>({...old,[entry.key]:{key:entry.key,missing:['来源']}}))}
  }
  check()
  const timer=setInterval(check,3600000)
  return ()=>{active=false;clearInterval(timer)}
 },[entry.key])
 const [records,set_records]=use_state([])
 const [problem,set_problem]=use_state('正在读取私人记录…')
 const path='/api/boss-records?league='+encodeURIComponent(league)
 use_effect(()=>{
  let active=true
  async function load_private(){
   try{
    const reply=await fetch(path,{cache:'no-store'})
    const data=await reply.json()
    if(!reply.ok||data.league!==league||!Array.isArray(data.records))throw Error()
    if(active){set_records(data.records);set_problem('')}
   }catch{if(active)set_problem('私人记录暂不可用，请检查登录后刷新。')}
  }
  load_private()
  return ()=>{active=false}
 },[league])
 async function save(record){
  const reply=await fetch(path,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(record)})
  const data=await reply.json()
  if(!reply.ok||data.league!==league||data.key!==record.key||!data.revision)throw Error(data.error||'未确认写入，请刷新后核对')
  set_records(prev=>[data,...prev.filter(row=>row.key!==data.key||row.patch!==data.patch)])
  set_configs(prev=>({...prev,[data.key]:{...prev[data.key],patch:prev[data.key]?.patch||data.patch}}))
  return data
 }
 function apply(record){
  set_config(prev=>({...prev,mode:'personal',patch:record.patch}))
  navigate('sim')
 }
 const merged={...cached_samples,...evidence}
 for(const row of records){
  if((configs[row.key]?.patch===row.patch||!configs[row.key]?.patch&&!merged[row.key]?.personal))merged[row.key]={...merged[row.key],personal:row}
 }
 const book=merged[entry.key]??null
 const by_name=new Map(items.map(item=>[item.name,item]))
 function quote(name){
  const row=by_name.get(name)??by_name.get(name+' [Corrupted]')
  const value=row&&convert_price(row.avg_price,row.unit,'exalted',rates)
  return {row,value:Number.isFinite(value)&&value>0?value:null}
 }
 function item_line(name,qty=1){
  const {row,value}=quote(name)
  return <div key={name} className="flex justify-between gap-3 py-2 border-b border-slate-800 text-sm">
   <a className="hover:underline text-slate-200" target="_blank" rel="noreferrer" href={trade_link(league,{term:name,corrupted:row?.name.endsWith('[Corrupted]')||undefined})}>{qty>1?qty+' × ':''}{name} ↗</a>
   <span className="text-right tabular-nums text-amber-200">{row?.price_source==='manual'?'手填 · ':''}{row?.name.endsWith('[Corrupted]')?'腐化 · ':''}{ex(value==null?null:value*qty)}</span>
  </div>
 }
 const quantity=entry.key==='bodach'?5:1
 const tickets=entry.tickets.map(name=>quote(name).value)
 const cost=tickets.length&&tickets.every(value=>value!=null)?tickets.reduce((a,b)=>a+b,0)*quantity:null
 const paid=draft.cost?Number(draft.cost):cost
 const target=draft.target??entry.names[0]
 const value=quote(target).value
 const probability=draft[target]
 const valid=probability!=null&&probability!==''&&Number(probability)>=0&&Number(probability)<=100
 const seasonal=index===7||index>=14
 const legacy=models.find(model=>model.config.id===entry.key)
 const presets=jewel_catalog(items)
 const all_options=catalog.flatMap(row=>row.names).map(name=>sale_options(books,league,name,quote(name).row,presets))
 const options=all_options.filter(row=>entry.names.includes(row.name))
 const comparisons=options.filter(item=>item.unid||item.preset||item.finished)
 const covered=options.filter(item=>item.unid?.usable&&entry.main_pool?.includes(item.name))
 function reward(name){
  const found=all_options.find(item=>item.name===name)
  if(use_unid&&found?.unid?.usable)return {value:found.unid.low,unid:true}
  return quote(name)
 }
 function sale_row({name,preset,base,unid,finished,variant}){
  let record
  try{record=JSON.parse(localStorage.getItem('jewel-drafts-v2')||'{}')[JSON.stringify([league,preset?.id])]}catch{}
  const decision=identify_decision(unid,record,rates.divineToExalted)
  const link=trade_link(league,{term:name,baseType:base,unidentified:true,rarity:'unique',tradeStatus:'securable'})
  const outlier=unid?.usable&&quote(name).value&&Math.abs(unid.median/quote(name).value-1)>.5
  return <article key={name} className="border-t border-slate-700 py-3 space-y-2 text-sm">
   <div className="flex flex-wrap justify-between gap-2"><strong className="text-sm">{name}</strong><strong className="text-amber-200">{decision.label}</strong></div>
   <div className="grid grid-cols-2 gap-3">
    <div>未鉴定 · {unid?.listings??0} 条<p className="text-base">{unid?.usable?ex(unid.median):'待核价'}</p>{unid?.usable&&'中间 50% '+ex(unid.low)+' – '+ex(unid.high)}</div>
    <div>{variant==='corrupted'?'腐化':'普通'}成品参考 · {finished?.listings??0} 条<p className="text-base">{finished?.usable?ex(finished.median):'待核价'}</p>{finished?.usable&&'中间 50% '+ex(finished.low)+' – '+ex(finished.high)}</div>
   </div>
   <p className="text-slate-300">{decision.reason}。{decision.n&&'自鉴均值 '+ex(decision.mean)+'，去峰 '+ex(decision.stress)+'。'}{unid?.usable&&'自鉴净均值超过 '+ex(unid.median)+' 才划算。'}</p>
   {outlier&&<p className="text-amber-300">两种来源价差超过 50%，请核对当前挂单和物品状态。</p>}
   <div className="flex flex-wrap gap-4 text-amber-200"><a href={link} target="_blank" rel="noreferrer">未鉴定一口价 ↗</a>
    {preset&&<a href={'/atlas.html?league='+encodeURIComponent(league)+'&jewel='+encodeURIComponent(preset.id)+'#unid'}>分档鉴定试算 →</a>}</div>
  </article>
 }
 return <div className="boss-workspace">
  <div id="boss-navigation">
   <div className="boss-picker">
    <select aria-label="选择首领" value={index} onChange={event=>set_index(Number(event.target.value))}>{catalog.map((boss,i)=><option value={i} key={boss.key}>{boss.label}</option>)}</select>
    {[-1,1].map(step=><button type="button" key={step} aria-label={step<0?'上一位首领':'下一位首领'} onClick={()=>set_index((index+step+catalog.length)%catalog.length)}>{step<0?'‹':'›'}</button>)}
   </div>
   <nav aria-label="首领工具">{Object.entries(boss_pages).map(([id,label])=><button type="button" key={id} aria-pressed={page===id} onClick={()=>navigate(id)}>{label}</button>)}</nav>
  </div>
  {create_element(ticket_board,{index,page,navigate,select:next_index=>navigate('overview',next_index),set_config,league,models,quote:reward,rate:rates.divineToExalted,ex,book:merged,configs,unid:use_unid,toggle:set_unid,available:covered.length})}
  <div hidden={page!=='records'}>{create_element(drop_ledger,{entry,league,book:merged,records,save,apply,problem,select:set_index})}</div>
  <div id="encounter-info" hidden={page==='compare'}>
   <div className="min-w-0 space-y-4">
    <section hidden={page!=='overview'} className="bg-slate-900 rounded-xl p-4 space-y-3 border border-slate-700">
     <div className="flex flex-wrap justify-between gap-2"><h2 className="font-semibold text-lg">{entry.name}</h2>
      <button className="sample-link" onClick={index<7?()=>open_model(entry.key):open_classic}>经典模拟与记录 →</button></div>
     <p className="text-sm">{entry.access}</p>
     {seasonal&&!current&&<p className="text-amber-300">这是 {season_name} 的资料，下方行情来自所选赛季 {league}。</p>}
     {entry.tickets.map(name=>item_line(name,quantity))}
     {entry.tickets.length>0&&<p className="text-sm">入场材料合计　<strong className="text-lg text-amber-300">{ex(cost)}</strong></p>}
     {entry.key==='divinity'&&<details><summary>合成材料报价</summary>{item_line('Origin Spark')}{item_line('Origin Cradle')}</details>}
     <p className="text-xs text-slate-400 leading-5">{entry.note}</p>
    </section>
    <div hidden={page!=='sim'} className="space-y-4">
    <div className="boss-classic"><span>{entry.name} · 收益试算</span><button className="sample-link" onClick={index<7?()=>open_model(entry.key):open_classic}>经典模拟与记录 →</button></div>
    {legacy&&<section className="rounded-xl border border-slate-700 bg-slate-900 p-4 space-y-2 text-sm">
      <strong>单场估算 · 假设掉率</strong>
      <p>毛产 {ex(legacy.expectedGross)}　成本 {ex(legacy.cost_verified?legacy.ticketCost:null)}　净利 {ex(legacy.cost_verified?legacy.expectedNet:null)}</p>
      <p className="text-xs text-slate-400">沿用经典模拟设置及估值方式，含 {legacy.dropBreakdown.filter(row=>!row.fromMarket).length} 项缺价奖励，未应用未鉴定报价。</p>
    </section>}
    {(entry.main_pool||!entry.names.length)&&create_element(season_simulator,{key:league+entry.key,entry,league,config:configs[entry.key],set_config,evidence:book,quote:reward,cost,ex,rate:rates.divineToExalted})}
    </div>
    {!entry.names.length&&page==='loot'&&<p className="text-sm text-slate-300">{entry.name} 暂无已核实的专属掉落清单。以下材料仅作行情参考。</p>}
    {page==='loot'&&!!entry.names.length&&<section className="rounded-xl border border-slate-700 bg-slate-900 p-4 space-y-3">
      <strong>稀有产出 · 鉴定还是直接卖？</strong>
      <p className="text-xs leading-5 text-slate-400"><a href="https://www.poe2way.com/market/uniques?variant=unidentified" target="_blank" rel="noreferrer" className="text-amber-200">POE2WAY ↗</a> · {books.unidentified?.day||'待更新'} · 7 天挂牌中位价，非成交价。成品有筛选偏差，不能当作自鉴期望。近 72 小时有报价且至少 10 条才参与判断。分档报价需近 72 小时更新。</p>
      {comparisons.length?comparisons.map(sale_row):<p className="text-sm">暂无可比报价。确认物品可未鉴定交易后再决定。</p>}
    </section>}
    {page==='loot'&&entry.names.length>0&&<section className="rounded-xl border border-slate-700 bg-[#13161c] p-4">
     <div className="flex flex-wrap justify-between gap-2"><strong>主要奖励与关联物品</strong><span className="text-xs text-slate-400">有价 {entry.names.filter(name=>quote(name).value!=null).length} / {entry.names.length} · 点名称查挂单</span></div>
     {entry.names.map((name,i)=><div key={name}>{index===7&&[0,4,7].includes(i)&&<p className="text-xs text-slate-400 mt-4">{i===0?'主池候选 · Wiki 列为四选一':i===4?'归属或条件待确认':'额外血脉辅助'}</p>}{item_line(name)}</div>)}
     <p className="mt-3 text-xs text-slate-400">相同名称的多种底材不自动合并。缺价不按零计算，列表不代表同一场均可掉落。</p>
    </section>}
    {page==='sim'&&entry.names.length>0&&<section className="rounded-xl border border-slate-700 p-4 space-y-3">
     <strong>只靠一件物品，多少掉率能回本？</strong>
     <div className="grid md:grid-cols-3 gap-3 text-xs">
      <label>目标掉落<select className="mt-2 block w-full bg-slate-800 p-2 rounded" value={target} onChange={event=>update('target',event.target.value)}>{entry.names.map(name=><option key={name}>{name}</option>)}</select></label>
      <label>单件试算成本 EX<input className="mt-2 block w-full bg-slate-800 p-2 rounded" type="number" min="0" step="any" placeholder={cost==null?"请填写":String(Number(cost.toPrecision(5)))} value={draft.cost??''} onChange={event=>update('cost',event.target.value)}/></label>
      <label>假设掉率 %<input className="mt-2 block w-full bg-slate-800 p-2 rounded" type="number" min="0" max="100" step="any" placeholder="选填，未预设掉率" value={probability??''} onChange={event=>update(target,event.target.value)}/></label>
     </div>
     <p role="status" className="text-sm text-amber-200">{paid==null||paid<0?'需提供非负入场成本':value==null?'目标物品暂无准确报价':paid>value?'即使每次掉一件也无法单独回本':'单件保本掉率 '+(paid/value*100).toFixed(2)+'%'}{valid&&value!=null&&paid>=0&&paid!=null?' · 假设下每次净值 '+ex(value*Number(probability)/100-paid):probability&&!valid?' · 掉率须为 0–100%':''}</p>
     <p className="text-xs text-slate-400">假定每次最多一件且按参考价卖出，不含其他产出。保本线不代表真实概率。</p>
    </section>}
    {page==='records'&&<Sample_panel entry={entry} evidence={book} league={league}/>}
    {page==='loot'&&seasonal&&<section className="rounded-xl bg-slate-900 p-4 space-y-2">
     <div className="flex justify-between"><strong>赛季材料 · 血瓶与锻印</strong><a href={season_link} className="text-amber-300 text-sm" target="_blank" rel="noreferrer">机制资料 ↗</a></div>
     <p className="text-xs text-slate-400">三座城堡 → 三枚印戒 → Sevira。以下为赛季行情，不归入单个首领收益。</p>
     {['Bloodvial of Eldra','Bloodvial of Rithva','Bloodvial of Komaki','Bloodvial of Sevira'].map(name=>item_line(name))}
     <details><summary>查看锻印材料</summary>{['Sanguar Resin','Crimson Iron','Sanguine Iron','Sovereign Iron','Sanguar Thread','Scarlet Hide','Incurable Hide','Undying Hide','Sanguar Oil','Vermilion Gold','Auric Gold','Eternal Gold','Raw Bloodstone'].map(name=>item_line(name))}</details>
    </section>}
   </div>
  </div>
 </div>
}
