import { useMemo, useState } from 'react';
import { ArrowRight, Check, Copy, Search } from 'lucide-react';
import { scanArbitrageOpportunities } from '../lib/engines';
import type { ArbitragePricingBasis } from '../lib/engines';
import { formatCurrency, UNIT_LABELS } from '../shared/types';
import type { CurrencyRates, CurrencyUnit, MarketItem, MarketPair } from '../shared/types';

const PRICING_BASIS_META: Record<ArbitragePricingBasis, { label: string; color: string }> = {
  real_orderbook: { label: 'Trade2实盘', color: 'text-[#4ADE80]' },
  exchange_pair: { label: '交易所真实对', color: 'text-[#E4C07A]' },
  estimated_spread: { label: '波动率估算', color: 'text-[#7A859C]' },
};

import {createElement as create_element,useEffect as use_effect,useState as use_state} from 'react'
import {exchange_rows,lot_check} from '../lib/market_checks.mjs'
const compact_price=value=>Number.isFinite(value)?Number(value.toPrecision(5))+' EX':'—'
const short_time=value=>new Date(value).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})
function lot_panel({row,on_alert}){
 const [draft,update]=use_state({buy:'',quantity:'1',fee:'0',sale:'',target:'5',received:'',triangular:false})
 const result=lot_check(draft)
 function field(key,title,placeholder=''){
  return <label>{title}<input type="number" min="0" step="any" placeholder={placeholder} value={draft[key]} onChange={event=>update({...draft,[key]:event.target.value})}/></label>
 }
 return <div className="av-panel">
  <div className="av-title"><strong>{row?.name||'手动核算'} · 回本卖价</strong>
   <select aria-label="兑换路径" value={draft.triangular?'three':'two'} onChange={event=>update({...draft,triangular:event.target.value==='three',sale:''})}>
    <option value="two">买入后卖出</option><option value="three">换成另一种物品再卖</option>
   </select>
  </div>
  <div className="av-fields">
   {field('quantity','买入件数')}{field('buy','买入总支出 EX','输入实际支出')}
   {draft.triangular&&field('received','转手换得件数')}
   {field('fee','额外成本 EX')}{field('target','目标回报 %')}{field('sale','最终卖价 EX / 件','可留空')}
  </div>
  <div className="studio-verdict" aria-live="polite">
   <div><small>回本单价</small><strong>{compact_price(result?.even)}</strong></div>
   <div><small>目标卖价 / 件</small><strong>{compact_price(result?.needed)}</strong></div>
   <div><small>整批试算净额</small><strong>{compact_price(result?.net)}</strong></div>
   {row&&<button type="button" onClick={()=>on_alert(row.name)}>查看走势与提醒</button>}
  </div>
  <small>{result?'按整批卖完计算。请把手续费、金币等折成 EX 计入额外成本。':'请输入实际买入总支出和正整数件数。未填最终卖价时仅计算回本线。'}</small>
 </div>
}
function exchange_panel({league,items,on_alert}){
 const [digest,set_digest]=use_state(null)
 const [query,search]=use_state('')
 const [thick,filter_thick]=use_state(false)
 const [choice,choose]=use_state('')
 const [clock,tick]=use_state(Date.now)
 use_effect(()=>{
  const controller=new AbortController()
  fetch('/api/craft-exchange?'+new URLSearchParams({league}),{signal:controller.signal,cache:'no-store'})
   .then(response=>response.ok?response.json():{}).then(packet=>{if(!controller.signal.aborted)set_digest(packet)})
   .catch(()=>{if(!controller.signal.aborted)set_digest({})})
  const timer=setInterval(()=>tick(Date.now()),60000)
  return ()=>{controller.abort();clearInterval(timer)}
 },[league,items])
 const rows=exchange_rows(items,digest,league,clock)
 const visible=rows.filter(row=>(!thick||!row.thin)&&row.name.toLowerCase().includes(query.trim().toLowerCase()))
 const selected=visible.find(row=>row.name===choice)||visible[0]
 return <section className="ex-check">
  <div className="studio-verdict">
   <div><small>官方小时成交</small><strong>{digest?rows.length+' 种':'读取中…'}</strong></div>
   <div><small>可对照 · 成交至少 50 件</small><strong>{rows.filter(row=>!row.thin).length} 种</strong></div>
   <div><small>自动套利</small><strong>缺双向报价</strong></div>
  </div>
  <p>{rows.length?'GGG · '+short_time(digest.start*1000)+' 起一小时 · 仅统计与 EX 直接兑换的材料。偏差按官方均价相对 poe.ninja 计算，两个来源时段可能不同，不能当作可成交利润。':digest?'暂无近期官方成交，暂时只提供手动试算。':'正在核对本季成交。'}</p>
  {create_element(lot_panel,{key:selected?.name||'manual',row:selected,on_alert})}
  <div className="av-panel">
   <div className="av-title"><input aria-label="搜索成交材料" type="search" placeholder="搜索成交材料" value={query} onChange={event=>search(event.target.value)}/>
    <label><input type="checkbox" checked={thick} onChange={event=>filter_thick(event.target.checked)}/> 仅看成交充足且有参考价</label></div>
   <div className="ex-table"><table><thead><tr>{['材料 · 选择试算','GGG / 件','poe.ninja / 件','偏差','成交量','判断'].map(title=><th key={title}>{title}</th>)}</tr></thead>
    <tbody>{visible.map(row=><tr key={row.name} data-selected={selected===row}>
     <td><button aria-pressed={selected===row} onClick={()=>choose(row.name)}>{row.name}</button></td>
     <td>{compact_price(row.price)}</td><td title={row.stamp?short_time(row.stamp):''}>{compact_price(row.reference)}</td>
     <td>{row.gap==null?'—':(row.gap>0?'+':'')+row.gap.toFixed(1)+'%'}</td><td>{row.units.toLocaleString()}</td><td>{row.label}</td>
    </tr>)}</tbody></table></div>
   {!visible.length&&digest&&<small>当前条件没有可比材料。</small>}
  </div>
 </section>
}

