import {createElement as create_element, useState as use_state} from 'react'
import {craft_slots,craft_quote} from '../lib/craft_guide.mjs'
import {pasted_weights} from './weighted_craft'
import {default_focus,focuses,next_targets,parse_craft_item,plan_craft_item,review_affixes} from '../lib/craft_item.mjs'
import {format_boss_price} from '../lib/season_sim.mjs'

const examples={
  '双手剑':`Item Class: Two Hand Swords
Rarity: Rare
Doom Edge
Tyrant Blade
--------
Quality: +12% (augmented)
Physical Damage: 330-588
--------
Item Level: 82
--------
138% increased Physical Damage
+32 to Strength
19% increased Attack Speed`,
  '移速鞋':`物品类别：鞋子
稀有度：魔法
迅捷的皮靴
--------
物品等级：81
--------
移动速度提高 30%
+32% 火焰抗性`
}

export function craft_paste({comparison,raw,set_raw,context,set_inventory,set_prices,open_finish}) {
  const parsed=parse_craft_item(raw)
  const db_params=new URLSearchParams(location.search)
  const imported=parsed?.start==='white'&&parsed.name===db_params.get('db_base')&&parsed.level===Number(db_params.get('db_level'))
  const goal_note=imported?db_params.get('db_goal')?.slice(0,200):''
  const [picked_slot,set_picked_slot]=use_state('')
  const [budget,set_budget]=use_state('')
  const [unit,set_unit]=use_state('EX')
  function replace_text(text) {
    set_picked_slot('')
    set_raw(text)
  }
  const slot=parsed?.slot||picked_slot
  const demo=Object.values(examples).includes(raw)
  return <>
    <div className="cg-card cp-import">
      <div className="cp-line"><h2>智能做装规划</h2>
        <div className="cp-actions">{Object.entries(examples).map(([name,value])=><button key={name} onClick={()=>replace_text(value)}>{name}示例</button>)}
          {raw&&<button onClick={()=>replace_text('')}>清空 · 返回手动规划</button>}</div>
      </div>
      {imported&&<p>来自资料库的白底模板 · 未指定品质和插槽。{goal_note&&<>目标词缀参考「{goal_note}」。下方试算以规划器实际选中的目标为准。</>}</p>}
      {parsed?.name&&<a href={'/database.html?'+new URLSearchParams({kind:'mod',base:parsed.name,ilvl:String(parsed.level)}).toString()}>核对底材和对应物等词缀 ↗</a>}
      <textarea aria-label="粘贴装备原文" rows={parsed&&!parsed.error?2:3} spellCheck={false} value={raw} onChange={event=>replace_text(event.target.value)} placeholder="在游戏内对准装备按 Ctrl+C，再点这里按 Ctrl+V。自动分析值得保留的词缀、下一步和预算。"/>
      <p>{demo?'示例装备 · 使用当前赛季材料价':'支持中英文装备文本 · 粘贴时本页解析，点击试算才发送成品属性。'}{!parsed&&'　也可在下方手动规划。'}</p>
      {parsed?.error&&<p role="alert" className="cg-warn">{parsed.error}</p>}
      {parsed&&!parsed.error&&!parsed.stop&&!parsed.slot&&<div className="cg-controls"><label>未识别类别，请确认「{parsed.name}」的部位
        <select value={picked_slot} onChange={event=>set_picked_slot(event.target.value)}><option value="">选择装备部位</option>
          {Object.entries(craft_slots).map(([id,row])=><option key={id} value={id}>{row[0]}</option>)}
        </select></label></div>}
    </div>
    {(!parsed||!parsed.error&&!parsed.stop)&&comparison}
    {parsed&&!parsed.error&&(parsed.stop||slot)&&create_element(item_review,{key:raw+'|'+slot,item:{...parsed,slot},context,set_inventory,set_prices,budget,set_budget,unit,set_unit,open_finish})}
  </>
}

