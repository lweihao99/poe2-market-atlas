import {createElement as create_element,useEffect as use_effect,useState as use_state} from 'react'
import {ring_roll,orb_choices,input_ex,retry_cost,weight_roll,crossover_ex} from '../lib/weighted_craft.mjs'
import {craft_batch_plan,batch_digest} from '../lib/craft_batch.mjs'
import {craft_quote} from '../lib/craft_guide.mjs'
import {format_boss_price} from '../lib/season_sim.mjs'

const pct = n=>(100*n).toFixed(2)+'%'
const delta = (n,b)=> (n>b?'+':'')+pct(n/b-1)
const number = n=>n.toLocaleString('zh-CN')

function cost_table({routes,context,set_prices}) {
  const [base,set_base]=use_state('')
  const [buy,set_buy]=use_state('')
  const [salvage,set_salvage]=use_state('')
  const [unit,set_unit]=use_state('EX')
  const {rates,prices}=context
  const money=n=>format_boss_price(n,rates.divineToExalted)
  const rate=unit==='EX'?1:rates.divineToExalted
  const currency=input=>input_ex(input,rate)
  const complete=currency(base)!==null
  const amounts=routes.map(row=>{
    const quotes=row.materials.map(name=>name==='Exalted Orb'?{price:1,name,source:'计价单位'}:craft_quote(name,context))
    const blocked=quotes.some(q=>!q.price||q.conflict&&q.source==='GGG')
    const cost=blocked?null:quotes.reduce((acc,q)=>acc+q.price,0)
    const result=retry_cost(row.roll.p,cost,complete?currency(base):0,complete&&salvage!==''?currency(salvage):0,complete?currency(buy):null)
    return {...row,quotes,cost,result}
  })
  const best=amounts.filter(row=>row.result).sort((a,b)=>a.result.mean-b.result.mean)[0]
  const gap=best?.result.gap
  const crossover=crossover_ex(amounts[0],amounts[1])
  const unique=[...new Map(amounts.flatMap(row=>row.quotes).map(q=>[q.name,q])).values()]
  return <>
    <div className="cg-controls">
      <label>每件同条件半成品<input type="number" step="any" min="0" placeholder="未知 · 暂算材料" value={base} onChange={event=>set_base(event.target.value)}/></label>
      <label>失败后每件回收<input type="number" step="any" min="0" placeholder="默认 0" value={salvage} onChange={event=>set_salvage(event.target.value)}/></label>
      <label>同条件成品直购价<input type="number" step="any" min="0" placeholder="交易站核价" value={buy} onChange={event=>set_buy(event.target.value)}/></label>
      <label>上述价格单位<select value={unit} onChange={event=>{set_unit(event.target.value);set_base('');set_buy('');set_salvage('')}}><option>EX</option><option>div</option></select></label>
    </div>
    <div className="cp-head" aria-live="polite">
      {!best?<b>请检查缺价、价差或过高的回收价</b>:<>
        <b>{complete?(gap==null?'直购分界价 '+money(best.result.mean):Math.abs(gap)<.005?'两者期望成本相近':(gap>0?'自制预计少花 ':'直购预计少花 ')+money(Math.abs(gap))):'仅计通货 · 暂不判断做还是买'}</b>
        <p>{best.label} · {complete?'计入半成品和回收':'假设半成品与回收均为零'}，平均 {money(best.result.mean)}，90% 预算 {money(best.result.p90)}。{complete&&gap==null?'同条件成品低于分界价时，直购期望成本更低。':''}</p>
        {complete&&gap>0&&currency(buy)<best.result.p90&&<p className="cg-warn">直购价低于九成预算，优先控制最大支出时可考虑直购。</p>}
      </>}
    </div>
    {crossover&&<p className="cg-end">仅比较普通与高阶崇高石，每次失败净损失的半成品价值（买入减回收）超过 {money(crossover)} 时，高阶的平均总成本更低。低于该值时普通更省。</p>}
    <div className="wc-table"><table><thead><tr>{['方案','单次材料','单次命中','平均尝试','平均成本','90% 次数','90% 预算'].map(h=><th key={h}>{h}</th>)}</tr></thead>
      <tbody>{amounts.map(row=><tr key={row.label} className={row===best?'wc-best':''}>
        <td>{row.label}</td><td>{money(row.cost)}</td><td>{pct(row.roll.p)}</td><td>{(1/row.roll.p).toFixed(2)}</td>
        <td>{row.result?money(row.result.mean):'待核价'}</td><td>{row.result?.attempts??'—'}</td><td>{row.result?money(row.result.p90):'—'}</td>
      </tr>)}</tbody></table></div>
    <p>目标权重 ÷ 可生成总权重　{amounts.map(row=>row.roll.hit+' / '+row.roll.total).join('　·　')}。每次失败换一件同条件半成品，独立尝试。回收假设立即售出，九成预算仍有约一成失败风险。</p>
    {best&&best.result.gross>best.result.p90&&<p>未及时卖出失败品，九成预算需备 {money(best.result.gross)}。</p>}
    <details><summary>核对单价与词缀池 · {context.weights.date} 数据快照</summary>
      {unique.map(row=><div key={row.name} className="cp-price"><div>{row.name} · {row.source} · {money(row.price)}
        {row.conflict&&row.source==='GGG'&&<p className="cg-warn">两源差异较大，请手填单价。</p>}</div>
        {row.name!=='Exalted Orb'&&<label>单价 EX <input type="number" min="0" step="any" value={prices[row.name]||''} onChange={event=>set_prices({...prices,[row.name]:event.target.value})}/></label>}</div>)}
      {amounts.map(row=><details key={row.label}><summary>{row.label} · 权重合计 {row.roll.total}</summary>
        {row.roll.included.map(group=><p key={group.name}>{group.name}　{group.weight}</p>)}</details>)}
    </details>
  </>
}

