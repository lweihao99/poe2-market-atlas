import {createElement as create_element,useEffect as use_effect,useMemo as use_memo,useState as use_state} from 'react'
import {build_fit,plan_routes,tablet_names,variants} from '../lib/farm_plan.mjs'
import {tablet_search,waystone_search} from '../lib/farm_mods.mjs'
import {format_boss_price} from '../lib/season_sim.mjs'
import {affix_market,market_href} from '../../../public/affix-value.js'
import {tablet_help} from '../../../public/tablet-plan.js'
import {read_database} from '../../../public/db-reader.js'

const stamp=time=>new Date(time).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})
const groups={Waystones_top_tier:'高阶地图',Waystones_mid_tier:'中阶地图',Waystones_low_tier:'低阶地图'}
const targets={expedition:'先祖秘藏日志',breach:'裂隙裂片',delirium:'拟像裂片',abyss:'远古颚骨',ritual:'削切之预兆'}
const input_number=(value)=>Number.isFinite(value)?Number(value.toFixed(2)):'—'
const priority_text=['待核价','高压慎选','收益承压','低投入试刷','适合清群','社区实测','实收优先']
const label_for=plan=>tablet_names[plan.base]+(plan.settings.pair?' + '+tablet_names[plan.addon]:'单牌')
function search_box({title,selection,warning,language}){
 const [copied,set_copied]=use_state('')
 async function copy(text){
  try{await navigator.clipboard.writeText(text);set_copied(text)}
  catch{set_copied('failed')}
 }
 return <div className={'fp-box '+(warning?'fp-warning':'')}>
  <strong>{title}</strong>
  {selection.rows.map(row=><div key={row.key} className="fp-line"><small>{row.side}</small><span title={row.en}>{row.text}</span></div>)}
  {!selection.rows.length&&<p>当前词池缺少可核实的目标。</p>}
  {selection.expressions.map((text,index)=><div className="fp-copy" key={text}><code>{text}</code>
   <button type="button" onClick={()=>copy(text)}>{copied===text?'已复制':'复制'+(selection.expressions.length>1?' '+(index+1):'')}</button></div>)}
  {copied==='failed'&&<small>请直接选择搜索词复制。</small>}
  {selection.overlap>0&&<small>同池另有 {selection.overlap} 类可能命中，请核实原文。</small>}
  {selection.rows.some(row=>!row.token)&&<small>部分{language==='cn'?'中文':'英文'}词缀无法准确区分，已跳过。</small>}
 </div>
}
function tablet_panel({rows,base,market,language,variant}){
 const [rare,set_rare]=use_state(variant==='Rare')
 const section=use_memo(()=>tablet_search(rows,base,language,market,{rare}),[rows,base,language,market,rare])
 const {plan}=section
 const [index,select]=use_state(0)
 const option=plan.options[index]||plan.best
 const quotes=option?[...option.signal.items,...(option.boost?.items||[])]:[]
 const oldest=quotes.length?Math.min(...quotes.map(q=>Date.parse(q.stamp))):null
 return <div className="fp-mods">
  <div className="fp-head"><h3>{tablet_names[base]}碑牌 · 词缀估值</h3><a href={'/?workspace=brain&group='+section.group+'&rarity='+(rare?'Rare':'Magic')+'&lang='+language+'#builds'}>全部词缀与粘贴实测</a></div>
  {option?<div className="av-panel">
   <div className="av-title"><strong>{index?'备选':'首选'} · {option.title}　{option.action}</strong>
    <select aria-label={tablet_names[base]+'洗牌目标'} value={rare?'Rare':'Magic'} onChange={event=>{set_rare(event.target.value==='Rare');select(0)}}>
     <option value="Magic">魔法 · 一前一后</option><option value="Rare">稀有 · 三词缀核心</option>
    </select>
   </div>
   {plan.options.length>1&&<div className="tp-options">{plan.options.map((choice,i)=><button type="button" key={choice.title} aria-pressed={option===choice} onClick={()=>select(i)}>{i?'备选':'首选'} · {choice.title}　{choice.action}</button>)}</div>}
   <div className="tp-signal">{option.reason}{option.boost&&<small>附加精华遭遇 · {option.boost.label}</small>}</div>
   {create_element(search_box,{title:'组合搜索 · 每条都要命中',language,selection:{
    rows:option.entries.map((entry,i)=>({key:entry.key,side:entry.row.side==='Prefix'?'前缀':'后缀',text:entry.row.cn?.[0]||entry.row.lines[0],en:entry.row.lines[0],token:option.tokens[i]})),
    expressions:option.expression?[option.expression]:[],overlap:0
   }})}
   {!option.expression&&<small>当前语言无法在 50 字符内准确区分整组，未生成宽松替代词。</small>}
   <small>{option.note} {plan.caution}。{rare?'需已解锁稀有碑牌对应词缀上限。':''}</small>
   <details><summary>估值依据 · {market.league} {oldest?stamp(oldest):'仅按机制'}</summary>
    <p>{tablet_help}</p>
    {quotes.map(q=><div className="av-line" key={q.name}><a href={market_href(q)}>{q.name} ↗</a><span>{input_number(q.price)} EX</span></div>)}
    {option.entries.map(entry=>entry.valuation?.kind==='direct'&&<small key={entry.key}>{entry.valuation.detail}</small>)}
   </details>
  </div>:<small>当前词池未找到可用组合，请查看全部词缀。</small>}
  <div className="fp-columns">
   {create_element(search_box,{title:'单词缀初筛 · 命中任一核心',selection:section.good,language})}
   {create_element(search_box,{title:'慎选 · 增加难度或随机性',selection:section.bad,warning:true,language})}
  </div>
 </div>
}
function search_panel({route,fit,db,problem,retry,market}){
 const [language,set_language]=use_state('us')
 const [tier,set_tier]=use_state('Waystones_top_tier')
 const [sample,set_sample]=use_state('')
 const rows=db?.rows
 const search=use_memo(()=>{
  if(!rows)return null
  return waystone_search(rows,fit,language,tier)
 },[rows,route.base,route.addon,fit,language,tier])
 if(!search)return <p>{problem?'词池暂不可用，未沿用固定搜索词。':'正在读取 PoE2DB 词池…'} {problem&&<button onClick={retry}>重试</button>}</p>
 const map=search
 const warnings=map.rows.filter(entry=>entry.token&&new RegExp(entry.token,'i').test(sample))
 const tablet_sections=[route.base,...(route.settings.pair?[route.addon]:[])]
 return <div className="fp-mods">
  <div className="fp-head"><h3 id="tablet-priority">洗牌与开图检查</h3><div>
   <select aria-label="游戏搜索语言" value={language} onChange={event=>set_language(event.target.value)}><option value="us">英文搜索</option><option value="cn">简体中文搜索</option></select>
   <select aria-label="引路石阶级" value={tier} onChange={event=>set_tier(event.target.value)}>{Object.entries(groups).map(([id,title])=><option key={id} value={id}>{title}</option>)}</select>
  </div></div>
  {tablet_sections.map((base,i)=>{const variant=(i?route.side:route.main).variant;return create_element(tablet_panel,{key:market.league+base+variant,base,rows,language,market,variant})})}
  <details className="fp-danger" open={!fit.safe||undefined}><summary>开图前排雷 · {groups[tier]} · {map.rows.length} 类重点风险</summary>
   {create_element(search_box,{title:'高亮后复核，避免同时叠加',selection:map,warning:true,language})}
   <textarea aria-label="检查引路石" maxLength={7000} rows={3} value={sample} onChange={event=>set_sample(event.target.value)} placeholder="粘贴游戏内 Ctrl+C 的引路石，检查所选语言的风险词缀"/>
   {sample.trim()&&<p role="status">{warnings.length?'命中 '+warnings.length+' 项 · '+warnings.map(r=>r.text).join(' / '):'未命中当前重点风险，请核对语言、地图阶级和其他词缀。'}</p>}
  </details>
  <small>PoE2DB {db.manifest.release} · {stamp(db.manifest.oldest)} 起采集。每组 ≤50 字符。组合搜索需同时命中，单词缀初筛命中任一项。未命中也可能有风险。</small>
  {(db.manifest.missing?.length>0||Date.now()-db.manifest.oldest>36*3600000||problem)&&<p className="fp-caution">数据库部分内容待更新，请核对游戏原文。 <button onClick={retry}>刷新</button></p>}
 </div>
}
const loot_names={'Omen of Light':'光明预兆','Omen of Abyssal Echoes':'深渊回响预兆'}
function farm_research({packet,route,plans,choose,price,now,retry}){
 if(!packet)return <p role="status">正在核对社区实测…</p>
 if(packet.error)return <p>社区资料暂不可用，未补入示例。 <button onClick={retry}>重试</button></p>
 if(packet.unsupported)return <p>目前仅跟踪 {packet.active} 交易赛季，未跨服使用掉率。</p>
 const available=plans.filter(plan=>plan.samples.length)
 const matches=plans.filter(plan=>plan.samples.some(sample=>!sample.status))
 const reviewed=packet.notes?.length||0
 const incomplete=packet.sources.some(feed=>feed.error||feed.missing||feed.pending||feed.unverified)
 return <div className="fp-research">
  <div className="fp-head">
   <strong>社区实测 · {matches.length} / {plans.length} 条路线可估净收益</strong>
   <div>{available.map(plan=><button type="button" aria-pressed={route===plan} key={plan.key} onClick={()=>choose(plan.key)}>{plan.title} · {plan.samples.length} 组{plan.samples.every(s=>s.status)?'参考':''}</button>)}</div>
  </div>
  {route.samples.length===0&&<p>{route.title}暂无同季可核实的社区逐项产出。{incomplete?'部分来源待核验。':''}</p>}
  {route.samples.length>0&&<>
   <div className="fp-columns">{route.samples.map((sample,index)=><div className="fp-box" key={sample.url+index}>
    <strong>{sample.maps} 张 · {sample.details}</strong>
    <small>{sample.status||'符合估值条件'} · {sample.patch} · {sample.source==='reviewed'?'人工核录':'自动采集'} {sample.updated?.slice(0,10)}　<a href={sample.url} target="_blank" rel="noreferrer">查看原始记录</a></small>
    <div className="fp-loot"><span>物品</span><span>总件数</span><span>件 / 图</span><span>价值 / 图</span></div>
    {sample.lines.map(line=><div key={line.name} className="fp-loot"><span title={line.name}>{loot_names[line.name]||line.name}</span><span>{line.total}</span><span>{Number(line.each.toPrecision(3))}</span><span title={'单价 '+price(line.value)}>{price(line.amount)}</span></div>)}
    <strong>{sample.missing?'已核价部分':'所列物品'} · {price(sample.sum)} / 图</strong>
    <small>去掉价值贡献最高的一项后 {price(sample.stress_sum)} / 图{sample.missing?' · '+sample.missing+' 项缺价':''}</small>
   </div>)}</div>
   <p>件数均值不等于出货概率。来源未给出逐图命中数，0 件也不能说明不会掉落。以上为当季行情毛值，未扣成本与折价。不同配置分开看。</p>
  </>}
  <details><summary>采集记录 · {stamp(packet.checked)} 检查{incomplete?' · 覆盖不全':''}</summary>
   {packet.sources.map(feed=><div key={feed.id}><p><a href={feed.url} target="_blank" rel="noreferrer">{feed.name}</a>　{feed.error?(feed.reason||'读取失败')+'，旧记录仅供参考':('发现相关策略 '+feed.found+' 条 · 本季记录 '+feed.records.filter(r=>!r.stale).length+' 组 · 排除其他赛季 '+feed.older.length+' 条'+(feed.missing?' · 读取失败 '+feed.missing:'')+(feed.unverified?' · 缺少可核实的数量或版本 '+feed.unverified:'')+(feed.pending?' · 待检查 '+feed.pending:''))}</p>
   {feed.older.slice(0,4).map(row=><small key={row.url}><a href={row.url} target="_blank" rel="noreferrer">{tablet_names[row.base]} · {row.league}</a>　</small>)}</div>)}
   <p>另有 {reviewed} 组人工核录，仅供参考。公开目录通常每 6 小时检查一次，失败后提前重试，预计下次 {stamp(packet.next)}。物品价格随站内行情更新。</p>
   {now>=packet.next&&<button onClick={retry}>检查新记录</button>}
  </details>
 </div>
}
export function farm_plan({league,items,rates,sessions,on_pick}){
 const storage='atlas-plan:v2:'+league
 const [packet,set_packet]=use_state(null)
 const [report,set_report]=use_state(null)
 const [choice,choose]=use_state(()=>new URLSearchParams(location.search).get('route')||'')
 const [prefs,save]=use_state(()=>{try{
  const saved=localStorage.getItem(storage)
  if(saved)return JSON.parse(saved)||{}
  const old=JSON.parse(localStorage.getItem('atlas-plan:v1:'+league)||'{}')||{}
  for(const [key,row] of Object.entries(old)){
   if(key==='ritual')delete row.count
   row.alchemy=0
   row.variant='Normal'
   row.side_variant='Normal'
  }
  return old
 }catch{return {}}})
 const [db,set_db]=use_state(null)
 const [problem,set_problem]=use_state(false)
 const [refresh_id,reload]=use_state(0)
 const [now,tick]=use_state(Date.now)
 use_effect(()=>{try{localStorage.setItem(storage,JSON.stringify(prefs))}catch{}},[prefs,storage])
 use_effect(()=>{
  let active=true
  async function refresh(){
   try{
    const reply=await fetch('/api/atlas-profile?league='+encodeURIComponent(league),{cache:'no-store'})
    const data=reply.ok?await reply.json():null
    if(active)set_report(data)
   }catch{if(active)set_report(null)}
  }
  async function refresh_db(){
   try{const data=await read_database();if(active){set_db(data);set_problem(false)}}catch{if(active)set_problem(true)}
  }
  async function check_samples(){
   try{
    const reply=await fetch('/api/farm-evidence?league='+encodeURIComponent(league),{cache:'no-store'})
    if(!reply.ok)throw Error()
    const data=await reply.json()
    if(active)set_packet(data.league===league||data.unsupported?data:{error:true})
   }catch{if(active)set_packet({error:true})}
  }
  check_samples()
  const sample_timer=setInterval(check_samples,900000)
  refresh()
  refresh_db()
  const timer=setInterval(refresh,300000)
  const check=setInterval(()=>tick(Date.now()),30000)
  const db_timer=setInterval(refresh_db,3600000)
  return ()=>{active=false;clearInterval(sample_timer);clearInterval(timer);clearInterval(check);clearInterval(db_timer)}
 },[league,refresh_id])
 const fit=use_memo(()=>build_fit(report,league,now),[report,league,now])
 const market=use_memo(()=>affix_market(items,league,now),[items,league,now])
 const plans=use_memo(()=>plan_routes(items,league,sessions,fit,now,prefs,packet),[items,league,sessions,fit,now,prefs,packet])
 const highlights=use_memo(()=>{
  if(!db?.rows)return {}
  const tablets=db.rows.filter(row=>row.kind==='mod'&&row.group.endsWith('_Tablet'))
  return Object.fromEntries(plans.map(r=>[r.base,tablet_search(tablets,r.base,'us',market,{rare:r.main.variant==='Rare'}).plan.best]))
 },[db,plans,market])
 const best=plans[0]
 const route=plans.find(r=>r.key===choice)??best
 const {title,key,guide,addon,target,history,observed,settings,result,defaults,main,side,unit}=route
 const {pair,personal,community,manual,waiting}=settings
 const draft=prefs[key]??{}
 function update(field,value){choose(key);save(prev=>({...prev,[key]:{...prev[key],[field]:value}}))}
 const money=value=>format_boss_price(value,rates.divineToExalted)
 const price=value=>Number.isFinite(value)?money(value):'待核价'
 const field=(id,label,max=1e9)=><label>{label}<input type="number" step={max===10?1:'any'} min={max===10?1:0} max={max} value={draft[id]??defaults[id]} onChange={event=>update(id,event.target.value)}/></label>
 const tablet=(entry,id,name)=><label>{name}碑牌<select value={draft[id]??'auto'} onChange={event=>update(id,event.target.value)}>
  <option value="auto">自动 · 低价优先</option>
  {entry.options.map(opt=><option key={opt.variant} value={opt.variant}>{variants[opt.variant]} · {price(opt.quote?.value)}</option>)}
 </select></label>
 const extra=side.price!=null&&Number.isInteger(settings.second_uses)&&settings.second_uses>0&&settings.second_uses<=10?side.price/settings.second_uses:null
 const headline=best.priority<3?'暂不加码 · 先核对成本':best.priority===6?'优先复刷 '+label_for(best):best.priority===5?'社区实测可试 · '+label_for(best):'试刷候选 · '+label_for(best)
 const deficit=fit.deficits.map(entry=>entry.label+'抗 '+entry.value+'%').join('、')
 const scenario=personal?'近 7 天实收重算':community?'社区实测重估':manual?'自定义情景':'仅核算投入'
 const baseline=waiting?'暂无匹配的完整实测。候选按角色适配和成本筛选，暂不预测利润。':community?'按同季同碑牌 '+community.maps+' 张记录和当前行情重估，成功率 '+settings.clear+'%，变现率 '+settings.sale+'%，每图 '+settings.minutes+' 分钟。去掉最高价值品类后 '+price(route.stress)+' / 小时。':personal?'沿用 '+history.maps+' 张实收和耗时，含失败及交易折价。'+(route.exact?'已匹配碑牌组合。':'旧记录未标注碑牌组合。'):'每 10 张成功图按 '+input_number(settings.count)+' 件'+targets[key]+'、其他收入 '+price(settings.other)+'、成功率 '+input_number(settings.clear)+'%、变现率 '+input_number(settings.sale)+'% 估算。未采用实测掉率。'
 const costs_known=!result.error&&Number.isFinite(result.cost)
 const risk=fit.reliable?(deficit?'重点核对 '+deficit+'。':'元素抗性达标，仍需检查地图词缀。'):'近期角色数据不全，先按低投入试刷。'
 return <section className="farm-summary fp">
  <header className="fp-head">
   <div><small>路线建议　/　{league}</small><h2>{headline}</h2></div>
   <div><button onClick={()=>document.getElementById('tablet-priority')?.scrollIntoView({block:'start'})}>洗碑牌与复制正则 ↓</button>{choice&&<button onClick={()=>choose('')}>跟随推荐</button>}<a href="/?workspace=simulate#builds">同步角色 ↗</a></div>
  </header>
  <p>{fit.reliable&&<b>{fit.label} · {fit.main} {fit.weapon_set?'· 武器组 '+fit.weapon_set:''}　</b>}{risk} {!fit.safe?'先用单牌，避免叠加额外伤害和怪群。':fit.fast?'技能有清群潜力，可试计时玩法。':'先选可控节奏，实测清图速度。'}</p>
  <div className="fp-routes">
   {plans.map(r=><button type="button" key={r.key} aria-pressed={r.key===key} onClick={()=>choose(r.key)}>
    <b>{r.title}{r===best&&best.priority>=5?' · 推荐':''}</b><span>{price(r.cost)} / 图</span>
    <small>{r.thin?'流动性待核':priority_text[r.priority]}{r.priority>=5?' · '+price(r.stress)+'/h':r.samples.length?' · 有样本':''}</small>
    {highlights[r.base]&&<small className="tp-quick">{highlights[r.base].action} · {highlights[r.base].title}</small>}
   </button>)}
  </div>
  {create_element(farm_research,{packet,route,plans,choose,price,now,retry:()=>reload(id=>id+1)})}
  <div className="fp-projection">
   <div className="fp-head"><h3>{label_for(route)} · {scenario}</h3>
    <button onClick={()=>document.getElementById('farm-inputs')?.setAttribute('open','')||document.getElementById('farm-inputs')?.scrollIntoView({block:'nearest'})}>调整预算与产出</button>
   </div>
   {route.priority<3&&<p className="fp-caution">{route.thin?'成交或挂单不足，暂不推荐。':!route.viable?'缺有效报价，暂停推荐。':route.priority===2?'保守测算回报不足，先降低成本。':'当前为高压方案，仅作对比。'}</p>}
   {result.error?<p role="alert">{result.error}</p>:<>
    <div className="fp-kpis" aria-live="polite">
     {[['每图投入',result.cost],['每图变现',result.gross],['每图净收益',result.net],['净时薪',result.hourly]].map(([label,value],index)=><div key={label}>
      <small>{label}</small><strong className={index<2?'':value>0?'fp-positive':value<0?'fp-negative':''}>{waiting&&index>0?'待实测':price(value)}</strong>
     </div>)}
    </div>
    <p>{baseline}</p>
    <p>主牌 {price(result.main_cost)}{pair?' + 副牌 '+price(result.extra):''} + 引路石 {price(settings.stone)} + 通货与杂费 {price(result.materials+settings.roll)} / 图。{!settings.stone?'自备引路石按零现金支出，未扣转卖价值。':''}</p>
    {!personal&&!community&&<p>{manual&&<>不出目标时净收益 <b>{price(result.without_target)} / 图</b>。</>}{result.needed!=null?(waiting?'仅靠目标物，':'计入其他收入后，')+'按 '+settings.clear+'% 成功率、'+settings.sale+'% 变现率，每 10 张成功图需 '+result.needed+' 件目标物回本。':'没有有效变现或目标报价，无法推算回本件数。'}</p>}
    {personal&&<p>去掉净时薪最高一轮，按当前成本剩 {price(route.stress)} / 小时。</p>}
   </>}
  </div>
  <div className="fp-head"><h3>碑牌搭配 · {title}</h3>
   <label className="fp-toggle"><input type="checkbox" checked={pair} onChange={event=>update('pair',event.target.checked)}/> 比较加挂{tablet_names[addon]}</label>
  </div>
  <div className="fp-columns">
   <div className="fp-box">
    <strong>{title} · {variants[main.variant]} {price(main.price)} / 块</strong>
    <p>{guide}</p>
    <small>{main.quote?.listings??'—'} 挂单 · {settings.uses} 次分摊，按实际余次调整。行情未区分具体词缀与剩余次数。</small>
   </div>
   <div className="fp-box">
    <strong>{tablet_names[addon]} · {variants[side.variant]} {price(side.price)} / 块</strong>
    <p>{!fit.safe?'暂缓加挂。':addon==='Irradiated'?'稳定通关后再叠难度。':'有空槽且能稳定清群时再加挂。'}{extra!=null?'每图至少多变现 '+price(extra)+' 才能覆盖副牌。':'先核对副牌售价与余次。'}</p>
    <small>副牌增产没有可靠样本，仅计额外投入。</small>
   </div>
  </div>
  <p>回本参照 · {targets[key]} / {target}　<b>{price(unit)}</b> / 件　{route.oldest&&<small>行情最早 {stamp(route.oldest)} · 当季汇率 {input_number(rates.divineToExalted)} EX / div</small>}</p>
  {history?<label className="fp-toggle"><input type="checkbox" checked={personal} onChange={event=>update('personal',event.target.checked)}/> 采用近 7 天 {history.rounds} 轮实收</label>:<small>当前组合已有 {route.exact?observed.rounds:0} 轮 · {route.exact?observed.maps:0} 张实收。满 3 轮、20 张，去掉最好一轮后仍有 10 张，自动切到实收重算。</small>}
  <details id="farm-inputs" className="map-options" open={result.error?true:undefined}>
   <summary>调整每图投入、碑牌余次和收益假设</summary>
   {!personal&&<label className="fp-toggle"><input type="checkbox" checked={manual} onChange={event=>update('manual',event.target.checked)}/> 使用自定义产出试算，不参与收益排名</label>}
   <div className="fp-fields">
    {tablet(main,'variant',title)}{field('uses','主牌剩余次数',10)}
    {pair&&<>{tablet(side,'side_variant',tablet_names[addon])}{field('second_uses','副牌剩余次数',10)}</>}
    {field('stone','引路石单价 EX')}{field('roll','其他成本 EX / 图')}
    {field('alchemy','炼金石 / 图 · '+price(route.alchemy?.value))}{field('chaos','混沌石 / 图 · '+price(route.chaos?.value))}
    {!personal&&<>{field('minutes','分钟 / 图（含失败）')}{manual&&<>{field('count',targets[key]+' / 10 张成功图')}{field('other','其他毛收入 EX / 10 张成功图')}</>}{field('clear','成功率 %',100)}{field('sale','变现率 %',100)}</>}
   </div>
   <p>通货按每图平均消耗，可填小数。若洗牌用 2 颗混沌石、可用 10 次，填 0.2。已计入的通货和目标产出不要重复填写。</p>
   <button onClick={()=>save(prev=>({...prev,[key]:{}}))}>恢复本路线默认值</button>
  </details>
  {create_element(search_panel,{route,fit,db,problem,market,retry:()=>reload(id=>id+1)})}
  <div className="fp-head">
   <details className="map-method"><summary>推荐与估算依据</summary>
    <p>只使用同赛季、近 72 小时的角色报告和 1 小时内的市场参考价。优先看去掉最好一轮后仍盈利的个人路线。个人记录仅匹配相同碑牌组合。其次取当季同组合中图数最多、至少 30 张、有完整报价且配置已核实的社区批次，去掉价值贡献最高的一项仍盈利才推荐。仅按碑牌种类和数量匹配，地图词缀、天赋和操作效率可能不同。无样本时按角色适配和投入列出试刷候选。</p>
    <p>情景每图净收益 =（目标单价 × 每 10 张成功图的件数 + 其他毛收入）× 成功率 × 变现率 ÷ 10 − 每图投入。洗牌目标来自数据库，未直接换算成掉率。大额自动换算 div。</p>
    <p>低价优先按同类碑牌的普通、魔法、稀有参考报价比较，优先保留至少 10 条挂单的品级。实际余次、词缀溢价和交易时间需要自行确认。</p>
   </details>
   <button disabled={!costs_known} onClick={()=>{on_pick(key,result.cost,label_for(route),route.setup);document.getElementById('map-record')?.scrollIntoView({behavior:'smooth'})}}>带入{title}成本并记录实收</button>
  </div>
 </section>
}
