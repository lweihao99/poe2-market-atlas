import {identify_decision} from '../lib/identify.mjs'
import {format_boss_price} from '../lib/season_sim.mjs'
import {jewel_catalog,jewel_quote} from '../lib/jewel_catalog.mjs'
import {quote_summary,identify_risk} from '../lib/season_sim.mjs';
import { useEffect, useMemo, useState } from 'react';
import { ExternalLink, RotateCcw } from 'lucide-react';
import {
  evaluateUnidGamble,
  resolveUnidPresetReference,
  UNID_GAMBLE_PRESETS,
} from '../lib/engines';
import type { GambleOutcomeTier } from '../lib/engines';
import { buildTrade2SearchUrl, normalizeTrade2LeagueName } from '../lib/poe2Tools';
import {
  convertPrice,
  formatCurrency,
  formatPriceSource,
  PRICE_CONFIDENCE_LABELS,
  UNIT_LABELS,
} from '../shared/types';
import type { CurrencyRates, CurrencyUnit, MarketItem } from '../shared/types';

interface UnidGamblePanelProps {
  league: string;
  items: MarketItem[];
  rates: CurrencyRates;
  baseCurrency: CurrencyUnit;
  initialPresetId?: string;
}

const FRICTION_OPTIONS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 0, label: '0% 纯数学期望' },
  { value: 5, label: '5% 快速脱手' },
  { value: 10, label: '10% 滞销折价' },
];

function formatSecondaryEquivalent(
  valueInBase: number,
  baseCurrency: CurrencyUnit,
  rates: CurrencyRates
): string {
  const secondaryUnit: CurrencyUnit = baseCurrency === 'divine' ? 'exalted' : 'divine';
  const converted = convertPrice(valueInBase, baseCurrency, secondaryUnit, rates);
  return `≈ ${formatCurrency(converted, secondaryUnit)}`;
}