function profile_results({report,mode,context}) {
  const trials=report?.craft_trials
  if (!trials?.rows||trials.version!==1) return <p>{trials?.blocked||'尚无当前赛季做装报告。同步后将使用独立副本进行对照，原装备不会改变。'}</p>
  const rows=trials.rows
  const base=rows.baseline
  const cases=mode==='phys'?[['点伤下限 12–22',rows.phys_low],['点伤示例 16–27',rows.phys_mid],['点伤上限 19–32',rows.phys_high]]:[['生命 +120',rows.phys_mid],['生命 +139',rows.life_high]]
  if (rows.runes) cases.push(['仅副手加两枚铁符文',rows.runes])
  const rune_prices=["Artificer's Orb",'Greater Iron Rune'].map(name=>craft_quote(name,context))
  const rune_cost=rune_prices.every(q=>q.price&&!(q.conflict&&q.source==='GGG'))?2*(rune_prices[0].price+rune_prices[1].price):null
  const money=n=>format_boss_price(n,context.rates.divineToExalted)
  return <>
    <p>{report.build_name} · PoB2 {report.engine_version} · {new Date(report.generated_at).toLocaleString('zh-CN')} · 独立替换戒指 1（{trials.old}）</p>
    <div className="wc-table"><table><thead><tr>{['对照','30 秒均伤 / 秒','变化','90 秒均伤 / 秒','生命','有效生命','净生命 / 秒'].map(h=><th key={h}>{h}</th>)}</tr></thead>
      <tbody>{[['原装备',base],...cases].map(([label,row])=><tr key={label}>
        <td>{label}{row.blocked?' · 中断':!row.safe?' · 未过防御检查':''}</td><td>{number(row.dps)}</td><td>{delta(row.dps,base.dps)}</td><td>{number(row.long)}</td><td>{number(row.life)}</td><td>{number(row.ehp)}</td><td>{row.life_net}</td>
      </tr>)}</tbody></table></div>
    {rows.runes&&<p className="cg-end">独立对照 · 保留原戒指，20 品质无孔 Tyrant Blade 用 2 个 Artificer's Orb 和 2 枚 Greater Iron Rune，当前约 {money(rune_cost)}，30 秒输出 {delta(rows.runes.dps,base.dps)}。请先确认可开两孔。</p>}
    <p>82 级巅峰首领 · 第一组 Engage，第二组 Eviscerate。按技能循环计算，未计敌方伤害、药剂与击杀。点伤示例并非所有成功结果的均值。</p>
    {cases.some(([,row])=>!row.stable)&&<p className="cg-warn">部分场景未通过续航检查。净生命为负时，不能把短期输出当成无限持续伤害。</p>}
  </>
}

function batch_results({raw,context,simulate,pending,message,report}) {
  const [preferred,set_preferred]=use_state('')
  const [position,set_position]=use_state('')
  const [digest,set_digest]=use_state('')
  const plan=craft_batch_plan(raw,context.weights,preferred,position)
  const serialized=JSON.stringify(plan.batch)
  use_effect(()=>{
    let active=true
    set_digest('')
    if(serialized)batch_digest(JSON.parse(serialized)).then(value=>{if(active)set_digest(value)})
    return ()=>{active=false}
  },[serialized])
  const trials=report?.league===context.league?report.craft_trials:null
  const result=digest&&trials?.batch_key===digest?trials:null
  const base=result?.baseline
  const current=base&&result.batch?.length===plan.rows?.length
  const labels={'Weapon 1':'第二组主手','Weapon 2':'第二组副手','Ring 1':'戒指一','Ring 2':'戒指二'}
  const quotes=plan.materials?.map(name=>craft_quote(name,context))||[]
  const price=quotes.length&&quotes.every(q=>q.price&&!q.conflict)?quotes.reduce((sum,q)=>sum+q.price,0):null
  const ranked=current?plan.rows.map((row,index)=>({...row,...result.batch[index]})).sort((a,b)=>
    Number(!!(b.safe&&b.stable&&!b.blocked))-Number(!!(a.safe&&a.stable&&!a.blocked))||(b.dps||0)-(a.dps||0)):plan.rows
  const best=current&&ranked.find(row=>row.safe&&row.stable&&!row.blocked&&row.dps>base.dps&&row.long>=base.long)
  const shown=ranked?.some(row=>row.side)
  const original=current&&result.batch[0]
  return <section className="cg-card wc-panel">
    <div className="cp-line"><h2>成品对比 · {plan.base||'确认底材'}</h2>
      {plan.batch&&<button disabled={pending||!digest} onClick={()=>simulate(plan.batch,digest)}>{pending?'PoB2 计算中…':'用 example_exile 试算 '+plan.rows.length+' 件'}</button>}</div>
    {plan.names&&<div className="cg-controls">
      {(!plan.base||preferred)&&<label>英文底材<select value={preferred} onChange={event=>set_preferred(event.target.value)}><option value="">选择实际底材</option>{plan.names.map(name=><option key={name}>{name}</option>)}</select></label>}
      {plan.positions.length>1&&<label>替换位置<select value={plan.slot} onChange={event=>set_position(event.target.value)}>{plan.positions.map(key=><option value={key} key={key}>{labels[key]}</option>)}</select></label>}
    </div>}
    {message&&<p role="status">{message}</p>}
    {plan.error?<p className="cg-warn">{plan.error}</p>:<>
      {current?<><p>PoB2 {report.engine_version} · {new Date(report.generated_at).toLocaleString('zh-CN')} · 现装备 30 秒均伤 {number(base.dps)} / 秒，90 秒 {number(base.long)} / 秒，生命 {number(base.life)}，有效生命 {number(base.ehp)}，净生命 {base.life_net} / 秒</p>
        <p className={best?'cg-end':'cg-warn'}>{best?'优先核对 '+best.label+' · 30 秒 '+delta(best.dps,base.dps)+'，90 秒 '+delta(best.long,base.long):'没有同时通过防御、续航和长短战输出检查的升级，建议保留现装备。'}</p></>:
        <p>{result?.blocked||trials?.blocked||'每行独立换装一次。仅点击试算后将成品属性经私有站点送至本机助手，原装备不变。'}</p>}
      {shown&&<p><b>单次尝试</b>　{plan.materials.join(' → ')}{price?' · 约 '+format_boss_price(price,context.rates.divineToExalted):' · 暂无一致报价'}。{plan.start?'假设第一步得到 '+plan.start+'，再点富豪石。':''}每行只展示一种可能结果，取物等可用最高档的中间值，不保证命中。品质对照单独计算。</p>}
      {plan.unknown>0&&<p className="cg-warn">{plan.unknown} 组词缀无法自动归组，请先核对空位与互斥组。以下只做属性假设。</p>}
      {plan.implicit&&<p>已补入底材固定属性。首领对照不触发击杀效果。</p>}
      <div className="wc-table"><table><thead><tr>{(current?['成品 / 搜索词','30 秒 DPS','对现装备','90 秒 DPS','生命 / 有效生命','净生命 / 秒','检查']:['成品 / 搜索词','目标档位','单次命中']).map(label=><th key={label}>{label}</th>)}</tr></thead>
      <tbody>{ranked.map(row=><tr key={row.raw}><td><details><summary>{row.label}</summary><pre style={{whiteSpace:'pre-wrap'}}>{row.raw}</pre></details></td>
        {!current?<><td>{row.side?row.side+' · 物等 '+row.level:'对照'}</td><td>{row.roll?pct(row.roll.p):'—'}</td></>:row.error?<td colSpan={6}>{row.error}</td>:<>
          <td>{number(row.dps)}</td><td>{delta(row.dps,base.dps)}{original?.dps&&plan.rows[0].label==='粘贴原件'&&row.raw!==plan.rows[0].raw&&<small> · 对原件 {delta(row.dps,original.dps)}</small>}</td><td>{number(row.long)}</td>
          <td>{number(row.life)} / {number(row.ehp)}</td><td>{row.life_net}</td><td>{row.blocked?'循环中断':!row.safe?'防御或机制风险':!row.stable?'续航不足':'通过'} {row.losses?.join(' · ')}</td></>}
      </tr>)}</tbody></table></div>
      <p>点击行名可展开成品。词缀来自 Craft of Exile，仅在另一侧已满、词缀组明确且两源权重一致时显示普通崇高石命中该档的概率。实际装备需求与关键机制仍需核对。</p>
    </>}
  </section>
}

export function weighted_craft({raw,context,set_prices}) {
  const reviewed=context.weights
  const {league}=context
  const [mode,set_mode]=use_state('phys')
  const [report,set_report]=use_state(null)
  const [pending,set_pending]=use_state(false)
  const [message,set_message]=use_state('')
  const [job_id,set_job_id]=use_state('')
  const physical=mode==='phys'
  use_effect(()=>{
    let cancelled=false,timer
    async function read_state() {
      try {
        const response=await fetch('/api/pob/jobs')
        if(!response.ok) throw Error('无法查询本机任务')
        const packet=await response.json()
        const job=packet.jobs.find(row=>row.league===league&&row.preset==='live_character')
        if(cancelled)return
        if(job?.craft_trials&&['queued','running'].includes(job.status)){
          set_pending(true)
          set_message((job.status==='queued'?'等待本机助手领取':'正在同步角色并复算装备副本')+' · 完成后自动更新，旧报告仅供对照。')
          timer=setTimeout(read_state,6000)
          return
        }
        const profile=await fetch('/api/atlas-profile?craft=1&league='+encodeURIComponent(league))
        if(!profile.ok)throw Error('暂时无法读取做装结果')
        const data=await profile.json()
        if(cancelled)return
        set_report(data?.league===league?data:null)
        set_message(job?.craft_trials&&job.status==='failed'?'上次试算失败 · '+job.error:job_id&&!data?.craft_trials?'未收到做装结果，请检查本机助手版本和主技能。':'')
        set_pending(false)
      }catch(error){if(!cancelled){set_message(error.message);set_pending(false)}}
    }
    read_state()
    return ()=>{cancelled=true;clearTimeout(timer)}
  },[league,job_id])
  async function simulate(craft_batch=undefined,batch_key=undefined) {
    set_pending(true)
    set_message('正在提交本机试算…')
    try {
      const response=await fetch('/api/pob/jobs',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({preset:'live_character',league,budget:100,craft_trials:true,craft_batch,batch_key})})
      const data=await response.json()
      if(!response.ok)throw Error(data.error||'任务提交失败')
      set_job_id(data.job_id+'-'+Date.now())
    }catch(error){set_pending(false);set_message(error.message)}
  }
  if(raw.trim())return create_element(batch_results,{key:raw,raw,context,simulate,pending,message,report})
  const routes=orb_choices.map(([name,minimum,label])=>({label,materials:[name],roll:ring_roll(mode,minimum,reviewed)}))
  return <section className="cg-card wc-panel">
    <div className="cp-line"><h2>example_exile · 做装还是直购</h2><button disabled={pending} onClick={()=>simulate()}>{pending?'PoB2 试算中…':'同步 example_exile 并用 PoB2 试算'}</button></div>
    {message&&<p role="status">{message}</p>}
    <p>独立配方 · 使用另一枚物等 81 的五词缀棱彩戒指，不消耗当前佩戴的装备。粘贴装备可切换到自定义成品对比。</p>
    <div className="cg-tiers">{['最后补物理点伤','最后补最大生命'].map((label,index)=><button key={label} aria-pressed={physical===(index===0)} onClick={()=>set_mode(index?'life':'phys')}>{label}</button>)}</div>
    <p><b>起始条件</b>　Prismatic Ring · 固有全元素抗性 +8% · 三个后缀为火抗 +39%、冰抗 +25%、力量 +32 · 前缀为命中 +238 和{physical?'生命 +120':'攻击附加 16 至 27 物理伤害'}。</p>
    <p><b>成功条件</b>　仅剩一个前缀，不开预兆。用下表任一崇高石，命中{physical?'物等 75 档攻击物理点伤，(12–19) 至 (22–32)':'物等 54 档最大生命，+120–139'}。其他结果计为失败。</p>
    {routes.every(row=>row.roll)&&create_element(cost_table,{key:mode,routes,context,set_prices})}
    <p>PoE 2 {reviewed.version} · <a href="https://poe2db.tw/us/Rings" target="_blank" rel="noreferrer">PoE2DB 戒指</a> 与 <a href="https://www.craftofexile.com/weightings?game=poe2" target="_blank" rel="noreferrer">Craft of Exile</a> 的 100 个前缀档位已核对。社区估计可能有偏差，非官方概率。</p>
    {create_element(profile_results,{report,mode,context})}
  </section>
}

