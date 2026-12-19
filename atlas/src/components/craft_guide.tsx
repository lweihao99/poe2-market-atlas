import {createElement as create_element, useEffect as use_effect, useState as use_state} from 'react'
import {craft_paste} from './craft_planner'
import {reviewed} from '../lib/weighted_craft.mjs'
import {weighted_craft} from './weighted_craft'
import {craft_slots, craft_targets, craft_plan, craft_quote} from '../lib/craft_guide.mjs'
import {format_boss_price} from '../lib/season_sim.mjs'

export function craft_guide({items, rates, league}) {
  const [packet,set_packet]=use_state(null)
  use_effect(()=>{
    let active=true
    async function check_weights(){
      try{
        const response=await fetch('/api/pob/craft-weights',{cache:'no-store'})
        if(!response.ok)throw Error()
        const data=await response.json()
        if(active)set_packet(data)
      }catch{if(active)set_packet(last=>({...last,offline:true}))}
    }
    check_weights()
    const timer=setInterval(check_weights,3600000)
    return ()=>{active=false;clearInterval(timer)}
  },[])
  const weights=packet?.weights?.catalog?packet.weights:reviewed
  const outdated=!weights.checked_at||Date.now()-Date.parse(weights.checked_at)>36*3600000
  const [raw,set_raw] = use_state(()=>{
    const params=new URLSearchParams(location.search)
    const base=params.get('db_base')||''
    const group=params.get('db_group')||''
    const level=Number(params.get('db_level'))
    if(!/^[a-zA-Z0-9 '\u2019-]{2,90}$/.test(base)||!/^[a-zA-Z_]{3,30}$/.test(group)||!Number.isInteger(level)||level<1||level>100)return ''
    return 'Item Class: '+group.replaceAll('_',' ')+'\nRarity: Normal\n'+base+'\n--------\nItem Level: '+level
  })
  const [slot,set_slot] = use_state('heavy')
  const [goal,set_goal] = use_state('Abrasion')
  const [tier,set_tier] = use_state(1)
  const [start,set_start] = use_state('magic')
  const [finish,set_finish] = use_state(false)
  const [blocked,set_blocked] = use_state(false)
  const [conflict,set_conflict] = use_state(false)
  const [quality,set_quality] = use_state('0')
  const [gain,set_gain] = use_state('1')
  const [sockets,set_sockets] = use_state(0)
  const [filled,set_filled] = use_state(0)
  const [base,set_base] = use_state('')
  const [buy,set_buy] = use_state('')
  const [chance,set_chance] = use_state('')
  const [inventory,set_inventory] = use_state({})
  const [prices,set_prices] = use_state({})
  const [digest,set_digest] = use_state(null)
  const [copied,set_copied] = use_state('')
  use_effect(() => {
    const controller = new AbortController()
    fetch('/api/craft-exchange?league='+encodeURIComponent(league),{signal:controller.signal})
      .then(async response => response.ok ? response.json() : {})
      .then(data => {if(!controller.signal.aborted) set_digest(data)})
      .catch(() => {if(!controller.signal.aborted) set_digest({})})
    return () => controller.abort()
  },[league,items])
  use_effect(()=>{set_copied('')},[slot,goal,start,tier,finish,quality,gain,sockets,filled,inventory,prices,digest,blocked,conflict,items])
  function change_start(next, next_slot=slot) {
    set_start(next)
    set_finish(next === 'rare' && next_slot === 'heavy')
    set_conflict(false)
    set_base('')
    set_buy('')
    set_chance('')
    set_quality('0')
    set_sockets(0)
    set_filled(0)
    set_gain('1')
  }
  function open_finish(item) {
    set_slot('heavy')
    set_goal('Abrasion')
    change_start('rare','heavy')
    set_blocked(false)
    set_quality(String(item.quality))
    set_sockets(item.holes)
    set_filled(item.holes)
    set_raw('')
  }
  const targets = craft_targets(slot)
  const target = targets.find(row => row.id === goal)
  const rare = start === 'rare'
  const white = start === 'white'
  const money = value => format_boss_price(value,rates.divineToExalted)
  const context = {weights,league,items,digest,prices,inventory,rates}
  const tiers = ['','Greater '].map(prefix=>craft_quote(prefix+'Essence of '+goal,context))
  const fair = tiers.every(row=>row.price && !(row.conflict && row.source==='GGG'))
  const plan = craft_plan({...context, slot, target_id:goal, tier, start, blocked, conflict, finish,
    quality:parseInt(quality,10) === Number(quality) ? Number(quality) : NaN, gain:Number(gain), sockets, filled, base, chance})
  const title = craft_slots[slot][0]+' · '+(rare ? '物理武器收尾' : target.label+' '+target.ranges[tier])
  const compare = plan.mean !== null && !plan.stop && Number(buy)>0 && !plan.conflict
  const gap = Number(buy)-plan.mean
  const time = stamp => new Date(stamp * 1000).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})
  const shopping = plan.steps?.filter(row => row.need).map(row => row.name+' × '+row.need).join('\n')
  async function copy_list() {
    try {
      await navigator.clipboard.writeText([title,league,shopping,'单轮补购约 '+money(plan.cash)+'（不含底材）'].join('\n'))
      set_copied('已复制')
    } catch {set_copied('请手动复制')}
  }
  return <section className="craft-guide">
    {create_element(craft_paste,{raw,set_raw,context,set_inventory,set_prices,open_finish,comparison:<>
    <p className="wc-status">词缀库 · {weights.patch||weights.version} · {Object.keys(weights.catalog.items).length} 个底材 · {weights.checked_at?'核对于 '+new Date(weights.checked_at).toLocaleString('zh-CN'):'随站快照 '+weights.date} · 本机助手每 24 小时复核{packet?.offline?' · 暂时无法连接':packet?.status?.valid===false?' · 更新失败，保留上次数据':outdated?' · 待更新':''}</p>
    {create_element(weighted_craft,{raw,context,set_prices})}
    </>})}
    {!raw.trim()&&<>
    <h2>手动规划</h2>
    <div className="cg-controls">
      <label>装备部位<select value={slot} onChange={event=>{
        const next=event.target.value
        set_slot(next)
        set_goal(craft_targets(next)[0].id)
        change_start('magic',next)
      }}>{Object.entries(craft_slots).map(([id,row])=><option key={id} value={id}>{row[0]}</option>)}</select></label>
      <label>现在有什么<select value={start} onChange={event=>change_start(event.target.value)}>
        <option value="magic">合格蓝底 · 定向升黄</option><option value="white">白底 · 从零开始</option>
        <option value="rare">已有黄装{slot==='heavy'?' · 物理收尾':''}</option>
      </select></label>
      {!rare && <label>想要的词缀<select value={goal} onChange={event=>{set_goal(event.target.value);set_buy('');set_chance('');set_conflict(false)}}>
        {targets.map(row=><option key={row.id} value={row.id}>{row.label} · {row.side}缀</option>)}
      </select></label>}
    </div>
    {!rare && <div className="cg-tiers">{['普通','高阶'].map((name,index)=>{
      const quote = tiers[index]
      return <button key={name} type="button" aria-pressed={tier===index} onClick={()=>{set_tier(index);set_buy('')}}>
        <span>{name}精华　{target.ranges[index]}</span><strong>{money(quote.price)}{quote.conflict && quote.source==='GGG' ? ' · 价差大' : ''}</strong>
      </button>
    })}</div>}
    {!rare&&!blocked&&!conflict&&fair&&<p className="cg-end">{tiers[1].price<=tiers[0].price?'高阶区间更高，当前单价也不贵于普通精华。':'如普通区间已够用，每件可省 '+money(tiers[1].price-tiers[0].price)+'。'}</p>}
    <div className="cg-checks">
      {slot==='heavy'&&!rare&&<label><input type="checkbox" checked={finish} onChange={event=>{set_finish(event.target.checked);set_buy('')}}/>追加物理收尾 · 20% 品质与两孔</label>}
      {!rare&&!white&&<label><input type="checkbox" checked={conflict} onChange={event=>set_conflict(event.target.checked)}/>同组冲突或无位置</label>}
      <label><input type="checkbox" checked={blocked} onChange={event=>set_blocked(event.target.checked)}/>已腐化 / 不可修改</label>
    </div>
    {finish&&<div className="cg-controls">
      <label>当前品质 %<input type="number" min="0" max="30" value={quality} onChange={event=>set_quality(event.target.value)}/></label>
      <label>每颗磨刀石增加 %<input type="number" min="1" max="20" value={gain} onChange={event=>set_gain(event.target.value)}/></label>
      <label>已有总孔数<select value={sockets} onChange={event=>{set_sockets(+event.target.value);set_filled(0)}}>{[0,1,2].map(n=><option key={n}>{n}</option>)}</select></label>
      <label>已占用孔数<select value={filled} onChange={event=>set_filled(+event.target.value)}>{[0,1,2].slice(0,sockets+1).map(n=><option key={n}>{n}</option>)}</select></label>
    </div>}
    {finish&&<p>品质增量随物等变化。默认按每颗 +1% 备料，请用游戏实际增量校正。占用孔不替换。</p>}
    {plan.stop ? <p className="cg-warn" role="alert">{plan.stop}</p> : <>
      <div className="studio-verdict" aria-live="polite">
        <div><small>{white?'白底一次合格时 · ':''}{plan.missing?'已知材料小计':'单件材料估值'}</small><strong>{money(plan.subtotal)}</strong><small>{plan.missing?plan.missing+' 种缺价，请补单价':'不含底材和额外重试'}</small></div>
        <div><small>扣除库存还要买</small><strong>{money(plan.cash)}</strong><small>{plan.steps.filter(row=>row.need).length} 种材料 · 单轮</small></div>
        <div><small>{white?'含底材 · 平均做成':'含底材 · 本次总值'}</small><strong>{plan.mean===null?'待补信息':money(plan.mean)}</strong><small>{plan.mean===null?'见下方成本比较':white?'九成预算 '+money(plan.budget):'含自有材料的价值'}</small></div>
        <button disabled={!shopping} onClick={copy_list}>{copied || (shopping?'复制采购单':'无需补购')}</button>
      </div>
      {copied==='请手动复制'&&<pre>{shopping}</pre>}
      <div className="cg-grid">
        <div className="cg-card">
          <h2>操作顺序</h2>
          <p>{rare?'先确认这把物理武器值得继续投入，且能开两孔。':craft_slots[slot][1]}</p>
          {plan.steps.map((row,index)=><div className="cg-step" key={row.name}>
            <span>{index+1}</span><div><b>{row.title}</b><div>{row.name} × {row.count}</div><p>{row.detail}</p></div>
          </div>)}
          <p className="cg-end">{rare?(plan.steps.length?'完成后核对面板物理伤害，不继续腐化。':'品质和孔位均已完成，无需继续投入。'):'升黄后先停手。只保证所选词缀区间，其他词缀、满值和后续崇高石不在预算内。'}</p>
        </div>
        <div className="cg-card">
          <h2>材料清单</h2>
          <p>{!digest?'核对官方小时成交中…':digest.league===league&&digest.quotes?.length?'GGG · '+time(digest.start)+' 起一小时 · 本地时间':'暂无官方成交，使用站内报价或补价'}</p>
          {plan.steps.map(row=><div className="cg-material" key={row.name}>
            <div><b>{row.name} × {row.count}</b><strong>缺 {row.need}</strong></div>
            <p>{row.source} · 每个 {money(row.price)}{row.pair&&row.source!=='GGG'?'　GGG '+money(row.pair.price)+' × '+row.pair.units.toLocaleString()+' 个':row.source==='GGG'?'　成交 '+row.pair.units.toLocaleString()+' 个':''}{row.market&&row.source!=='poe.ninja'?'　poe.ninja '+money(row.market):''}</p>
            {row.conflict&&<p className="cg-warn">两源差异 ≥ 25%，请核对后填写可买单价。</p>}
            <div>
              <label>已有<input type="number" min="0" placeholder="0" value={inventory[row.name]??''} onChange={event=>set_inventory({...inventory,[row.name]:event.target.value})}/></label>
              <label>单价 EX<input type="number" min="0" step="any" placeholder={row.price?.toFixed(3)??'待填'} value={prices[row.name]??''} onChange={event=>set_prices({...prices,[row.name]:event.target.value})}/></label>
            </div>
          </div>)}
          <p>优先使用手填价，其次为 GGG 对 EX 直接成交均价（每小时至少 50 个），再用 poe.ninja。仅用最近 3 小时内已结束的官方成交时段，站内自动价 1 小时后停用。清空单价恢复原报价。</p>
        </div>
      </div>
      <div className="cg-card">
        <h2>做还是买 · {title}</h2>
        <div className="cg-controls">
          <label>{rare?'现有装备可售价':white?'每件白底价':'合格蓝底价'} EX<input type="number" min="0" step="any" placeholder="自有也请估值" value={base} onChange={event=>set_base(event.target.value)}/></label>
          {white&&<label>白转蓝合格率 %<input type="number" min="0" max="100" step="any" placeholder="据样本填写" value={chance} onChange={event=>set_chance(event.target.value)}/></label>}
          <label>同条件成品价 EX<input type="number" min="0" step="any" placeholder="交易站核价" value={buy} onChange={event=>set_buy(event.target.value)}/></label>
        </div>
        <p role="status">{plan.missing?'尚有材料缺价，暂停比较。':plan.conflict?'请先确认存在价差的材料单价。':plan.mean===null?'请填写底材估值'+(white?'和合格率（大于 0 到 100%）':'')+'。':compare?(Math.abs(gap)<0.005?'两者成本接近':(gap>0?'自制预计少花 ':'直购预计少花 ')+money(Math.abs(gap))):'同条件成品低于 '+money(plan.mean)+' 时，直购预计更省。'}</p>
        {white&&<p>假设每次独立，失败仅损失白底和蜕变石，合格后才用精华与收尾材料。{plan.attempts?'九成把握需准备 '+plan.attempts+' 件白底和同数量蜕变石。':'未知合格率时只算单轮。'}</p>}
      </div>
    </>}
    <p>规则核对版本 PoE 2 1.0 · <a href="https://poe2db.tw/us/Essence" target="_blank" rel="noreferrer">精华词缀</a> · <a href="https://poe2db.tw/us/Rune" target="_blank" rel="noreferrer">符文</a> · <a href="https://www.pathofexile.com/developer/docs/reference#currencyexchange" target="_blank" rel="noreferrer">GGG 数据说明</a> · 输入仅限本次规划，换赛季后请核对游戏提示。</p>
    </>}
  </section>
}