export function UnidGamblePanel({
  league,
  items,
  rates,
  initialPresetId,
}: UnidGamblePanelProps) {
  const catalog=useMemo(()=>[...jewel_catalog(items),...UNID_GAMBLE_PRESETS.filter(row=>['Ingenuity','Morior Invictus'].includes(row.itemName))],[items])
  const [search,set_search]=useState('')
  const [selectedId,setSelectedId]=useState(initialPresetId||'prism-of-belief')
  const visible=catalog.filter(row=>[row.zhName,row.itemName,row.alias,row.kind,row.base].join(' ').toLowerCase().includes(search.trim().toLowerCase()))
  const [baseCurrency,set_currency]=useState<CurrencyUnit>('divine');
  const [books,set_books]=useState({})
  const [saved,set_saved]=useState(true)
  const [drafts,set_drafts]=useState(()=>{
    try{return JSON.parse(localStorage.getItem('jewel-drafts-v2')||'{}')??{}}catch{return {}}
  })
  useEffect(()=>{
    try{localStorage.setItem('jewel-drafts-v2',JSON.stringify(drafts));set_saved(true)}catch{set_saved(false)}
  },[drafts])
  useEffect(()=>{
    const controller=new AbortController()
    async function refresh_books(){
      for(const variant of ['unidentified','standard','corrupted']){
        if(controller.signal.aborted)return
        let book=null
        try{
          const response=await fetch('/api/jewel-prices?'+new URLSearchParams({league,variant}),{signal:controller.signal})
          if(response.ok)book=await response.json()
        }catch{}
        if(!controller.signal.aborted)set_books(prev=>({...prev,[variant]:book}))
      }
    }
    refresh_books()
    const timer=setInterval(refresh_books,3600000)
    return ()=>{clearInterval(timer);controller.abort()}
  },[league])

  useEffect(()=>{if(initialPresetId)setSelectedId(initialPresetId)},[initialPresetId])
  const preset=catalog.find(row=>row.id===selectedId)??catalog[0]
  const jewel=!!preset.base
  const draft_key=JSON.stringify([league,preset.id]);
  const draft=drafts[draft_key]??{};
  function update_draft(patch){
    set_drafts(prev=>{
      const current=prev[draft_key]??{}
      const price_times={...(current.price_times||Object.fromEntries((current.outcomes||[]).map(row=>[row.id,current.edited])))}
      const edited=patch.outcomes?.filter(row=>row.customPriceDiv!==current.outcomes?.find(old=>old.id===row.id)?.customPriceDiv)||[]
      for(const row of edited)price_times[row.id]=Date.now()
      return {...prev,[draft_key]:{...current,...patch,price_times:{...price_times,...patch.price_times},...(edited.length?{edited:Date.now()}:{})}}
    })
  }
  const {quote_unit='divine',unidDraft='',sellingFrictionPct=0,outcomes=preset.outcomes}=draft;
  const counts=draft.counts??{}
  const count_total=outcomes.reduce((sum,row)=>sum+(counts[row.id]??0),0)
  function apply_counts(next_counts){
    update_draft({counts:next_counts,measured:true,equal:false,outcomes:outcomes.map(row=>({...row,probPct:next_counts[row.id]??0}))})
  }
  const variant=preset.dropsCorrupted?'corrupted':'standard'
  const unid=jewel_quote(books.unidentified,preset,league,'unidentified')
  const finished=jewel_quote(books[variant],preset,league,variant)
  const automatic=!unidDraft.trim()&&unid?.usable
  const quotes=automatic?{count:unid.listings,median:unid.median,low:unid.low,high:unid.high}:quote_summary(unidDraft)
  const quote_currency=automatic?'exalted':quote_unit

  const customUnidDiv=quotes?convertPrice(quotes.median,quote_currency,'divine',rates):null;
  const resolvedUnid=useMemo(()=>resolveUnidPresetReference(preset,items,rates,baseCurrency),[preset,items,rates,baseCurrency]);

  const effectiveUnidPrice = useMemo(() => {
    if (customUnidDiv !== null && Number.isFinite(customUnidDiv) && customUnidDiv > 0) {
      return convertPrice(customUnidDiv, 'divine', baseCurrency, rates);
    }
    return resolvedUnid.unitPrice;
  }, [customUnidDiv, resolvedUnid.unitPrice, baseCurrency, rates]);

  const evalRes = useMemo(
    () =>
      evaluateUnidGamble({
        unidPrice: effectiveUnidPrice,
        outcomes,
        rates,
        baseCurrency,
        apiFloorDiv: resolvedUnid.apiFloorDiv,
        fromMarket: false,
        sellingFrictionPct,
      }),
    [
      effectiveUnidPrice,
      outcomes,
      rates,
      baseCurrency,
      resolvedUnid.apiFloorDiv,
      resolvedUnid.fromMarket,
      sellingFrictionPct,
    ]
  );

  const risk=identify_risk(evalRes.tiers,evalRes.unidPrice);
  const incomplete=jewel&&outcomes.some(row=>row.probPct>0&&row.customPriceDiv==null)
  const active_count=outcomes.filter(row=>row.probPct>0).length
  const valid=jewel?active_count>=2&&!!risk&&!!quotes&&!incomplete:!!risk&&(!unidDraft.trim()||!!quotes);
  const decision=identify_decision(unid,draft,rates.divineToExalted)
  const ordinary=jewel?(preset.row?convertPrice(preset.row.avg_price,preset.row.unit,baseCurrency,rates):null):resolvedUnid.fromMarket?resolvedUnid.apiFloorPrice:null
  const known=outcomes.filter(row=>row.customPriceDiv!=null).map(row=>convertPrice(row.customPriceDiv,'divine',baseCurrency,rates)*(1-sellingFrictionPct/100))
  const low=Math.min(...known),high=Math.max(...known)
  const hurdle=quotes&&known.length>=2&&high>low?(effectiveUnidPrice-low)/(high-low):null

  const money=(value:number)=>baseCurrency==='divine'&&Math.abs(value)<1&&value!==0?format_boss_price(value*rates.divineToExalted,rates.divineToExalted):formatCurrency(value,baseCurrency);
  const priced=evalRes.tiers.filter(row=>row.probPct>0&&row.priceSource==='manual').length;
  const possible=evalRes.tiers.filter(row=>row.probPct>0).length;
  const handleUpdateOutcome = (id: string, patch: Partial<GambleOutcomeTier>) => {
    update_draft({measured:patch.probPct==null&&draft.measured,equal:patch.probPct==null&&draft.equal,outcomes:outcomes.map(row=>row.id===id?{...row,...patch}:row)});
  };

  const handleUpdateTierPriceInBase = (id: string, rawVal: string) => {
    if (!rawVal.trim()) return handleUpdateOutcome(id,{customPriceDiv:undefined});
    const parsed = Number(rawVal);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    const priceDiv = convertPrice(parsed, baseCurrency, 'divine', rates);
    handleUpdateOutcome(id, { customPriceDiv: priceDiv });
  };

  const handleReset = () => {
    set_drafts(prev=>({...prev,[draft_key]:{}}));
  };

  const displayLeague = normalizeTrade2LeagueName(league);
  const unidTradeUrl = buildTrade2SearchUrl(league, {
    term: preset.itemName,
    baseType:preset.base,
    corrupted:jewel?preset.dropsCorrupted:undefined,
    unidentified: true,
    rarity: 'unique',
    tradeStatus: 'securable',
  });
  const idTradeUrl = buildTrade2SearchUrl(league, {
    unidentified: false,
    term: preset.itemName,
    baseType:preset.base,
    corrupted:jewel?preset.dropsCorrupted:undefined,
    rarity: 'unique',
    tradeStatus: 'securable',
  });

  // Visual bar scale across Floor, P50 Median, UnID Direct Sell, and ID EV
  const barScaleMax = Math.max(
    evalRes.unidPrice,
    evalRes.identifiedEv,
    evalRes.medianPrice,
    evalRes.floorPrice,
    0.01
  ) * 1.12;
  const pctWidth = (val: number) => `${Math.max(2, Math.min(100, (val / barScaleMax) * 100))}%`;

  const unidSourceLabel=automatic?'POE2WAY · 7 天挂单中位数':quotes?'手填挂单中位数 · 非成交价':'预设假设 · 非实时报价';

  function market_band(row,title,source){
    const show=value=>format_boss_price(value,rates.divineToExalted)
    return <a target="_blank" rel="noreferrer" className="bg-slate-950 rounded-lg p-3 space-y-1 block" href={'https://www.poe2way.com/market/uniques?'+new URLSearchParams({league,variant:source})}>
      <div className="text-xs text-slate-400">{title} · 7 天挂单 ↗</div>
      {row?<><strong className="text-lg text-amber-200">{show(row.median)}</strong>
        <p className="text-xs">中间 50% · {show(row.low)} – {show(row.high)}</p>
        <p className="text-xs text-slate-400">{row.listings} 条 · 最近 {row.latest} {row.reason}</p></>:
        <p>{books[source]===undefined?'读取中…':!books[source]||books[source].stale?'暂时无法刷新':'暂无对应报价'}</p>}
    </a>
  }
  return (
    <div className="space-y-5">
      <div className="studio-verdict">
        <div><small>{preset.zhName} · {preset.itemName}</small><strong>{jewel&&automatic?decision.label:!valid?quotes?'保留未鉴定，先核实分档':'等待可靠报价':evalRes.evDelta>0?'试算偏向自鉴':'试算偏向直卖'}</strong></div>
        <div><small>未鉴定参考价</small><strong>{quotes?money(effectiveUnidPrice):'待核价'}</strong></div>
        <div><small>自鉴期望 · 当前假设</small><strong>{valid?money(evalRes.identifiedEv):'待补样本'}</strong></div>
        <button onClick={()=>document.getElementById('jewel-details')?.scrollIntoView()}>分档对比 ↓</button>
      </div>
      {jewel&&<div className="market-note"><div>
       <strong>{automatic?'与首领收益共用鉴定建议':'当前为手填试算或缺少未鉴定报价'}</strong>
       <small>{automatic?decision.reason:'手填结果仅用于比较方案，首领页按同底材未鉴定行情判断。'}
        {automatic&&decision.n?' 去掉最高一件后平均 '+format_boss_price(decision.stress,rates.divineToExalted)+'，直卖 '+format_boss_price(unid.median,rates.divineToExalted)+'。':''}</small>
      </div></div>}
      <div className="space-y-3">
        <div className="flex items-center flex-wrap gap-3">
          <strong>传奇珠宝 · {catalog.filter(row=>row.base&&!row.reference).length} 种分档估值</strong>
          <input type="search" aria-label="搜索传奇珠宝" value={search} onChange={event=>set_search(event.target.value)} placeholder="搜索中文、英文、种子、孔数…" className="flex-auto min-w-0 p-2 text-sm rounded bg-slate-900"/>
          <span className="text-xs text-slate-400">卡片优先显示未鉴定挂单中位数</span>
          <a className="text-xs text-amber-300" href="https://poe2db.tw/tw/Jewels" target="_blank" rel="noreferrer">珠宝资料 ↗</a>
        </div>
        {!visible.length&&<p className="text-sm text-slate-400">没有匹配项，请尝试英文名。</p>}
        <div className="jewel-cards grid gap-2 grid-cols-2 md:grid-cols-4 xl:grid-cols-5">
          {visible.map(row=>{const price=jewel_quote(books.unidentified,row,league,'unidentified');return <button type="button" key={row.id} aria-pressed={preset.id===row.id}
            onClick={()=>{setSelectedId(row.id);set_search('');requestAnimationFrame(()=>document.getElementById('jewel-details')?.scrollIntoView({block:'nearest'}))}}
            className="text-left min-w-0 rounded-lg border p-2 border-slate-800 bg-slate-900 hover:border-slate-500 aria-pressed:border-amber-300 aria-pressed:bg-amber-300/10">
            <span className="block text-sm text-slate-100">{row.zhName}</span>
            <span className="block text-xs text-slate-400 break-words">{row.itemName}</span>
            <span className="text-xs text-amber-200">{row.kind??'其他装备'}</span>
            {row.base&&<span className="block text-xs tabular-nums text-slate-300">{price?.usable?'未鉴定 '+format_boss_price(price.median,rates.divineToExalted):row.row?'普通 '+format_boss_price(convertPrice(row.row.avg_price,row.row.unit,'exalted',rates),rates.divineToExalted):'暂无匹配'}</span>}
          </button>})}
        </div>
        {jewel&&<div id="jewel-details" className="bg-slate-900 rounded-xl p-4 text-sm space-y-2">
          <strong>{preset.zhName} · {preset.itemName} {preset.base}</strong>
          <p className="text-slate-300">{preset.note}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {market_band(unid,'未鉴定','unidentified')}
            {market_band(finished,preset.dropsCorrupted?'腐化成品':'普通成品',variant)}
          </div>
          {finished?.usable&&quotes&&<div className="text-xs text-slate-200">
            按成品挂单中位数折价后，与直卖相差 {money(convertPrice(finished.median,'exalted',baseCurrency,rates)*(1-sellingFrictionPct/100)-effectiveUnidPrice)}。此价差不代表自鉴期望。
          </div>}
          <p className="text-xs text-slate-400">POE2WAY 按状态汇总，未按具体词缀或孔数拆分。仅自动采用最近 72 小时有报价且至少 10 条的未鉴定中位价。挂单分布不代表鉴定概率。</p>
          <div className="flex gap-3 flex-wrap items-center text-xs">
            <span>同底材普通行情 {ordinary==null?'暂无匹配':money(ordinary)} · {preset.dropsCorrupted?'腐化':'未腐化'} · 不区分具体属性</span>
            <a href={idTradeUrl} target="_blank" rel="noreferrer" className="text-amber-300">查已鉴定即买价 ↗</a>
          </div>
        </div>}
        {!preset.reference&&(
        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md border border-[#252A36] bg-[#13161C] text-[#9AA5B8] hover:text-[#E6EAF2] whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          重置当前物品
        </button>)}
      </div>

      {!preset.reference&&<>
      <section className="rounded-xl bg-slate-900 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <strong>{preset.zhName} · 卖掉还是自鉴？</strong>
          <select aria-label="结果单位" value={baseCurrency} className="bg-slate-950 p-2 rounded text-xs" onChange={event=>set_currency(event.target.value as CurrencyUnit)}>
            <option value="divine">结果 · Divine</option><option value="exalted">结果 · EX</option>
          </select>
        </div>
        <div className="flex gap-2 flex-wrap items-center">
          {automatic&&<span className="text-amber-200 text-sm">自动直卖参考 {money(effectiveUnidPrice)}</span>}
          {unidDraft&&<button type="button" className="text-xs text-amber-200" onClick={()=>update_draft({unidDraft:''})}>清除手填价</button>}
          <input aria-label="未鉴定挂单"  value={unidDraft} onChange={event=>update_draft({unidDraft:event.target.value})} placeholder="手填覆盖价，如 2 2.1 2.4" className="min-w-0 flex-auto rounded bg-slate-950 p-3 text-sm"/>
          <select aria-label="挂单单位" value={quote_unit} onChange={event=>update_draft({quote_unit:event.target.value})} className="rounded bg-slate-950 p-3 text-sm">
            <option value="divine">Divine</option><option value="exalted">EX</option>
          </select>
          <a className="text-amber-300 text-sm" href={unidTradeUrl} target="_blank" rel="noreferrer">查未鉴定即买价 ↗</a>
        </div>
        <div role="status" className="text-sm space-y-2">
          <p className="text-xs text-slate-400">{saved?'本浏览器按赛季和物品自动保存':'本浏览器无法保存'} · 手填价优先{draft.edited&&' · 最近改价 '+new Date(draft.edited).toLocaleString()}</p>
          {draft.edited&&Date.now()-draft.edited>86400000&&<p className="text-amber-200">手填价已超过一天，请复核。</p>}
          {jewel&&<details className="text-sm rounded bg-slate-950 p-3">
            <summary className="cursor-pointer">记录我的鉴定 · {count_total} 件 {draft.measured?'· 已按件数计算权重':''}</summary>
            <p className="text-xs text-slate-400 my-2">点 +1 记录实际结果，自动换算个人频率。请连续记录全部结果，少量样本容易漏掉稀有档。切换试算保留计数，重置当前物品会清空。</p>
            {outcomes.map(row=><div key={row.id} className="flex items-center gap-2 py-1">
              <span className="flex-1">{row.label}</span>
              <span>{counts[row.id]??0} 件 · {count_total?((counts[row.id]??0)*100/count_total).toFixed(1)+'%':'—'}</span>
              <button type="button" className="px-2 py-1 bg-slate-800 rounded" disabled={!counts[row.id]} onClick={()=>apply_counts({...counts,[row.id]:counts[row.id]-1})}>−1</button>
              <button type="button" className="px-2 py-1 bg-amber-200 rounded text-black" onClick={()=>apply_counts({...counts,[row.id]:(counts[row.id]??0)+1})}>+1</button>
            </div>)}
            {count_total>0&&!draft.measured&&<button type="button" className="text-amber-200" onClick={()=>apply_counts(counts)}>恢复个人频率</button>}
          </details>}
          {draft.measured&&<p className="text-amber-200">个人实测 {count_total} 件 · 未出现的档位暂不计入，不能推断全服概率。</p>}
          {jewel&&draft.equal&&<p className="text-amber-300">等权假设 · 各档机会相同，未使用实测概率。</p>}
          {jewel&&!valid&&<div className="space-y-2">
            <p className="text-amber-200">{unidDraft.trim()&&!quotes?'请输入正数单价，用空格分隔。':!quotes?'请填未鉴定挂单，再填下方成品价和权重。':incomplete?'请补齐所有非零权重档的成品价。':'请为至少两档填写成品价及件数或权重，或使用等权试算。'}</p>
            {known.length>=2&&<p>已填档位净值 {money(low)} – {money(high)}{hurdle!=null&&(' · 若只出这两端，'+(hurdle>1?'最高档也无法回本':hurdle<=0?'最低档即可回本':'最高档需占 '+(100*hurdle).toFixed(2)+'% 才回本'))}</p>}
          </div>}
          {!valid?jewel?null:<p className="text-amber-200">{!risk?'请至少保留一个非零概率档位。':'请输入最多 100 个正数，用空格或逗号分隔。'}</p>:<>
            <p className="text-amber-200">{quotes?
              <>{automatic?'自动 · 中间 50%':'手填'} · {quotes.count} 笔 · {quotes.low} – {quotes.high} {UNIT_LABELS[quote_currency].short} · {quotes.count<3?'样本少，建议再核价':quotes.high>quotes.low*1.5?'报价分散，核对底材和腐化状态':'按中位数比较'} · {evalRes.verdict==='identify'?'模型偏向自鉴':evalRes.verdict==='sell_unid'?'模型偏向直卖':'两者期望接近'}</>:
              '尚无未鉴定挂单，以下按预设价演示。输入同赛季、同底材和相同腐化状态的报价后再比较。'}</p>
            <div className="grid gap-3 sm:grid-cols-3 text-slate-300">
              <div>未出最高档的平均净值<br/><strong>{money(risk.baseline)}</strong></div>
              <div>保本所需最高档概率<br/><strong>{risk.needed===null?'每次出也不够':(risk.needed*100).toFixed(2)+'%'}</strong> · 设定 {risk.chance.toFixed(2)}%</div>
              <div>单件低于直卖价的概率<br/><strong>{evalRes.lossProbPct}%</strong></div>
            </div>
          </>}
        </div>
        {jewel?<p className="text-xs text-slate-400">没有预设掉率。零权重档不参与试算，填齐所有可能结果后再比较。仅在确有未鉴定挂单时使用。</p>:<p className="text-xs text-slate-400">成品已手填 {priced}/{possible} 档，其余为预设。概率为试算假设，保本计算保持其他档相对权重不变。普通行情 {resolvedUnid.fromMarket?money(resolvedUnid.apiFloorPrice):'缺价'}，无法区分鉴定状态，未用于定价。</p>}
      </section>
      {/* Hero 4-Column Side-by-Side Price Comparison Strip */}
      <div hidden={!valid} className="rounded-lg border border-[#252A36] bg-[#13161C] divide-y md:divide-y-0 md:divide-x divide-[#1E232E] grid grid-cols-1 md:grid-cols-4">
        {/* Col 1: Unidentified Direct Sell Price */}
        <div className="p-4 space-y-1">
          <div className="text-xs text-[#8F9AB0]">未鉴定直卖价 (UnID)</div>
          <div className="text-2xl font-mono font-semibold tabular-nums text-[#E4C07A]">
            {money(evalRes.unidPrice)}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-[#7D889E]">
            {formatSecondaryEquivalent(evalRes.unidPrice, baseCurrency, rates)}
          </div>
          <div className="text-[11px] text-[#8F9AB0] pt-0.5 truncate">{unidSourceLabel}</div>
        </div>

        {/* Col 2: Identified Weighted EV */}
        <div className="p-4 space-y-1">
          <div className="text-xs text-[#8F9AB0]">
            已鉴定加权期望 (ID EV{sellingFrictionPct > 0 ? ` · 含${sellingFrictionPct}%折价` : ''})
          </div>
          <div className="text-2xl font-mono font-semibold tabular-nums text-[#E6EAF2]">
            {money(evalRes.identifiedEv)}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-[#7D889E]">
            {formatSecondaryEquivalent(evalRes.identifiedEv, baseCurrency, rates)}
          </div>
          <div
            className={`text-[11px] font-mono font-semibold tabular-nums pt-0.5 ${
              evalRes.evDelta >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'
            }`}
          >
            对比直卖：{evalRes.evDelta >= 0 ? '+' : ''}
            {money(evalRes.evDelta)} ({evalRes.evDeltaPct >= 0 ? '+' : ''}
            {evalRes.evDeltaPct.toFixed(1)}%)
          </div>
        </div>

        {/* Col 3: Breakeven UnID Threshold */}
        <div className="p-4 space-y-1">
          <div className="text-xs text-[#8F9AB0]">盈亏平衡未鉴定价</div>
          <div className="text-2xl font-mono font-semibold tabular-nums text-[#E6EAF2]">
            {money(evalRes.breakevenUnidPrice)}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-[#7D889E]">
            {formatSecondaryEquivalent(evalRes.breakevenUnidPrice, baseCurrency, rates)}
          </div>
          <div className="text-[11px] text-[#9AA5B8] pt-0.5">
            按当前假设，直卖价超过此线时自鉴期望为负
          </div>
        </div>

        {/* Col 4: Identified Floor · Median (P50) · Jackpot Range */}
        <div className="p-4 space-y-1.5">
          <div className="text-xs text-[#8F9AB0]">已鉴定实价区间与中位数</div>
          <div className="flex items-baseline justify-between text-xs">
            <span className="text-[#7D889E]">废Roll 底价</span>
            <span className="font-mono font-medium tabular-nums text-[#FCA5A5]">
              {money(evalRes.floorPrice)}
            </span>
          </div>
          <div className="flex items-baseline justify-between text-xs">
            <span className="text-[#7D889E]">中位数 (P50常见)</span>
            <span className="font-mono font-semibold tabular-nums text-[#F59E0B]">
              {money(evalRes.medianPrice)}
            </span>
          </div>
          <div className="flex items-baseline justify-between text-xs">
            <span className="text-[#7D889E]">顶级毕业上限</span>
            <span className="font-mono font-medium tabular-nums text-[#4ADE80]">
              {money(evalRes.jackpotPrice)}
            </span>
          </div>
        </div>
      </div>

      {/* Main Split: Controls & Risk Analysis + Independent Roll Tier Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Input Calibration, Visual Comparison Bar, Verdict & Batch Risk */}
        <div className="lg:col-span-4 rounded-lg border border-[#252A36] bg-[#13161C] p-5 space-y-4">
          {!jewel&&<div>
            <h3 className="text-base font-semibold text-[#E6EAF2]">
              {preset.zhName} · {preset.itemName}
            </h3>
            <p className="text-xs text-[#8F9AB0] mt-1">
              来源：{preset.bossSource} ·{' '}
              {preset.dropsCorrupted ? '掉落即腐化 (不可神圣)' : '非腐化掉落'} ·{' '}
              普通行情 · <span className={resolvedUnid.fromMarket ? 'text-[#4ADE80]' : 'text-[#F59E0B]'}>
                {formatPriceSource(resolvedUnid.priceSource)}
              </span>{' '}
              · {PRICE_CONFIDENCE_LABELS[resolvedUnid.confidence]}
            </p>
            <p className="text-xs text-[#9AA5B8] mt-2 leading-relaxed">{preset.note}</p>
          </div>}

          {/* Independent UnID Input */}
          <div hidden={!valid} className="pt-3 border-t border-[#1E232E] space-y-2.5">
            {/* Trade2 Instant Buyout Links targeting current league */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs pt-1">
              <a
                href={unidTradeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#E4C07A] hover:underline whitespace-nowrap"
              >
                查未鉴定即买价
                <ExternalLink className="w-3 h-3" />
              </a>
              <span className="text-[#3C4458]">·</span>
              <a
                href={idTradeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#9AA5B8] hover:text-[#E6EAF2] whitespace-nowrap"
              >
                查已鉴定即买价
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            <div className="text-[11px] text-[#6F7B91]">
              跳转目标：{displayLeague} · Instant Buyout (securable)
            </div>
          </div>

          {/* Selling Friction Selector */}
          <div className="pt-3 border-t border-[#1E232E] space-y-2">
            <div className="text-xs text-[#8F9AB0]">已鉴定成品变现折价 (流动性摩擦)</div>
            <div className="grid grid-cols-3 gap-1 p-1 bg-[#0C0E12] border border-[#1E232E] rounded-md">
              {FRICTION_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => update_draft({sellingFrictionPct:opt.value})}
                  className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                    sellingFrictionPct === opt.value
                      ? 'bg-[#1D222E] text-[#E4C07A]'
                      : 'text-[#8F9AB0] hover:text-[#E6EAF2]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Visual Price Scale Comparison */}
          <div hidden={!valid} className="pt-3 border-t border-[#1E232E] space-y-2.5">
            <div className="text-xs text-[#8F9AB0]">直观价位标尺</div>
            <div className="space-y-2 text-[11px]">
              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-[#9AA5B8]">未鉴定直卖价</span>
                  <span className="font-mono tabular-nums text-[#E4C07A]">
                    {money(evalRes.unidPrice)}
                  </span>
                </div>
                <div className="h-2 bg-[#0C0E12] rounded overflow-hidden">
                  <div
                    className="h-full bg-[#C89B53]"
                    style={{ width: pctWidth(evalRes.unidPrice) }}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-[#9AA5B8]">已鉴定加权期望 (ID EV)</span>
                  <span
                    className={`font-mono tabular-nums ${
                      evalRes.evDelta >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'
                    }`}
                  >
                    {money(evalRes.identifiedEv)}
                  </span>
                </div>
                <div className="h-2 bg-[#0C0E12] rounded overflow-hidden">
                  <div
                    className={`h-full ${evalRes.evDelta >= 0 ? 'bg-[#22C55E]' : 'bg-[#EF4444]'}`}
                    style={{ width: pctWidth(evalRes.identifiedEv) }}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-[#9AA5B8]">已鉴定中位数 (50% 常见到手)</span>
                  <span className="font-mono tabular-nums text-[#F59E0B]">
                    {money(evalRes.medianPrice)}
                  </span>
                </div>
                <div className="h-2 bg-[#0C0E12] rounded overflow-hidden">
                  <div
                    className="h-full bg-[#F59E0B]/80"
                    style={{ width: pctWidth(evalRes.medianPrice) }}
                  />
                </div>
              </div>
            </div>
          </div>

        </div>

        {/* Right: Independent Roll Outcome Table + Formula Proof + Batch Risk */}
        <div className="lg:col-span-8 space-y-5">
          <div className="rounded-lg border border-[#252A36] bg-[#13161C] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#1E232E] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold text-[#E6EAF2]">
                  自鉴档位与价格假设
                </h4>
                <p className="text-xs text-[#8F9AB0] mt-0.5">
                  可手填同档位成品价格。概率按权重归一化，填入实测件数也可计算。
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-[#9AA5B8]">
                {jewel&&<button type="button" className="rounded border border-amber-400/40 text-amber-200 px-2 py-1 mr-2" onClick={()=>update_draft({measured:false,equal:true,outcomes:outcomes.map(row=>({...row,probPct:1}))})}>各档等权试算</button>}
                权重和 {evalRes.totalProbPct.toFixed(1)}
                {evalRes.totalProbPct>0&&Math.abs(evalRes.totalProbPct - 100) > 0.1 ? ' (已自动归一化)' : ''}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className={valid?"w-full text-left border-collapse":"w-full text-left border-collapse [&_tr>*:nth-child(n+4)]:hidden"}>
                <thead>
                  <tr className="border-b border-[#1E232E] text-[11px] text-[#7D889E] font-medium">
                    <th className="py-2.5 px-4">词缀 / Roll 档位</th>
                    <th className="py-2.5 px-3 text-right">概率 % 或件数</th>
                    <th className="py-2.5 px-3 text-right">
                      该档成品价 ({UNIT_LABELS[baseCurrency].short})
                    </th>
                    <th className="py-2.5 px-3 text-right">单件相对未鉴定盈亏</th>
                    <th className="py-2.5 px-4 text-right">期望贡献 / 占比</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1A1F29] text-xs">
                  {outcomes.map((o, idx) => {
                    const tier = evalRes.tiers[idx];
                    const inputDisplayVal = Number(tier.grossPrice.toPrecision(10));
                    const sourceNote =
                      tier.priceSource === 'manual'
                        ? '已手动校准'
                        : tier.priceSource === 'api_floor'
                          ? 'API 实时底价'
                          : jewel?'待填价':'神圣参考锚点';
                    return (
                      <tr key={o.id} className="hover:bg-[#171B24] transition-colors">
                        <td className="py-3 px-4 font-medium text-[#E6EAF2]">
                          <div>{o.label}</div>
                          <div className="text-[11px] text-[#7D889E] mt-0.5">
                            {sourceNote} ·{' '}
                            <span
                              className={tier.isLossVsUnid ? 'text-[#FCA5A5]' : 'text-[#86EFAC]'}
                            >
                              {!valid?'等待有效输入':tier.isLossVsUnid ? '低于未鉴定价' : tier.deltaVsUnid>0?'高于未鉴定价':'持平'}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right align-top">
                          <input
                            type="number"
                            min="0"
                            max="10000000"
                            step="any"
                            aria-label={o.label+' 权重'}
                            value={o.probPct}
                            onChange={(e) =>
                              handleUpdateOutcome(o.id, {
                                probPct: Math.min(1e7,Math.max(0, Number(e.target.value) || 0)),
                              })
                            }
                            className="w-20 px-2 py-1 text-right font-mono tabular-nums bg-[#0C0E12] border border-[#2A3040] rounded text-[#E6EAF2] focus:outline-none focus:border-[#C89B53]"
                          />
                          {evalRes.totalProbPct>0&&Math.abs(evalRes.totalProbPct - 100) > 0.1 && (
                            <div className="text-[10px] font-mono tabular-nums text-[#6F7B91] mt-1">
                              归一 {tier.probPct.toFixed(1)}%
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right align-top">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            aria-label={o.label+' 成品单价'}
                            placeholder="待填"
                            value={jewel&&o.customPriceDiv==null?'':inputDisplayVal}
                            onChange={(e) => handleUpdateTierPriceInBase(o.id, e.target.value)}
                            className="w-24 px-2 py-1 text-right font-mono tabular-nums bg-[#0C0E12] border border-[#2A3040] rounded text-[#E4C07A] focus:outline-none focus:border-[#C89B53]"
                          />
                          <div className="text-[10px] font-mono tabular-nums text-[#6F7B91] mt-1">
                            {jewel&&o.customPriceDiv==null?'—':formatSecondaryEquivalent(tier.grossPrice, baseCurrency, rates)}
                            {jewel&&o.customPriceDiv!=null&&!(Date.now()-(draft.price_times?draft.price_times[o.id]:draft.edited)<72*3600000)&&
                             <button type="button" className="block text-amber-300" onClick={()=>update_draft({edited:Date.now(),price_times:{[o.id]:Date.now()}})}>已核实此档价格</button>}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums align-top">
                          <div
                            className={`font-semibold ${
                              tier.deltaVsUnid >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'
                            }`}
                          >
                            {tier.deltaVsUnid >= 0 ? '+' : ''}
                            {money(tier.deltaVsUnid)}
                          </div>
                          {sellingFrictionPct > 0 && (
                            <div className="text-[10px] text-[#6F7B91] mt-0.5">
                              折后 {money(tier.netPrice)}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums align-top">
                          <div
                            className={`font-semibold ${
                              tier.isLossVsUnid ? 'text-[#9AA5B8]' : 'text-[#4ADE80]'
                            }`}
                          >
                            {money(tier.contribution)}
                          </div>
                          <div className="text-[10px] text-[#7D889E] mt-0.5">
                            占期望 {tier.evSharePct.toFixed(1)}%
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot hidden={!valid}>
                  <tr className="border-t border-[#252A36] bg-[#0F1218] text-xs">
                    <td colSpan={3} className="py-3 px-4 text-[#9AA5B8]">
                      <div>
                        期望算式：ID EV ={' '}
                        <span className="font-mono text-[#CBD5E1]">
                          {evalRes.tiers
                            .map((t) => money(t.contribution))
                            .join(' + ')}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#6F7B91] mt-0.5">
                        单件标准差 σ = {money(evalRes.stdDev)} · 赢面{' '}
                        {evalRes.winProbPct.toFixed(1)}% / 亏本面 {evalRes.lossProbPct.toFixed(1)}%
                      </div>
                    </td>
                    <td
                      className={`py-3 px-3 text-right font-mono font-semibold tabular-nums ${
                        evalRes.evDelta >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'
                      }`}
                    >
                      {evalRes.evDelta >= 0 ? '+' : ''}
                      {money(evalRes.evDelta)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-[#E6EAF2]">
                      {money(evalRes.identifiedEv)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Multi-Piece Batch Variance Table (1 / 5 / 10 / 25 Pieces) */}
          <div hidden={!valid} className="rounded-lg border border-[#252A36] bg-[#13161C] overflow-hidden">
            <div className="px-5 py-3 border-b border-[#1E232E] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold text-[#E6EAF2]">
                  批量自鉴风险模拟 (2,000 次蒙特卡洛)
                </h4>
                <p className="text-xs text-[#8F9AB0] mt-0.5">
                  假设每件独立，价格不变。批量操作仍可能亏损。
                </p>
              </div>
              <span className="text-xs text-[#7D889E] font-mono tabular-nums">
                顶档期望占比 {evalRes.topTierEvSharePct.toFixed(1)}%
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className={valid?"w-full text-left border-collapse":"w-full text-left border-collapse [&_tr>*:nth-child(n+4)]:hidden"}>
                <thead>
                  <tr className="border-b border-[#1E232E] text-[11px] text-[#7D889E] font-medium">
                    <th className="py-2.5 px-4">批量件数</th>
                    <th className="py-2.5 px-3 text-right">总投入 (未鉴定成本)</th>
                    <th className="py-2.5 px-3 text-right">总计亏本概率</th>
                    <th className="py-2.5 px-3 text-right">黑脸 P10 净盈亏</th>
                    <th className="py-2.5 px-3 text-right">中位数 P50 净盈亏</th>
                    <th className="py-2.5 px-4 text-right">欧皇 P90 净盈亏</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1A1F29] text-xs font-mono tabular-nums">
                  {evalRes.batchRisks.map((b) => (
                    <tr key={b.count} className="hover:bg-[#171B24]">
                      <td className="py-2.5 px-4 font-sans font-medium text-[#E6EAF2]">
                        连鉴 {b.count} 件
                      </td>
                      <td className="py-2.5 px-3 text-right text-[#9AA5B8]">
                        {money(evalRes.unidPrice * b.count)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-semibold ${
                          b.lossProbPct >= 65
                            ? 'text-[#F87171]'
                            : b.lossProbPct >= 45
                              ? 'text-[#F59E0B]'
                              : 'text-[#4ADE80]'
                        }`}
                      >
                        {b.lossProbPct.toFixed(1)}%
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right ${
                          b.p10Net >= 0 ? 'text-[#4ADE80]' : 'text-[#FCA5A5]'
                        }`}
                      >
                        {b.p10Net >= 0 ? '+' : ''}
                        {money(b.p10Net)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-semibold ${
                          b.p50Net >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'
                        }`}
                      >
                        {b.p50Net >= 0 ? '+' : ''}
                        {money(b.p50Net)}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right ${
                          b.p90Net >= 0 ? 'text-[#4ADE80]' : 'text-[#FCA5A5]'
                        }`}
                      >
                        {b.p90Net >= 0 ? '+' : ''}
                        {money(b.p90Net)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
      </>}
    </div>
  );
}