export function pasted_weights({item,context,set_prices,set_weights_open}) {
  const reviewed=context.weights
  const code=reviewed.bases[item.name.toLowerCase()]
  const packet=reviewed.pools[code]
  const [side,set_side]=use_state(packet?.prefix.groups?'prefix':'suffix')
  const [excluded,set_excluded]=use_state([])
  const [target,set_target]=use_state('')
  const [required,set_required]=use_state('')
  const [check,set_check]=use_state(false)
  const [opposite,set_opposite]=use_state(false)
  if (item.stop||item.start!=='rare') return null
  if (!packet||!packet.prefix.groups&&!packet.suffix.groups) return <p className="cg-warn">该底材没有通过双源权重校验，保留单次预算，不推算成功率。</p>
  const group_pool=packet[side]
  const prefix=side==='prefix'
  const own=prefix?item.prefix:item.suffix
  const other=prefix?item.suffix:item.prefix
  const full=other>=3||opposite
  const choices=group_pool.groups?.filter(row=>row.tiers[0][0]<=item.level)||[]
  const goal=choices.find(row=>row.id===target)
  const levels=goal?.tiers.filter(row=>row[0]<=item.level).reverse()||[]
  const threshold=Number(required)||levels[0]?.[0]
  const valid=goal&&check&&own<3&&excluded.length>=own&&excluded.length<=2&&!goal.groups.some(id=>excluded.includes(id))
  const routes=valid?(full?orb_choices:[['Exalted Orb',0,'预兆限定'+(prefix?'前缀':'后缀')]]).map(([name,min,label])=>({
    label,materials:full?[name]:[prefix?'Omen of Sinistral Exaltation':'Omen of Dextral Exaltation',name],
    roll:weight_roll(group_pool,item.level,excluded,target,min,threshold)
  })).filter(row=>row.roll):[]
  return <details className="cg-card wc-panel" onToggle={event=>{if(event.target===event.currentTarget)set_weights_open(event.currentTarget.open)}}>
    <summary>按粘贴装备计算追加概率 · 物等 {item.level}</summary>
    <p>仅适用普通三前缀、三后缀的稀有底材。特殊词缀、催化剂、额外预兆或改变权重的效果请勿套用。</p>
    <div className="cg-controls">
      <label>追加方向<select value={side} onChange={event=>{set_side(event.target.value);set_excluded([]);set_target('');set_required('');set_check(false);set_opposite(false)}}>
        <option value="prefix">前缀</option><option value="suffix">后缀</option></select></label>
      <label>目标词缀<select value={target} onChange={event=>{set_target(event.target.value);set_required('')}}>
        <option value="">选择要命中的词缀</option>{choices.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
      {goal&&<label>最低接受档位<select value={threshold} onChange={event=>set_required(event.target.value)}>
        {levels.map(([level,,ranges])=><option key={level} value={level}>物等 {level} 起 · {ranges.map(value=>Array.isArray(value)?value.join('–'):value).join(' / ')}</option>)}</select></label>}
    </div>
    {group_pool.blocked?<p className="cg-warn">{group_pool.blocked}，暂停推算。</p>:<>
      <p>勾选已占用的{prefix?'前':'后'}缀组，最多两组。复合词缀按一组选择。</p>
      <div className="wc-groups">{choices.filter((row,index)=>choices.findIndex(entry=>entry.groups[0]===row.groups[0])===index).map(row=>{
        const id=row.groups[0]
        const selected=excluded.includes(id)
        return <label key={row.id}><input type="checkbox" checked={selected} disabled={!selected&&excluded.length>=2} onChange={()=>{set_excluded(selected?excluded.filter(key=>key!==id):[...excluded,id]);set_check(false)}}/> {choices.filter(entry=>entry.groups[0]===id).map(entry=>entry.name).join(' / ')}</label>
      })}</div>
      <label><input type="checkbox" checked={full} disabled={other>=3} onChange={event=>{set_opposite(event.target.checked);set_check(false)}}/> 另一侧已满，普通追加也只会落在目标侧</label>
      <label><input type="checkbox" checked={check} onChange={event=>set_check(event.target.checked)}/> 已逐组核对，目标侧有空位，所有同侧占用组均已勾选</label>
      {own>=3||excluded.length<own||goal?.groups.some(id=>excluded.includes(id))?<p className="cg-warn">空位不足、漏选或目标组已存在，不能计算。</p>:null}
      {routes.length>0&&create_element(cost_table,{key:[side,target,threshold,full,...excluded].join('-'),routes,context,set_prices})}
      <p>仅计算同条件底材上一次追加的概率，不代表下方角色配方。{!full?'另一侧未满时仅模拟定向预兆配合普通崇高石。':''} <a href={'https://poe2db.tw/us/'+packet.source} target="_blank" rel="noreferrer">PoE2DB</a> 与 Craft of Exile 社区权重 · {reviewed.date}</p>
    </>}
  </details>
}