function item_review({item,context,set_inventory,set_prices,budget,set_budget,unit,set_unit,open_finish}) {
  const [focus,set_focus]=use_state(()=>default_focus(item))
  const [chosen,set_chosen]=use_state('')
  const [confirmed,set_confirmed]=use_state(false)
  const [selected,set_selected]=use_state('')
  const [pinned,set_pinned]=use_state({})
  const [copied,set_copied]=use_state('')
  const [weights_open,set_weights_open]=use_state(false)
  const [full,set_full]=use_state(false)
  const {inventory,prices,rates}=context
  const money=value=>format_boss_price(value,rates.divineToExalted)
  const review=review_affixes(item,focus).map((row,index)=>({...row,keep:pinned[index]??row.keep}))
  const keep=review.filter(row=>row.keep)
  const tags=review.filter(row=>!row.fixed).flatMap(row=>row.tags)
  const mixed=tags.some(tag=>['Flames','Ice','Electricity'].includes(tag))&&tags.some(tag=>['physical','Abrasion'].includes(tag))
  const choices=next_targets(item,focus)
  const initial=choices.find(row=>!row.exists&&!row.full&&row.priority<99)
  const target=chosen?choices.find(row=>row.id===chosen):initial
  const limit=budget===''?'':Math.max(0,Number(budget))*(unit==='div'?rates.divineToExalted:1)
  const result=plan_craft_item(item,focus,target,{...context,budget:limit,confirmed})
  const active=result.options?.find(row=>row.id===selected)||result.recommended||result.options?.[0]
  const has_room=result.options?.some(row=>!row.status)
  const start_label={white:'普通',magic:'魔法',rare:'稀有',unique:'传奇'}[item.start]
  function reset_choice() {set_confirmed(false);set_selected('');set_copied('')}
  const pending=item.start!=='white'&&!keep.length
  const rare=item.start==='rare'
  const count=item.prefix+item.suffix+item.unknown
  const armour=['body','boots','gloves','helmet'].includes(item.slot)
  const martial=['heavy','light','bow','crossbow'].includes(item.slot)
  const can_finish=item.slot==='heavy'&&item.holes!==null&&item.holes<=2
  const polish=craft_quote(armour?"Armourer's Scrap":"Blacksmith's Whetstone",context)
  const remaining=Math.max(0,20-item.quality)
  const materials=active?.rows.filter(row=>row.need).map(row=>row.name+' × 1').join('\n')
  const list=[context.league+' · '+item.name,active?.label,materials,'单轮补购约 '+money(active?.cash)].join('\n')
  async function copy_route() {
    try {await navigator.clipboard.writeText(list);set_copied(list)} catch {set_copied('manual')}
  }
  return <>
    <div className="cg-card">
      <div className="cp-line"><h2>{item.name}</h2><span>{start_label} · 物等 {item.level} · 品质 {item.quality}%</span></div>
      {item.stop&&<p className="cg-warn" role="alert">{item.stop}</p>}
      {!item.stop&&<div className="cg-controls">
        <label>优化方向<select value={focus} onChange={event=>{set_focus(event.target.value);set_chosen('');reset_choice()}}>
          {Object.entries(focuses).map(([id,row])=><option key={id} value={id}>{row[0]}</option>)}</select></label>
        {!weights_open&&<><label>下一步目标<select value={target?.id||''} onChange={event=>{set_chosen(event.target.value);reset_choice()}}>
          {!initial&&<option value="">请选择其他需要的属性</option>}
          {choices.map(row=><option key={row.id} value={row.id} disabled={row.exists||row.full}>{row.label} · {row.side}缀{row.exists?'（已有类似效果）':row.full?'（已满）':''}</option>)}
        </select></label>
        <label>补购预算上限<div className="cp-budget"><input type="number" aria-label="补购预算上限" min="0" step="any" placeholder="不限" value={budget} onChange={event=>{set_budget(event.target.value);set_selected('')}}/>
          <select aria-label="预算单位" value={unit} onChange={event=>{set_unit(event.target.value);set_selected('')}}><option>EX</option><option>div</option></select></div></label></>}
      </div>}
      {review.length>0&&<>
        <p>已标明 {item.prefix} 前缀 · {item.suffix} 后缀{item.unknown?' · '+item.unknown+' 行未标位置，复合词缀可能跨行，不据此推算空位。':' · 仍需核对特殊底材限制。'}</p>
        <div className="cp-mods">{review.map((row,index)=><div key={index} className="cp-mod">
          <button type="button" disabled={row.fixed||row.fractured} aria-pressed={row.keep} onClick={()=>{set_pinned({...pinned,[index]:!row.keep});reset_choice()}}>
            {row.fixed?'固有等':row.fractured?'破裂':row.keep?'保留':'待核对'}</button>
          <div><b>{row.side&&row.side+'缀 · '}{row.text}</b><p>{pinned[index]!=null?'你已手动标记。':''}{row.reason}</p></div>
        </div>)}</div>
        {mixed&&<p className="cg-warn">同时有物理与元素伤害。请核对主技能转伤与加成，切换优化方向比较。未选中的点伤也可能有效。</p>}
        <p>点击标签调整保留清单。依据装备与所选方向判断，尚未读取角色面板。「待核对」不代表可以删除。</p>
        {!item.stop&&rare&&<div className="cp-cap">
          {count>=6&&item.unknown>0&&<p className="cg-warn">已读到 {count} 行或组显式属性，可能已满。请先在游戏中核对复合词缀与剩余位置。</p>}
          <label><input type="checkbox" checked={full} onChange={event=>{set_full(event.target.checked);set_weights_open(false);reset_choice()}}/> 已满词缀 / 保持现有词缀，不再追加</label>
        </div>}
      </>}
    </div>
    {!full&&rare&&!item.stop&&create_element(pasted_weights,{item,context,set_prices,set_weights_open})}
    {!item.stop&&rare&&(full||armour||martial)&&<div className="cg-card">
      <div className="cp-line"><h2>保留现有词缀</h2>
        {can_finish&&<button onClick={()=>open_finish(item)}>带入双手物理收尾试算</button>}
      </div>
      {(martial||armour)&&remaining>0?<p>按每颗 +1% 备料，到 20% 品质需 {polish.name} × {remaining}，约 {polish.price?money(remaining*polish.price):'待补价'}。请按实际增量减少用量。{martial?'仅提升武器物理部分，纯元素路线先核对收益。':'优先确认基础防御值得投资。'}</p>:
        <p>{martial||armour?'已达到常规品质上限。':'建议先保留，比较同条件成品。'} 避免随机移除已有词缀。</p>}
      {can_finish&&<p>识别到 {item.holes} 孔，按两孔路线试算。默认保留所有已有孔，请核对空孔和开孔上限。</p>}
    </div>}
    {!item.stop&&!full&&!weights_open&&(!target?<p className="cg-warn">当前方向没有可直接推荐的空缺目标。保留现状，或手选其他属性。</p>:result.stop?<p role="alert" className="cg-warn">{result.stop}</p>:<>
      <div className="cp-head" aria-live="polite">
        <b>{pending?'先停手 · 未标出必须保留的词缀':!has_room?'先停手 · 预算或报价不足':result.locked?'先核对空位 · 以下仅为预算预览':result.recommended?'优先考虑 · '+result.recommended.label:'先停手 · 暂无合适方案'}</b>
        <p>{pending?'建议换底；如果这件装备有机制用途，请先标出需要保留的属性。':item.start==='white'?'先做合格蓝底，首词不合格就停。':keep.length+' 项建议保留。避免用混沌石、剥离石或完美精华随机移除词缀。'}</p>
        {item.start==='rare'&&<p>黄装追加只能尝试追求{target.label}，无法保证出现。只接受这一条时，优先对比成品。</p>}
        {result.check&&<label><input type="checkbox" checked={confirmed} onChange={event=>set_confirmed(event.target.checked)}/> {result.check}</label>}
      </div>
      <div className="cp-routes">{result.options.map((row,index)=><button type="button" key={row.id} aria-pressed={active===row} onClick={()=>{set_selected(row.id);set_copied('')}}>
        <span>{row.status||(index===0?'低预算':index===result.options.length-1?'高预算':'中预算')}{row===result.recommended&&!pending&&!result.locked?' · 建议':''}</span>
        <b>{row.label}</b><strong>{money(row.cost)}</strong><small>还需补购 {money(row.cash)}</small><p>{row.description}</p>
      </button>)}</div>
      <div className="cg-card">
        <div className="cp-line"><h2>{active.label} · 单轮用料</h2>
          {materials&&!pending&&!result.locked&&!active.status&&<button onClick={copy_route}>{copied===list?'已复制':'复制补购单'}</button>}
        </div>
        {copied==='manual'&&<pre>{list}</pre>}
        {active.rows.map(row=><div className="cp-price" key={row.name}><div><b>{row.name} × 1</b>
          <p>{row.source} · {money(row.price)}{row.pair?' · 小时成交 '+row.pair.units.toLocaleString()+' 个':''}{row.market&&row.source==='GGG'?' · poe.ninja '+money(row.market):''}</p>
          {row.conflict&&row.source==='GGG'&&<p className="cg-warn">两源价差 ≥ 25%，请手填可买价。</p>}</div>
          <label><input type="checkbox" checked={Number(inventory[row.name])>=1} onChange={event=>{set_inventory({...inventory,[row.name]:event.target.checked?1:0});set_selected('')}}/> 已有</label>
          {row.name!=='Exalted Orb'&&<label>单价 EX <input aria-label={row.name+' 单价 EX'} type="number" min="0" step="any" placeholder={row.price?.toFixed(3)??'待填'} value={prices[row.name]??''} onChange={event=>set_prices({...prices,[row.name]:event.target.value})}/></label>}
        </div>)}
        {pending||result.locked||active.status?<p className="cg-warn">暂停操作 · {active.status==='超预算'?'补购超出 '+money(active.cash-result.limit):active.status|| (pending?'先标记要保留的属性':'请在游戏检查空位和词缀冲突。')}</p>:
        <ol>{active.steps.map((step,index)=><li className="cg-step" key={index}><span>{index+1}</span><div>{step}</div></li>)}</ol>}
        <p>按材料总值从低到高排列，预算只限制补购开销。单轮不含底材与重试，不代表成品价格。每次操作后可重新粘贴。</p>
        <p>PoE 2 1.0 · <a href="https://poe2db.tw/us/Currency" target="_blank" rel="noreferrer">通货</a> · <a href="https://poe2db.tw/us/Essence" target="_blank" rel="noreferrer">精华</a> · <a href="https://poe2db.tw/us/Omen" target="_blank" rel="noreferrer">预兆</a></p>
      </div>
    </>)}
  </>
}
