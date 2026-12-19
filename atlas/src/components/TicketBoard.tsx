import {useState as use_state,useEffect as use_effect} from 'react'
import {ticket_choice,ticket_limits,price_issue,ticket_screen} from '../lib/tickets.mjs'
import {encounter} from '../lib/encounter.mjs'
import {read_config} from './SeasonSimulator'
import {fetchMappingSessions as fetch_maps} from '../lib/api'
import {route_comparison} from '../lib/run_stats.mjs'
import catalog from '../lib/boss_catalog.json'

export function ticket_board({index,page,navigate,select,set_config,league,models,quote,rate,ex,book,configs,unid,toggle,available}){
 const storage='ticket-inputs:v1:'+league
 const [inputs,set_inputs]=use_state(()=>read_config(storage))
 const filter_key='boss-filters:v1:'+league
 const [filters]=use_state(()=>{
  try{return JSON.parse(sessionStorage.getItem(filter_key))||{}}catch{return {}}
 })
 const [sort,set_sort]=use_state(['hourly','stress_hourly','net','own','cost'].includes(filters.sort)?filters.sort:'hourly')
 const [all,set_all]=use_state(filters.all===true)
 const [history,set_history]=use_state(null)
 const [budget,set_budget]=use_state(typeof filters.budget==='string'?filters.budget:'')
 const [runs,set_runs]=use_state(typeof filters.runs==='string'?filters.runs:'10')
 const [rule,set_rule]=use_state(['safe','target'].includes(filters.rule)?filters.rule:'all')
 const [verified,set_verified]=use_state(filters.verified===true)
 use_effect(()=>{
  try{sessionStorage.setItem(filter_key,JSON.stringify({budget,runs,rule,verified,sort,all}))}catch{}
 },[filter_key,budget,runs,rule,verified,sort,all])
 function clear_filters(){
  set_budget('');set_runs('10');set_rule('all');set_verified(false);set_all(false)
 }
 use_effect(()=>{
  set_history(null)
  let active=true
  fetch_maps().then(rows=>{
   const best=route_comparison(rows,league).find(r=>r.sufficient&&r.stress>0)
   if(active&&best)set_history(best.stress)
  }).catch(()=>{})
  return ()=>{active=false}
 },[league])
 use_effect(()=>{try{localStorage.setItem(storage,JSON.stringify(inputs))}catch{}},[inputs,storage])
 const entry=catalog[index]
 const prefs=inputs[entry.key]??{}
 function field(key,title,initial){
  const global=key==='income'
  return <label>{title}<input type="number" step="any" min={key==='expense'?undefined:0} value={(global?inputs:prefs)[key]??initial} onChange={event=>{
   const value=event.target.value
   set_inputs(prev=>global?{...prev,[key]:value}:{...prev,[entry.key]:{...prefs,[key]:value}})
  }}/></label>
 }
 const fallback=history==null?2:Number((history/rate).toFixed(3))
 function number(value){return value===''?NaN:Number(value)}
 const income=number(inputs.income??fallback)*rate
 const rows=catalog.map((boss,id)=>{
  const classic=models.find(row=>row.config.id===boss.key)
  const prices=boss.tickets.map(name=>quote(name).value)
  const ticket=prices.length&&prices.every(v=>v!=null)?prices.reduce((sum,v)=>sum+v,0)*(boss.key==='bodach'?5:1):null
  const config=configs[boss.key]??{}
  const setup={entry:boss,league,evidence:book[boss.key]??null,quote,cost:ticket,rate,config,trials:id===index?2000:1}
  const sim=!classic&&boss.key!=='kulemak'?encounter(setup):null
  const items=sim?[...sim.main,...sim.extra].filter(item=>item.p>0).map(item=>item.name):[]
  const issues=[...new Set([...boss.tickets,...items].map(name=>{
   const manual=config['price:'+name]
   const reason=manual!=null&&manual!==''?'手填':price_issue(quote(name))
   return reason?name+' · '+reason:''
  }).filter(Boolean))]
  for(const drop of classic?.dropBreakdown??[]){
   if(!(drop.effectiveProbPct>0))continue
   const issue=!drop.fromMarket?'替代估值':drop.corrupted_reference?'腐化替代':drop.priceSource==='manual'?'手填':drop.sampleCount<5?'挂单不足':''
   if(issue)issues.push(drop.itemName+' · '+issue)
  }
  const thin=issues.length>0
  const cost=classic?(classic.cost_verified?classic.ticketCost:null):sim?.paid??ticket
  const gross=classic?classic.expectedGross:sim?.results.gross
  const net=Number.isFinite(gross)&&cost!=null?gross-cost:null
  const minutes=classic?.effectiveMinutesPerRun??sim?.minutes
  const stress=classic?(cost==null?null:classic.floorNet):sim?.stress
  const custom=classic?classic.custom_cost:config.cost!=null&&config.cost!==''
  const split=classic?(!custom&&classic.cost_verified?classic.ticketBreakdown.reduce((sum,row)=>sum+row.total,0):null):custom?null:ticket
  const basis=classic?'模型假设':sim?.measured?'社区样本':sim?.own?'个人 '+sim.own.runs+' 场':sim?.illustrative?'等权假设':gross!=null?'手动试算':'资料不足'
  const source_ok=!!sim?.measured&&!thin&&!custom&&net!=null&&sim.other===0&&!sim.extra.some(item=>item.p>0)
  const stress_hourly=Number.isFinite(stress)&&minutes>0?stress*60/minutes:null
  const row={id,stress_hourly,label:boss.label,cost,gross,net,minutes,stress,ticket:split,thin,basis,issues,sim,verified:source_ok,hourly:net!=null&&minutes>0?net*60/minutes:null}
  const pref=inputs[boss.key]??{}
  const result=ticket_choice(row,{time:number(pref.time??15),expense:number(pref.expense??0),income})
  return {...row,result,limits:ticket_limits(row,income),own:result.own,example:pref.time==null}
 })
 const selected=rows[index]
 const result=selected.result
 const farming=sort==='own'
 const conservative=sort==='stress_hourly'
 const metric=farming?'own':conservative?'stress':'net'
 const signed=value=>Number.isFinite(value)?(value>0?'+':'')+ex(value):'—'
 const screen=ticket_screen(rows,{budget:budget===''?null:number(budget)*rate,runs:number(runs),rule,income,verified})
 const evidence_first=screen.matches.some(row=>row.verified)
 const ordered=screen.matches.sort((a,b)=>{
  if(evidence_first&&a.verified!==b.verified)return Number(b.verified)-Number(a.verified)
  const first=a[sort],second=b[sort]
  return first==null?second==null?0:1:second==null?-1:sort==='cost'?first-second:second-first
 })
 const listing=all?ordered:ordered.slice(0,5)
 if(ordered.includes(selected)&&!listing.includes(selected))listing.push(selected)
 const max=Math.max(...ordered.map(row=>Math.abs(row[metric]||0)),1)
 const scale=Math.max(1,selected.ticket||0,result.farm||0)
 const valid=result.saved!=null
 const stress=selected.stress
 const {limits,sim}=selected
 const batch=sim?.results
 const cap=value=>value==null?'—':value<0?'免费仍不足':ex(value)
 const unknown=sim?.pool.length>0&&!sim.valid_pool
 const bounds=unknown?sim.bounds:null
 const example=!selected.verified&&selected.net!=null
 const shortfall=limits?.margin!=null&&limits.margin<0
 return <div className="tickets" hidden={page!=='overview'&&page!=='compare'}>
  <div className="ticket-hero" hidden={page!=='overview'}>
   <div className="ticket-lead">
    <div className="ticket-heading"><strong>{entry.name}</strong><span>{selected.basis}</span></div>
    <h2>{unknown?'掉率待核实，先看回本条件':sim?.own||sim?.illustrative?'试算 · '+(selected.net==null?'先核实价格':selected.net>0?'账面有盈余':'账面未回本'):example||selected.net!=null&&(selected.example||inputs.income==null&&!history)?'试算 · ':''}{selected.thin||!shortfall||selected.net<=0?result.title:'不出头奖难达时薪目标'}</h2>
    <p>{unknown?(sim.mode==='auto'?'没有通过核验的主池样本。可使用个人记录或切换等权试算。':sim.results.error):sim?.own?'仅按所选版本的个人记录计算，不代表全服概率。':sim?.illustrative?'按主池各件等概率计算，仅用于情景对比。':result.reason}</p>
    {bounds?.name&&<div className="boss-break"><strong>{sim.paid>bounds.high?'即使只掉最高价主池物品也无法回本':sim.paid<=bounds.low?'按现价，主池最低价也能覆盖预期成本':'回本需要高价组占比 '+(100*bounds.profitable.min).toFixed(1)+'% – '+(100*bounds.profitable.max).toFixed(1)+'%'}</strong>{bounds.profitable&&<p>高价组 · {bounds.profitable.names.join(' / ')}。低于下限时预计亏损，达到上限时即使两组内都只掉最低价物品也可回本。</p>}<p>通关每次一件，含通关率与变现折扣，单场预期毛产范围 {ex(bounds.low)} – {ex(bounds.high)}。</p></div>}
    {bounds?.missing&&<p>缺少报价 · {bounds.missing.join('、')}</p>}
    {sim?.pool.length>0&&<div className="drop-patches">{[['auto','自动跟踪'],['equal','等权试算']].map(([mode,label])=><button type="button" className="sample-link" key={mode} aria-pressed={sim.mode===mode} onClick={()=>set_config(prev=>({...prev,mode}))}>{label}</button>)}</div>}
    <button className="sample-link" onClick={()=>navigate('records')}>查看样本与个人记录 →</button>
    {!unknown&&<div className="ticket-stat">
     <div>买票净利 / 场<strong className={selected.net>0?'positive':selected.net<0?'negative':''}>{signed(selected.net)}</strong></div>
     <div>自刷净利 / 场<strong className={result.own>0?'positive':result.own<0?'negative':''}>{signed(result.own)}</strong></div>
     <div>不出头奖<strong className={stress<0?'negative':''}>{signed(stress)}</strong></div>
    </div>}
    {limits&&<div className="ticket-stat">
     <div>回本票价<strong>{cap(limits.even)}</strong></div>
     <div>目标时薪票价上限<strong>{cap(limits.target)}</strong></div>
     <div>无头奖票价上限<strong className={shortfall?'negative':''}>{cap(limits.defensive)}</strong></div>
    </div>}
    {limits&&<p>整套上限已扣除其他开销。{limits.margin!=null&&limits.defensive>=0&&(shortfall?'现价需降 '+ex(-limits.margin):'无头奖仍余 '+ex(limits.margin))} · {inputs.income==null&&!history?'示例时薪':'目标时薪'} {ex(income)}。{example?'仅供试算，请先核对掉率和报价。':''}</p>}
    {batch&&!batch.error&&<p>{selected.basis} · 连打 {sim.attempts} 场亏损概率 {(batch.loss*100).toFixed(1)}% · 总净利中位 {signed(batch.p50)} · 较差 10% 分界 {signed(batch.p10)}（2,000 批模拟）</p>}
    {selected.issues.length>0&&<details className="ticket-help"><summary>待核价 · {selected.issues.length} 项</summary><p>{selected.issues.join('，')}</p></details>}
    <div className="ticket-more"><button onClick={()=>navigate('sim')}>调整收益模拟 →</button><button onClick={()=>navigate('loot')}>查看掉落估值 →</button>
     {entry.main_pool&&<label><input type="checkbox" checked={unid} onChange={e=>toggle(e.target.checked)}/> 未鉴定卖出 · {available}/{entry.main_pool.length}</label>}</div>
   </div>
   <div className="ticket-side">
    <div className="ticket-delta"><span>每套门票成本差{valid&&(selected.example||inputs.income==null&&!history)?' · 示例试算':''}{selected.thin?' · 待核价':''}</span>
     <strong aria-live="polite">{!valid?result.title:result.saved===0?'两种成本相同':(result.saved>0?'自刷省 ':'买票省 ')+ex(Math.abs(result.saved))}</strong>
    </div>
    {['直接购买','自己刷票'].map((label,i)=>{
     const value=i?result.farm:selected.ticket
     return <div key={label} className="price-track"><span>{label}</span><div><i style={{width:Math.max(0,value||0)*100/scale+'%'}}/></div><b>{ex(value)}</b></div>
    })}
    <p>{valid?result.limit>0?'刷齐用时少于 '+Number(result.limit.toFixed(1))+' 分钟，自刷更省。':result.saved>0?'当前刷票支出低于买价。':'当前自刷成本不低于买价。':selected.ticket==null?'暂无独立票价，请核对入场费用。':'请补齐刷票耗时、支出和时薪。'}</p>
    <div className="ticket-inputs">
     {field('time','刷齐 / 分钟',15)}{field('expense','净支出 / EX',0)}{field('income','平时时薪 / div',fallback)}
    </div>
    <small>{prefs.time==null?'15 分钟为示例。':''}{inputs.income==null?(history==null?'时薪为示例。':'时薪取近期稳定刷图记录。'):''}净支出扣除沿途收益，可填负数。</small>
   </div>
  </div>
  <details hidden={page!=='overview'} className="ticket-help"><summary>查看估值依据与限制</summary>
   <p>回本票价为毛产扣除门票外费用。达到目标时薪还需扣掉首领战耗时对应的刷图收益。无头奖上限按剔除头奖后仍达到该时薪计算，不保证单场盈利。挂单少于 5 条、成交额不足单价 5 倍或一小时前的行情需复核。</p>
   <p>买票净利为预计毛产减整场成本。自刷净利用刷票支出和时间价值替换票价。已有票仍可卖出，是否开打要看买票净利。刷票成本不含首领战耗时。不出头奖按买票计算，主池剔除最高价后重分权重，经典模型剔除标记的头奖贡献。</p>
   <p>选择首领时在线核实社区样本。等权假设每场主池各出一件的机会相同。未鉴定使用可用的挂牌下四分位价，其余沿用行情，手填优先。经典模型沿用独立的估值、难度和费用设置。不同模型的排序仅供试算。</p>
  </details>
  <section className="boss-board" hidden={page!=='compare'}>
   <header><h2>首领对比</h2><div className="studio-segment">{[['hourly','买票时薪'],['stress_hourly','无头奖时薪'],['net','买票净利'],['own','自刷净利'],['cost','低投入']].map(([key,title])=><button key={key} aria-pressed={key===sort} onClick={()=>set_sort(key)}>{title}</button>)}</div></header>
   <div className="boss-filters">
    <label>总预算 · div<input type="number" min="0" step="any" value={budget} placeholder="不限" onChange={event=>set_budget(event.target.value)}/></label>
    <label>备票场数<input type="number" min="1" max="200" value={runs} onChange={event=>set_runs(event.target.value)}/></label>
    {field('income','目标时薪 · div',fallback)}
    <label>买票筛选<select value={rule} onChange={event=>set_rule(event.target.value)}>
     <option value="all">全部首领</option><option value="target">期望时薪达标</option><option value="safe">无头奖也达标</option>
    </select></label>
    <label><input type="checkbox" checked={verified} onChange={event=>set_verified(event.target.checked)}/>仅看实测且已核价</label>
   </div>
   <p role="status" className="boss-summary">{screen.error||<>符合 {ordered.length} / {rows.length} 位 · 其中 {ordered.filter(row=>row.verified).length} 位有合格实测和报价。{evidence_first?'实测优先。':'其余结果仅供试算。'}{!ordered.includes(selected)&&'所选首领未通过筛选。'}</>}</p>
   <p className="boss-summary">预算按买票整场成本预付，不计中途卖出。备票场数仅用于资金筛选，连刷模拟次数在收益模拟中设置。{inputs.income==null&&!history?'当前时薪为示例。':''}</p>
   {farming&&<p className="text-sm text-slate-400 px-2 py-2">自刷净利已扣除刷票时间价值。未填用时按 15 分钟示例计算，选择首领可修改。</p>}
   {(budget!==''||runs!=='10'||rule!=='all'||verified)&&<div className="boss-clear">{!ordered.length&&!screen.error&&<span>暂时没有符合这些条件的首领。可放宽预算或核价要求。</span>}<button type="button" className="sample-link" onClick={clear_filters}>重置筛选</button></div>}
   <div className="boss-table" hidden={!ordered.length}>
    <div className="boss-line"><span>首领 / 估值依据</span><span>{farming?'自刷成本':'总成本'}</span><span>预计毛产</span><span>{farming?'自刷净利':conservative?'无头奖净利':'买票净利'}</span><span>{farming?'买票净利':conservative?'无头奖时薪':'买票时薪'}</span></div>
    {listing.map(row=><button type="button" className="boss-line" aria-pressed={row.id===index} key={row.id} onClick={()=>select(row.id)}>
     <span>{row.label}<small>{row.basis}{row.verified?' · '+row.sim.sample.runs+' 场':''}{row.thin?' · 待核价':''}{farming&&row.example?' · 示例':''}</small>{Number.isFinite(row.cost)&&<small>备票 {ex(row.cost*number(runs))}</small>}</span><span>{ex(farming?(row.own==null?null:row.gross-row.own):row.cost)}</span><span>{ex(row.gross)}</span><span className={row[metric]>0?'positive':row[metric]<0?'negative':''}><i style={{width:Math.abs(row[metric]||0)/max*100+'%'}}/>{signed(row[metric])}</span><span>{signed(farming?row.net:conservative?row.stress_hourly:row.hourly)}</span>
    </button>)}
   </div>
   {ordered.length>5&&<button className="board-expand" onClick={()=>set_all(!all)}>{all?'收起列表 ↑':'全部 '+ordered.length+' 位首领 ↓'}</button>}
  </section>
 </div>
}
