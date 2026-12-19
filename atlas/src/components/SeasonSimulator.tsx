import {useState as use_state,useEffect as use_effect} from 'react'
import {drop_interval} from '../lib/boss_records.mjs'
import {encounter} from '../lib/encounter.mjs'

const field='w-full min-w-0 bg-slate-950 rounded p-2 mt-1 text-slate-100 tabular-nums'
const percent=value=>(100*value).toFixed(1)+'%'
const source_link='https://docs.google.com/spreadsheets/d/1IRxCqGEqWe3IuwZAjbDbdnTSe_LFwf8Xf3rT_LrR_Ds/edit'

export function read_config(key){
 try{return JSON.parse(localStorage.getItem(key)||'{}')??{}}catch{return {}}
}
export function season_simulator({entry,league,evidence,quote,cost,ex,rate,config,set_config}){
 const storage='boss-scenario:v1:'+league+':'+entry.key

 const [saved,set_saved]=use_state(true)
 use_effect(()=>{
  try{localStorage.setItem(storage,JSON.stringify(config));set_saved(true)}catch{set_saved(false)}
 },[config,storage])
 const change=(key,value)=>set_config(old=>({...old,[key]:value}))
 const {pool,sample,own,warlord,extras,mode,measured,illustrative,weights,unit,factor,main,extra,paid,clear,sale,attempts,minutes,other,valid_pool,bounds,results,stress}=encounter({entry,league,evidence,quote,cost,rate,config})
 const observed=own||measured
 const group=bounds?.profitable
 const group_hits=observed&&group?main.reduce((sum,row,index)=>sum+(group.names.includes(row.name)?weights[index]:0),0):null
 const interval=group_hits!=null?drop_interval(group_hits,observed.runs):null
 function input(key,title,initial,max=100,min=0){
  return <label className="text-xs text-slate-300">{title}<input type="number" step={key==='attempts'?1:'any'} className={field} min={min} max={max} value={config[key]??initial} onChange={event=>change(key,event.target.value)}/></label>
 }
 function drop_row(row,index,bonus){
  const {name,p,price:value}=row
  const key=(bonus?'extra:':'weight:')+name
  const amount=quote(name).value
  return <div key={name} className="grid gap-2 grid-cols-2 md:grid-cols-[2fr_1fr_1fr_1fr] items-center py-2 border-b border-slate-800 text-xs">
    <div>{name}{quote(name).unid&&!config['price:'+name]?' · 未鉴定 P25':''}<div className="text-slate-400 mt-1">{bonus?'额外':valid_pool?percent(p):'概率未知'} · {ex(value)}</div></div>
    {bonus||mode==='custom'?input(key,bonus?'掉率 %':'权重',0,bonus?100:100000):<span className="text-slate-400">{own?weights[index]+' / '+own.runs:measured?weights[index]+' / '+sample.runs:illustrative?'等权假设':'等待样本'}</span>}
    <label>手填单价 EX<input type="number" min="0" step="any" className={field} placeholder={amount==null?'缺价':String(Number(amount.toPrecision(5)))} value={config['price:'+name]??''} onChange={event=>change('price:'+name,event.target.value)}/></label>
    <div className="text-right">每次贡献<br/>{value!=null&&(bonus||valid_pool)?ex(value*p*sale*clear):'—'}</div>
  </div>
 }
 return <section className="space-y-4 rounded-xl border border-slate-700 bg-[#13161c] p-4">
  <header className="flex flex-wrap gap-2 justify-between items-center"><h2 className="font-semibold">{warlord?'城堡宝库':'整场收益'}模拟</h2>
   <span className="text-xs text-slate-400">1 Divine ≈ {Number(rate.toFixed(2))} EX · {saved?'已保存在此浏览器':'暂时无法保存'}</span></header>
  {pool.length>0&&<>
    <div className="flex flex-wrap gap-2">{[['auto','自动跟踪'],['personal','个人记录'],['equal','等权试算'],['custom','自定权重']].map(([key,title])=><button type="button" className="text-sm px-3 py-2 rounded bg-slate-800 aria-pressed:bg-amber-300 aria-pressed:text-black" key={key} aria-pressed={mode===key} onClick={()=>change('mode',key)}>{title}</button>)}</div>
    <div className="text-xs leading-5 text-slate-300">
     <a className="text-amber-300" href={source_link+(sample?'?gid='+sample.gid:'')} target="_blank" rel="noreferrer">Prohibited Library ↗</a>
     {sample?' · v'+sample.version+' · '+sample.tier+' · '+sample.runs+' 场'+(measured?' · 已应用主池频率':' · 可切换到自动跟踪'):' · 暂无合格的本赛季击杀样本'}
     {evidence?.track_at&&<p>最近检查 {new Date(evidence.track_at).toLocaleString('zh-CN')} · 匹配 {evidence.matched_tabs} 张分表</p>}
     {evidence?.tracked?.length>0&&!sample&&<p>已读取 {evidence.tracked.length} 组样本，暂无符合版本、场次、难度及主池校验要求的记录。</p>}
     {evidence?.missing?.includes('社区分表')&&<p>社区表更新失败，暂停套用旧概率。</p>}
     <p>{mode==='personal'?'使用上方已保存的所选补丁记录；补丁切换需手动选择。':mode==='auto'?'跟踪普通重复挑战，主池满足条件后自动更新。':'当前为手动情景，不会被社区更新覆盖。'}{illustrative?'暂无应用实测频率，先按各主池奖励机会相等试算，不能据此认定盈利。':''}</p>
     <details><summary className="cursor-pointer">如何判断样本可用</summary>只读取指定公开表格的 1.0 分表，要求同版本、普通难度、单条记录至少 300 场、每场一件主池、分类计数完整且与 Wiki 核对。不合并不同来源，不把掉落件数当成击杀数。仅使用最近 48 小时核对的数据。</details>
    </div>
  </>}
  <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
    <div className="text-xs text-slate-300"><label>单次总成本（{unit}）<input type="number" min="0" step="any" className={field} placeholder={cost==null?'请填写':String(Number((cost/factor).toPrecision(5)))} value={config.cost??''} onChange={event=>change('cost',event.target.value)}/></label>
    <button className="text-amber-300 mt-1" onClick={()=>set_config(old=>({...old,unit:unit==='div'?'EX':'div',cost:old.cost==null||old.cost===''?'':String(Number((Number(old.cost)*factor/(unit==='div'?1:rate)).toPrecision(8)))}))}>切换为 {unit==='div'?'EX':'Divine'}</button></div>
    {input('attempts','连刷次数',30,200,1)}{input('minutes','每次耗时（分钟）',5,1440,0.01)}
    {own?<p>个人通关率 {percent(clear)} · {own.runs} 胜 / {own.failed} 负</p>:input('clear','通关率 %',100)}{input('sale','成交价占比 %',100)}{input('other','通关后其他收入 EX',0,1e10)}
  </div>
  {!results.error&&<div className="rounded-xl border border-amber-300/30 bg-slate-900 p-4 space-y-2" aria-live="polite">
   <strong className="text-amber-200">{own?'个人试算 · v'+own.patch:illustrative?'等权情景 · 非实测':measured?'按样本频率估算':'手动情景'}　单场净利 {ex(results.net)}</strong>
   <p className="text-sm">毛产 {ex(results.gross)}　总成本 {ex(paid)}　{stress!=null&&'不出 '+bounds.name+' 时净利 '+ex(stress)}</p>
   <p className="text-xs text-slate-300">{own?'按个人频率重估，未出现的掉落未计入，不能据此认定盈利。':results.net<=0?'此情景不建议买票。':stress!=null&&stress<0?'利润依赖头奖，先核实掉率与卖价，避免按均值囤票。':illustrative?'缺实测掉率，先小批试刷。':'结合连刷亏损风险控制预算。'}</p>
  </div>}
  {bounds&&<div className="rounded-lg bg-slate-950 p-4 text-sm space-y-2" aria-live="polite">
   <strong>门票保本区间 · 不依赖主池实测掉率</strong>
   {bounds.missing?<p className="text-amber-200">请补齐单价后计算 · {bounds.missing.join('、')}</p>:<>
    <div className="text-xl text-amber-200">{ex(bounds.low)} – {ex(bounds.high)}</div>
    {group&&<div className="space-y-2"><p>回本高价组 · {group.names.join(' / ')}</p>
     <p>通关后合计掉落占比至少 {percent(group.min)} 才可能回本。若达 {percent(group.max)}，按组内最低价估算也能回本。区间内取决于物品构成。</p>
     {interval&&<p>{own?'个人':'社区'}实测 {group_hits} / {observed.runs} · {percent(group_hits/observed.runs)} · 95% Wilson 区间 {interval.map(percent).join(' – ')}。{interval[1]<group.min?'整个区间低于回本下限。':interval[0]>=group.max?'区间下限已达到回本要求，卖价仍有波动。':'区间与回本门槛重叠，暂不能判断能否稳定回本。'}</p>}
    </div>}
    <p>{paid<=bounds.low?'各主池组合期望均可回本':paid>bounds.high?'即使每次通关都出最高价物品也无法回本':
     <>要回本，{bounds.name} 在通关后需占 {percent(bounds.min)} 至 {percent(bounds.max)}，取决于其余掉落偏向次高价还是最低价。</>}</p>
    <p className="text-xs text-slate-400">每次净收益期望范围 {ex(bounds.low-paid)} 至 {ex(bounds.high-paid)}。假设通关必出一件主池物品，已计通关率、变现折扣及填写的额外收入。区间表示可承受总成本的上下限，非单次保底。</p>
   </>}
  </div>}
  {results.error?<p role="status" className="text-sm text-amber-200">{results.error}</p>:
   <div role="status" className="space-y-3">
    <div className="grid grid-cols-2 md:grid-cols-4 gap-2">{[
     [illustrative?'等权单场净利':'单次期望净利',ex(results.net)],['期望净时薪',ex(results.hourly)],['连刷亏损概率',percent(results.loss)],['总门票预算',ex(results.budget)],
     ['连刷 P10',ex(results.p10)],['连刷中位数',ex(results.p50)],['连刷 P90',ex(results.p90)],['连刷期望净利',ex(results.total)]
    ].map(([label,value])=><div key={label} className="rounded-lg bg-slate-900 p-3"><p className="text-xs text-slate-400">{label}</p><strong className={value.startsWith('-')?'text-red-300':'text-slate-100'}>{value}</strong></div>)}</div>
    <p className="text-sm">保本票价 {ex(results.gross)} · 保本通关率 {results.needed>1?'满通关仍亏损':percent(results.needed)} · ROI {results.roi==null?'—':percent(results.roi)}</p>
    {results.net>0&&results.p50<0&&<p className="text-amber-300">少数高价掉落拉高均值，典型连刷结果仍亏损。</p>}
   </div>}
  {pool.length>0&&<details open={mode==='custom'||undefined}><summary className="cursor-pointer">主池 · 每次通关抽一件 · {pool.length} 种</summary>{main.map((row,index)=>drop_row(row,index,false))}</details>}
  <details><summary className="cursor-pointer">独立额外掉落 · 已计入 {extra.filter(row=>row.p>0).length} 项</summary>{extra.map((row,index)=>drop_row(row,index,true))}</details>
  <div className="text-xs text-slate-400 leading-5">模拟 3,000 组。失败扣整张门票且无收入。额外掉落默认不计，填写后按独立概率计算，其他收入不再折价。{entry.key==='sevira'?'不含归属存疑的三件物品及首通钥匙。':warlord?'血瓶仅为赛季候选，不代表该军阀固定掉落。':''}</div>
 </section>
}