interface ArbitrageRadarProps {
  league: string;
  onJumpToAlert: (name:string)=>void;
  items: MarketItem[];
  pairs?: MarketPair[];
  rates: CurrencyRates;
  baseCurrency: CurrencyUnit;
  onLoadMock: () => void;
  loading: boolean;
}

export function ArbitrageRadar(props:ArbitrageRadarProps){
 if(!props.pairs?.length&&!props.items.some(item=>item.ask_price>0&&item.bid_price>0))return create_element(exchange_panel,{league:props.league,items:props.items,on_alert:props.onJumpToAlert})
 return create_element(directed_routes,props)
}
function directed_routes({
  items,
  pairs = [],
  rates,
  baseCurrency,
  onLoadMock,
  loading,
}: ArbitrageRadarProps) {
  const [capital, setCapital] = useState<number>(baseCurrency === 'divine' ? 10 : 1000);
  const [goldMultiplier, setGoldMultiplier] = useState<number>(1.0);
  const [minLiquidity, setMinLiquidity] = useState<number>(80);
  const [routeFilter, setRouteFilter] = useState<'all' | 'bidirectional' | 'triangular'>('all');
  const [realPairsOnly, setRealPairsOnly] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const opportunities = useMemo(() => {
    const raw = scanArbitrageOpportunities({
      items,
      pairs,
      rates,
      baseCurrency,
      capital: Math.max(1, capital),
      goldMultiplier: Math.max(0.2, goldMultiplier),
      minLiquidity: Math.max(0, minLiquidity),
      realPairsOnly,
    });

    return raw.filter((op) => {
      if (routeFilter !== 'all' && op.type !== routeFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          op.pathLabel.toLowerCase().includes(q) ||
          op.path.some((p) => p.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [
    items,
    pairs,
    rates,
    baseCurrency,
    capital,
    goldMultiplier,
    minLiquidity,
    realPairsOnly,
    routeFilter,
    searchQuery,
  ]);

  const activeOpp =
    opportunities.find((o) => o.id === selectedId) ?? opportunities[0] ?? null;

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // Clipboard fallback ignored cleanly
    }
  };

  if (!loading && items.length === 0) {
    return (
      <div className="border border-[#252A36] bg-[#13161C] rounded-lg p-12 text-center">
        <h2 className="text-lg font-semibold text-[#E6EAF2]">当前联赛尚无通货行情数据</h2>
        <p className="mt-2 text-sm text-[#8F9AB0] max-w-md mx-auto">
          暂无行情，检查赛季后重试。
        </p>
        <button
          type="button"
          onClick={onLoadMock}
          className="mt-6 px-5 py-2.5 text-sm font-semibold rounded-md bg-[#C89B53] text-[#0C0E12] hover:bg-[#D9AF6B] transition-colors whitespace-nowrap"
        >
          重新获取行情
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="studio-verdict">
        <div><small>当前选择 · 仅作价差估算</small><strong>{activeOpp?.pathLabel||'暂无符合条件的路径'}</strong></div>
        <div><small>候选路径</small><strong>{opportunities.length}</strong></div>
        <div><small>每万金币预估利润</small><strong>{activeOpp?formatCurrency(activeOpp.profitPer10kGold,baseCurrency):'—'}</strong></div>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 border border-[#252A36] bg-[#13161C] rounded-lg p-5">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#252A36]">
            <div>
              <h2 className="text-base font-semibold text-[#E6EAF2]">套利扫描参数</h2>
              <p className="text-xs text-[#8F9AB0] mt-0.5">
                仅计算完整兑换路径，请再次核实可成交数量及金币成本。
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-[#CBD3E1] bg-[#0C0E12] border border-[#252A36] rounded-md cursor-pointer select-none whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={realPairsOnly}
                  onChange={(e) => setRealPairsOnly(e.target.checked)}
                />
                仅看真实盘口/交易对
              </label>
              <div className="flex items-center gap-1 p-1 bg-[#0C0E12] border border-[#252A36] rounded-md">
                {(
                  [
                    { id: 'all', label: '全部路径' },
                    { id: 'bidirectional', label: '双向套利' },
                    { id: 'triangular', label: '三角套利' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setRouteFilter(tab.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                      routeFilter === tab.id
                        ? 'bg-[#212633] text-[#E4C07A]'
                        : 'text-[#8F9AB0] hover:text-[#E6EAF2]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 pt-4">
            <label className="block">
              <span className="block text-xs text-[#8F9AB0] mb-1.5">
                投入资金 ({UNIT_LABELS[baseCurrency].short})
              </span>
              <input
                type="number"
                min={1}
                step={baseCurrency === 'divine' ? 1 : 50}
                value={capital}
                onChange={(e) => setCapital(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0C0E12] border border-[#252A36] rounded-md text-[#E6EAF2] focus:outline-none focus:border-[#C89B53]"
              />
            </label>

            <label className="block">
              <span className="block text-xs text-[#8F9AB0] mb-1.5">市集金币税系数</span>
              <input
                type="number"
                min={0.2}
                max={5}
                step={0.1}
                value={goldMultiplier}
                onChange={(e) => setGoldMultiplier(Number(e.target.value) || 1)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0C0E12] border border-[#252A36] rounded-md text-[#E6EAF2] focus:outline-none focus:border-[#C89B53]"
              />
            </label>

            <label className="block">
              <span className="block text-xs text-[#8F9AB0] mb-1.5">最低流动性 (样本数)</span>
              <input
                type="number"
                min={0}
                step={20}
                value={minLiquidity}
                onChange={(e) => setMinLiquidity(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0C0E12] border border-[#252A36] rounded-md text-[#E6EAF2] focus:outline-none focus:border-[#C89B53]"
              />
            </label>

            <label className="block">
              <span className="block text-xs text-[#8F9AB0] mb-1.5">筛选通货名称</span>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#6F7B91] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Divine / Chaos..."
                  className="w-full pl-8 pr-3 py-2 text-sm bg-[#0C0E12] border border-[#252A36] rounded-md text-[#E6EAF2] placeholder:text-[#5B657A] focus:outline-none focus:border-[#C89B53]"
                />
              </div>
            </label>
          </div>
        </div>

        {/* Best Path KPI Panel */}
        <div className="lg:col-span-4 border border-[#252A36] bg-[#13161C] rounded-lg p-5 flex flex-col justify-between">
          <div>
            <div className="text-xs text-[#8F9AB0]">当前最优每万金币收益路径</div>
            {activeOpp ? (
              <>
                <div className="mt-2 text-lg font-semibold text-[#E6EAF2] font-mono">
                  {activeOpp.pathLabel}
                </div>
                <div className="mt-1 text-xs text-[#8F9AB0] flex flex-wrap items-center gap-2">
                  <span>{activeOpp.type === 'triangular' ? '三角套利' : '双向做市'}</span>
                  <span aria-hidden="true">·</span>
                  <span className={PRICING_BASIS_META[activeOpp.pricingBasis].color}>
                    {PRICING_BASIS_META[activeOpp.pricingBasis].label}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">流动性 {activeOpp.minLiquidity}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">消耗 {activeOpp.totalGold.toLocaleString()} 金币</span>
                </div>
              </>
            ) : (
              <div className="mt-2 text-sm text-[#8F9AB0]">未命中满足流动性门槛的路径</div>
            )}
          </div>

          {activeOpp && (
            <div className="mt-4 pt-4 border-t border-[#252A36] flex items-end justify-between gap-4">
              <div>
                <div className="text-xs text-[#8F9AB0]">每万金币净收益</div>
                <div className="text-2xl font-semibold font-mono tabular-nums text-[#22C55E]">
                  +{formatCurrency(activeOpp.profitPer10kGold, baseCurrency)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleCopy(activeOpp.id, activeOpp.copyRatioText)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md bg-[#C89B53] text-[#0C0E12] hover:bg-[#D9AF6B] transition-colors whitespace-nowrap shrink-0"
              >
                {copiedId === activeOpp.id ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    已复制比例
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    复制最优挂单
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Main Split: Opportunities Table + Selected Execution Plan */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 border border-[#252A36] bg-[#13161C] rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#252A36] flex items-center justify-between">
            <span className="text-sm font-semibold text-[#E6EAF2]">
              参考套利路径 ({opportunities.length})
            </span>
            <span className="text-xs text-[#8F9AB0]">按每万金币净收益降序</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#252A36] text-xs text-[#8F9AB0] bg-[#101318]">
                  <th className="py-3 px-4 font-medium">套利路径</th>
                  <th className="py-3 px-3 font-medium">类型</th>
                  <th className="py-3 px-3 font-medium text-right">净收益</th>
                  <th className="py-3 px-3 font-medium text-right">ROI</th>
                  <th className="py-3 px-3 font-medium text-right">金币税</th>
                  <th className="py-3 px-3 font-medium text-right">每万金币净收益</th>
                  <th className="py-3 px-4 font-medium text-right">挂单比例</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E232E] text-sm">
                {opportunities.map((op) => {
                  const isSelected = activeOpp?.id === op.id;
                  return (
                    <tr
                      key={op.id}
                      onClick={() => setSelectedId(op.id)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-[#1C212D]' : 'hover:bg-[#171B24]'
                      }`}
                    >
                      <td className="py-3 px-4 font-mono text-xs text-[#E6EAF2] whitespace-nowrap">
                        <div>{op.pathLabel}</div>
                        <div className="text-[11px] font-sans mt-0.5 flex items-center gap-1.5">
                          <span className={PRICING_BASIS_META[op.pricingBasis].color}>
                            {PRICING_BASIS_META[op.pricingBasis].label}
                          </span>
                          <span className="text-[#4B5568]" aria-hidden="true">·</span>
                          <span className="text-[#7A859C] tabular-nums">样本 {op.minLiquidity}</span>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-xs text-[#9AA5B8] whitespace-nowrap">
                        {op.type === 'triangular' ? '三角' : '双向'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-xs font-medium text-[#22C55E] whitespace-nowrap">
                        +{formatCurrency(op.netProfit, baseCurrency)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-[#CBD3E1] whitespace-nowrap">
                        +{op.roiPct.toFixed(2)}%
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-[#9AA5B8] whitespace-nowrap">
                        {op.totalGold.toLocaleString()}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-xs font-semibold text-[#E4C07A] whitespace-nowrap">
                        +{formatCurrency(op.profitPer10kGold, baseCurrency)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCopy(op.id, op.copyRatioText);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded border border-[#2E3545] text-[#CBD3E1] hover:border-[#C89B53] hover:text-[#E4C07A] transition-colors"
                        >
                          {copiedId === op.id ? (
                            <>
                              <Check className="w-3 h-3 text-[#22C55E]" />
                              已复制
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              复制
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {opportunities.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-sm text-[#8F9AB0]">
                      暂无满足条件的套利路径，请尝试降低最低流动性门槛或清空搜索关键词。
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Execution Step Breakdown */}
        <div className="lg:col-span-4 border border-[#252A36] bg-[#13161C] rounded-lg p-5">
          <h3 className="text-sm font-semibold text-[#E6EAF2]">分步挂单执行方案</h3>
          {activeOpp ? (
            <div className="mt-4 space-y-4">
              <div className="text-xs text-[#8F9AB0] flex items-center justify-between pb-3 border-b border-[#252A36]">
                <span>起始本金: {formatCurrency(activeOpp.capitalIn, baseCurrency)}</span>
                <span className="text-[#22C55E] font-mono tabular-nums">
                  预计回收 {formatCurrency(activeOpp.grossOut, baseCurrency)}
                </span>
              </div>

              <div className="space-y-3">
                {activeOpp.hops.map((hop, idx) => (
                  <div
                    key={`${activeOpp.id}-${idx}`}
                    className="pb-3 border-b border-[#1E232E] last:border-b-0 last:pb-0"
                  >
                    <div className="flex items-center justify-between text-xs text-[#8F9AB0]">
                      <span>步骤 0{idx + 1}</span>
                      <span className="font-mono tabular-nums">
                        手续费约 {hop.goldCost.toLocaleString()} Gold
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 text-sm font-medium text-[#E6EAF2]">
                      <span>{hop.from}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#C89B53] shrink-0" />
                      <span>{hop.to}</span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-xs font-mono tabular-nums">
                      <span className="text-[#E4C07A]">{hop.ratioLabel}</span>
                      <span className="text-[#9AA5B8]">
                        {hop.amountIn.toFixed(2)} → {hop.amountOut.toFixed(2)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-2">
                <div className="text-xs text-[#8F9AB0] mb-1.5">一键复制文本预览</div>
                <div className="p-2.5 rounded bg-[#0C0E12] border border-[#252A36] font-mono text-xs text-[#CBD3E1] break-all">
                  {activeOpp.copyRatioText}
                </div>
              </div>
            </div>
          ) : (
            <p className="mt-3 text-xs text-[#8F9AB0]">选择左侧任意路径以查看分步挂单比例与金币税拆解。</p>
          )}
        </div>
      </div>
    </div>
  );
}