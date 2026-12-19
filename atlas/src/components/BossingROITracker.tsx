import {format_boss_price} from '../lib/season_sim.mjs'
import {Boss_guide} from './BossGuide'
import {drop_observation,settled_summary,run_amounts} from '../lib/run_stats.mjs'
import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ExternalLink,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  createBossRun,
  deleteBossRun,
  fetchBossRuns,
  fetchSavedConfigs,
  overrideItemPrice,
  saveConfig,
} from '../lib/api';
import { evaluateBossingRoster, PINNACLE_BOSSES } from '../lib/engines';
import type { BossEncounterConfig, BossValuationMode, boss_scenario } from '../lib/engines';
import { buildTrade2SearchUrl } from '../lib/poe2Tools';
import {
  convertPrice,
  formatCurrency,
  formatPriceSource,
  PRICE_CONFIDENCE_LABELS,
  UNIT_LABELS,
} from '../shared/types';
import type {
  BossDifficultyTier,
  BossRunDropEntry,
  BossRunRecord,
  CurrencyRates,
  CurrencyUnit,
  MarketItem,
} from '../shared/types';
import { UnidGamblePanel } from './UnidGamblePanel';

interface SavedBossPayload {
  scenarios?: Record<string,boss_scenario>;
  mode?: BossValuationMode;
  extraCostMultiplier: number;
  difficulty: BossDifficultyTier;
  simRuns: number;
  bosses: BossEncounterConfig[];
}

type BossDetailView = 'drops' | 'simulation' | 'gamble' | 'runs';

interface BossingROITrackerProps {
  league: string;
  items: MarketItem[];
  rates: CurrencyRates;
  baseCurrency: CurrencyUnit;
  token: string;
  onLoadMock: () => void;
  onMarketUpdated: () => Promise<void>;
  loading: boolean;
}

const DEFAULT_TIER_LABELS: Record<BossDifficultyTier, string> = {
  0: 'T0 基础',
  1: 'T1 进阶',
  2: 'T2 高阶',
  3: 'T3 巅峰',
  4: 'T4 终极',
};

function mergeSavedBosses(saved: BossEncounterConfig[] | undefined): BossEncounterConfig[] {
  if (!Array.isArray(saved) || saved.length === 0) return PINNACLE_BOSSES;
  // Preserve new default bosses (e.g. Zarokh) and new fields (poolType, minDifficulty) cleanly
  return PINNACLE_BOSSES.map((def) => {
    const match = saved.find((s) => s.id === def.id);
    if (!match) return def;
    return {
      ...def,
      avgMinutesPerRun: Number.isFinite(match.avgMinutesPerRun) && match.avgMinutesPerRun > 0
        ? match.avgMinutesPerRun
        : def.avgMinutesPerRun,
      baseCurrencyDropEx: Number.isFinite(match.baseCurrencyDropEx)
        ? match.baseCurrencyDropEx
        : def.baseCurrencyDropEx,
      drops: def.drops.map((d) => {
        const sd = match.drops?.find((x) => x.itemName === d.itemName);
        if (!sd) return d;
        return {
          ...d,
          dropRatePct: Number.isFinite(sd.dropRatePct) ? sd.dropRatePct : d.dropRatePct,
          rollMultiplier: Number.isFinite(sd.rollMultiplier) ? sd.rollMultiplier : d.rollMultiplier,
        };
      }),
    };
  });
}

export function BossingROITracker({
  league,
  items,
  rates,
  baseCurrency,
  token,
  onLoadMock,
  onMarketUpdated,
  loading,
}: BossingROITrackerProps) {
  const [scenarios,set_scenarios]=useState<Record<string,boss_scenario>>({})
  const [guide_open,set_guide_open]=useState(true)
  const [sort_key,set_sort_key]=useState('median_hourly')
  const [bosses, setBosses] = useState<BossEncounterConfig[]>(() => PINNACLE_BOSSES);
  const [selectedBossId, setSelectedBossId] = useState<string>(PINNACLE_BOSSES[0].id);
  const [difficulty, setDifficulty] = useState<BossDifficultyTier>(4);
  const [simRuns, setSimRuns] = useState<number>(50);
  const [extraCostMultiplier, setExtraCostMultiplier] = useState<number>(1.0);
  const [valuationMode, setValuationMode] = useState<BossValuationMode>('api_floor');
  const [detailView, setDetailView] = useState<BossDetailView>('drops');
  const [gamblePresetId, setGamblePresetId] = useState<string | undefined>(undefined);

  const [savingConfig, setSavingConfig] = useState(false);
  const [configMsg, setConfigMsg] = useState<string | null>(null);

  // Inline price override state
  const [editingPriceItem, setEditingPriceItem] = useState<string | null>(null);
  const [editingPriceVal, setEditingPriceVal] = useState<string>('');
  const [savingPrice, setSavingPrice] = useState(false);

  // Boss run logger state (persisted in SQLite boss_runs)
  const [bossRuns, setBossRuns] = useState<BossRunRecord[]>([]);
  const [runDropsSelected, setRunDropsSelected] = useState<Record<string, number>>({});
  const [loot_checked,set_loot_checked]=useState(false);
  const [receipt,set_receipt]=useState('');
  const [runExtraReturn, setRunExtraReturn] = useState<string>('');
  const [runTicketInput, setRunTicketInput] = useState<string>('');
  const [runDurationInput, setRunDurationInput] = useState<string>('');
  const [runNotes, setRunNotes] = useState<string>('');
  const [submittingRun, setSubmittingRun] = useState(false);

  // Load persisted Bossing config for this league
  useEffect(() => {
    fetchSavedConfigs<SavedBossPayload>('bossing_config', league)
      .then((list) => {
        const stored = list[0]?.payload;
        if (stored && Array.isArray(stored.bosses)) {
          set_scenarios(stored.scenarios??{})
          setValuationMode(stored.mode==='expected_unid'?'expected_unid':'api_floor')
          setBosses(mergeSavedBosses(stored.bosses));
          setExtraCostMultiplier(stored.extraCostMultiplier || 1.0);
          if (stored.difficulty !== undefined) setDifficulty(stored.difficulty);
          if (stored.simRuns) setSimRuns(stored.simRuns);
        } else {
          setBosses(PINNACLE_BOSSES);
          setExtraCostMultiplier(1.0);
        }
      })
      .catch(() => {
        setBosses(PINNACLE_BOSSES);
      });
  }, [league]);

  // Load Boss actual run history for this league
  const loadBossRuns = async () => {
    try {
      const list = await fetchBossRuns(league);
      setBossRuns(list);
    } catch {
      // Non-fatal
    }
  };

  useEffect(() => {
    void loadBossRuns();
  }, [league]);

  const evaluated = useMemo(
    () =>
      evaluateBossingRoster({
        bosses,
        items,
        rates,
        baseCurrency,
        extraCostMultiplier,
        difficulty,
        simRuns,
        scenarios,valuationMode,
      }),
    [bosses, items, rates, baseCurrency, extraCostMultiplier, difficulty, simRuns, valuationMode, scenarios]
  );

  const selected = evaluated.find((e) => e.config.id === selectedBossId) ?? evaluated[0];
  const scenario_key=selected.config.id+':'+difficulty
  const scenario=scenarios[scenario_key]??{}
  const adjust_scenario=(change:boss_scenario)=>set_scenarios(previous=>({...previous,[scenario_key]:{...previous[scenario_key],...change}}))
  const money=(amount:number)=>format_boss_price(amount,rates.divineToExalted)
  const direction=['simLossProbPct','ticketCost'].includes(sort_key)?1:-1
  const ordered=[...evaluated].sort((a,b)=>Number(b.cost_verified)-Number(a.cost_verified)||direction*(a[sort_key]-b[sort_key]))
  const driver=selected.dropBreakdown.filter(row=>row.expectedValue>0).sort((a,b)=>b.expectedValue-a.expectedValue)[0]
  const decision=!selected.cost_verified?'请补全总成本，再判断是否值得刷。':
    selected.expectedGross===0?'当前假设下没有可计入的产出，请核对通关率、卖价和缺价项。':
    selected.expectedNet<0?'期望亏损 · 每次需降低成本 '+money(-selected.expectedNet)+' 才能回本':
    selected.simP50Net<0?'均值可回本，但连刷中位数亏损 · 注意稀有掉落风险':
    selected.floorNet<0?'依赖大货 · 剔除大货后每次平均亏损 '+money(-selected.floorNet):
    '剔除大货后模型仍可回本 · 每次平均结余 '+money(selected.floorNet)
  const missing_tickets=selected?.ticketBreakdown.filter(row=>!row.fromMarket)??[]
  const missing_drops=selected?.dropBreakdown.filter(row=>!row.fromMarket)??[]

  // Reset run logger quick inputs when switching boss or tier
  useEffect(() => {
    if (!selected) return;
    set_loot_checked(false);
    setRunNotes('');
    set_receipt('');
    setRunDropsSelected({});
    setRunExtraReturn('');
    setRunTicketInput(!selected.cost_verified?'':selected.ticketCost.toFixed(baseCurrency === 'divine' ? 2 : 1));
    setRunDurationInput(selected.effectiveMinutesPerRun.toFixed(1));
  }, [selected?.config.id, difficulty, baseCurrency]);
  useEffect(()=>{
    if(detailView!=='runs')setRunTicketInput(selected.cost_verified?selected.ticketCost.toFixed(2):'')
  },[selected.ticketCost,selected.cost_verified,detailView]);

  const comparisonChartData = evaluated.filter(row=>row.cost_verified).map((ev) => ({
    name: ev.config.name.replace(/ \d+ 层/, ''),
    门票成本: Number(ev.ticketCost.toFixed(1)),
    期望毛产: Number(ev.expectedGross.toFixed(1)),
    时薪净利: Number(ev.hourlyProfit.toFixed(1)),
  }));

  const handleUpdateDrop = (
    bossId: string,
    dropName: string,
    patch: { dropRatePct?: number; rollMultiplier?: number }
  ) => {
    setBosses((prev) =>
      prev.map((b) =>
        b.id !== bossId
          ? b
          : {
              ...b,
              drops: b.drops.map((d) => (d.itemName === dropName ? { ...d, ...patch } : d)),
            }
      )
    );
  };

  const handleUpdateRunTime = (bossId: string, minutes: number) => {
    setBosses((prev) =>
      prev.map((b) =>
        b.id !== bossId ? b : { ...b, avgMinutesPerRun: Math.max(0.5, minutes) }
      )
    );
  };

  const handleSaveBossConfig = async () => {
    setSavingConfig(true);
    setConfigMsg(null);
    try {
      await saveConfig<SavedBossPayload>(
        {
          kind: 'bossing_config',
          name: 'default',
          league,
          payload: { scenarios, mode:valuationMode, extraCostMultiplier, difficulty, simRuns, bosses },
        },
        token
      );
      setConfigMsg('已保存本赛季首领配置与各档位的决策参数');
    } catch (err) {
      setConfigMsg(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSaveInlinePrice = async (itemName: string, category: 'unique' | 'fragment' = 'unique') => {
    const val = Number(editingPriceVal);
    if (!Number.isFinite(val) || val <= 0) return;
    setSavingPrice(true);
    try {
      await overrideItemPrice(
        {
          league,
          name: itemName,
          price: val,
          unit: baseCurrency,
          category,
        },
        token
      );
      setEditingPriceItem(null);
      setEditingPriceVal('');
      await onMarketUpdated();
      setConfigMsg(`已校准 ${itemName} 价格为 ${val} ${UNIT_LABELS[baseCurrency].short}`);
    } catch (err) {
      setConfigMsg(err instanceof Error ? err.message : '价格更新失败');
    } finally {
      setSavingPrice(false);
    }
  };

  // Actual Boss runs statistics for selected Boss
  const selectedBossRuns = useMemo(
    () => bossRuns.filter((r) => r.boss_id === selected?.config.id && r.difficulty===difficulty && r.league===league),
    [bossRuns, selected?.config.id,difficulty,league]
  );

  const settled=settled_summary(selectedBossRuns);
  const actualStats = useMemo(() => {
    if (!selected || selectedBossRuns.length === 0) return null;
    const totalRuns = selectedBossRuns.length;
    const totalTicketBase = selectedBossRuns.reduce(
      (s, r) => s + convertPrice(r.ticket_cost_ex, 'exalted', baseCurrency, rates),
      0
    );
    const totalGrossBase = selectedBossRuns.reduce(
      (s, r) => s + convertPrice(r.gross_return_ex, 'exalted', baseCurrency, rates),
      0
    );
    const totalMinutes = selectedBossRuns.reduce((s, r) => s + r.duration_minutes, 0);
    const totalNetBase = totalGrossBase - totalTicketBase;
    const avgNetPerRun = totalNetBase / totalRuns;
    const actualHourly = totalMinutes > 0 ? (totalNetBase / totalMinutes) * 60 : 0;
    const theoreticalCumulativeNet = selected.cost_verified?selected.expectedNet * totalRuns:NaN;
    const luckDelta = totalNetBase - theoreticalCumulativeNet;
    return {
      totalRuns,
      totalNetBase,
      avgNetPerRun,
      actualHourly,
      theoreticalCumulativeNet,
      luckDelta,
    };
  }, [selected, selectedBossRuns, baseCurrency, rates]);

  const handleLogBossRun = async () => {
    if (!selected) return;
    setSubmittingRun(true);
    setConfigMsg(null);
    try {
      if(Object.values(runDropsSelected).some(qty=>!Number.isInteger(qty)||qty<0))throw Error("掉落数量必须为非负整数");
      const drops: BossRunDropEntry[] = [];
      let dropsTotalBase = 0;
      for (const [itemName, qty] of Object.entries(runDropsSelected)) {
        if (qty <= 0) continue;
        const dropMeta = selected.dropBreakdown.find((d) => d.itemName === itemName);
        const unitBase = dropMeta ? dropMeta.effectivePrice : 0;
        const totalEx = convertPrice(unitBase * qty, baseCurrency, 'exalted', rates);
        dropsTotalBase += unitBase * qty;
        drops.push({ itemName, qty, valueEx: Number(totalEx.toFixed(2)) });
      }
      const amounts=run_amounts(runTicketInput,runDurationInput,runExtraReturn,receipt,dropsTotalBase);
      const {ticket:ticketBase,minutes:duration,gross:grossBase,basis}=amounts;
      await createBossRun(
        {
          league,
          basis,
          boss_id: selected.config.id,
          difficulty,
          ticket_cost_ex: convertPrice(ticketBase, baseCurrency, 'exalted', rates),
          gross_return_ex: convertPrice(grossBase, baseCurrency, 'exalted', rates),
          duration_minutes: duration,
          loot_checked,
          drops,
          notes: runNotes,
        },
        token
      );
      setRunDropsSelected({});
      set_loot_checked(false);
      set_receipt('');
      setRunExtraReturn('');
      setRunNotes('');
      await loadBossRuns();
      setConfigMsg(`已记录 1 次 ${selected.config.name} (T${difficulty}) 实战出货`);
    } catch (err) {
      setConfigMsg(err instanceof Error ? err.message : '记录实战出货失败');
    } finally {
      setSubmittingRun(false);
    }
  };

  const handleDeleteBossRun = async (id: number) => {
    try {
      await deleteBossRun(id, token);
      await loadBossRuns();
    } catch (err) {
      setConfigMsg(err instanceof Error ? err.message : '删除记录失败');
    }
  };

  const tierLabels = selected.config.tierLabels ?? DEFAULT_TIER_LABELS;

  return (
    <div className="space-y-6">
      {!guide_open&&<div className="studio-segment boss-switch">
        <button aria-pressed={guide_open} className="rounded-lg bg-slate-800 aria-pressed:bg-amber-300 aria-pressed:text-black py-2 px-4" onClick={()=>set_guide_open(true)}>← 返回首领工具</button>
        <button aria-pressed={!guide_open} className="rounded-lg bg-slate-800 aria-pressed:bg-amber-300 aria-pressed:text-black py-2 px-4" onClick={()=>set_guide_open(false)}>经典模拟与记录</button>
      </div>}
      {guide_open?<Boss_guide key={league} models={evaluated} items={items} league={league} rates={rates} open_classic={()=>set_guide_open(false)} open_model={key=>{setSelectedBossId(key);set_guide_open(false)}}/>:<>
      {/* Header + Global Controls */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[#E6EAF2]">
            首领收益与门票决策
          </h1>
          <p className="text-xs text-[#8F9AB0] mt-1">
            以下为旧版可调假设，掉落池不完整，T0–T4 为试算档位。未采用 1.0 实测掉率。请在赛季页核对奖励与挑战条件。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Valuation Mode Toggle: UnID/Expected Roll vs Pure API Floor */}
          <div className="flex items-center gap-1 p-0.5 bg-[#13161C] border border-[#252A36] rounded-md">
            {(
              [
                { id: 'expected_unid', label: '未鉴定/期望估价' },
                { id: 'api_floor', label: '仅计有价掉落' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setValuationMode(m.id)}
                className={`px-2.5 py-1 text-xs rounded transition-colors whitespace-nowrap shrink-0 ${
                  valuationMode === m.id
                    ? 'bg-[#252B3B] text-[#E4C07A] font-semibold'
                    : 'text-[#8F9AB0] hover:text-[#E6EAF2]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Difficulty Tier Selector */}
          <div className="flex items-center gap-1 p-0.5 bg-[#13161C] border border-[#252A36] rounded-md">
            {([0, 1, 2, 3, 4] as BossDifficultyTier[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setDifficulty(t)}
                className={`px-2.5 py-1 text-xs font-mono rounded transition-colors whitespace-nowrap shrink-0 ${
                  difficulty === t
                    ? 'bg-[#252B3B] text-[#E4C07A] font-semibold'
                    : 'text-[#8F9AB0] hover:text-[#E6EAF2]'
                }`}
              >
                T{t}
              </button>
            ))}
          </div>

          {/* Ticket Surge Multiplier */}
          <div className="flex items-center gap-2 text-xs text-[#8F9AB0]">
            <span>门票溢价</span>
            <input
              type="range"
              min="1"
              max="1.6"
              step="0.05"
              value={extraCostMultiplier}
              onChange={(e) => setExtraCostMultiplier(Number(e.target.value))}
              className="w-20 accent-[#C89B53]"
            />
            <span className="font-mono tabular-nums text-[#E4C07A] w-9">
              {extraCostMultiplier.toFixed(2)}x
            </span>
          </div>

          <button
            type="button"
            onClick={handleSaveBossConfig}
            disabled={savingConfig}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-[#C89B53] text-[#0C0E12] hover:bg-[#D9AF6B] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            {savingConfig ? '保存中...' : '保存配置'}
          </button>

          <button
            type="button"
            onClick={() => {
              setBosses(PINNACLE_BOSSES);
              setExtraCostMultiplier(1.0);
              setDifficulty(4);
              setSimRuns(50);
              set_scenarios({})
              setValuationMode('api_floor')
              setConfigMsg('已恢复默认 Boss 掉落模型');
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-md border border-[#252A36] bg-[#13161C] text-[#9AA5B8] hover:text-[#E6EAF2] whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            重置
          </button>
        </div>
      </div>

      {configMsg && (
        <div className="px-4 py-2 rounded-md border border-[#252A36] bg-[#161A22] text-xs text-[#E4C07A]">
          {configMsg}
        </div>
      )}

      <section className="space-y-3 rounded-xl border border-slate-700 bg-[#13161C] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">连刷 {simRuns} 次 · 首领对比</h2>
          <select aria-label="首领排序" className="rounded bg-slate-800 p-2 text-sm" value={sort_key} onChange={event=>set_sort_key(event.target.value)}>
            <option value="median_hourly">中位时薪优先</option><option value="hourlyProfit">期望时薪优先</option>
            <option value="simLossProbPct">亏损概率最低</option><option value="ticketCost">门票成本最低</option>
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full whitespace-nowrap text-right text-xs tabular-nums">
            <thead className="text-slate-400"><tr>{['选择首领','单次成本','保本票价','中位时薪','期望时薪','连刷亏损率','大货贡献','掉落有价'].map((title,index)=><th key={title} className={'p-2 '+(index===0?'text-left':'')}>{title}</th>)}</tr></thead>
            <tbody>{ordered.map(row=><tr key={row.config.id} className={row===selected?'bg-amber-300/10 text-amber-200':'border-t border-slate-800 hover:bg-slate-800'}>
              <td className="text-left"><button type="button" className="w-full p-2 text-left font-semibold" aria-pressed={row===selected} onClick={()=>setSelectedBossId(row.config.id)}>{row===selected?'▸ ':''}{row.config.name}{row.custom_cost?' · 自填':''}</button></td>
              <td className="p-2">{row.cost_verified?money(row.ticketCost):'待补票价'}</td>
              <td className="p-2">{money(row.expectedGross)}</td>
              {[row.median_hourly,row.hourlyProfit].map((amount,index)=><td key={index} className={'p-2 '+(!row.cost_verified?'':amount<0?'text-red-400':'text-emerald-300')}>{row.cost_verified?money(amount):'—'}</td>)}
              <td className="p-2">{row.cost_verified?row.simLossProbPct+'%':'—'}</td>
              <td className="p-2">{row.expectedGross?row.jackpotSharePct.toFixed(0)+'%':'—'}</td>
              <td className="p-2">{row.dropBreakdown.filter(drop=>drop.fromMarket).length}/{row.dropBreakdown.length}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <p className="text-xs leading-5 text-slate-400">中位时薪按每组 {simRuns} 次的模拟净利中位数折算。保本票价为每次可承担的总成本。缺票价的首领排在末尾。各档位与掉落池为可调整的模拟假设。</p>
      </section>
      <section className="rounded-xl border border-slate-700 bg-slate-900 p-4 space-y-3">
        <h2 className="font-semibold">{selected.config.name} · T{difficulty} 决策</h2>
        <div className="grid gap-4 md:grid-cols-3 text-sm">
          <label>每次总成本（EX）
            <input type="number" min="0" step="any" value={scenario.total_cost??''} onChange={event=>adjust_scenario({total_cost:event.target.value===''?undefined:Math.max(0,Number(event.target.value))})} placeholder={missing_tickets.length?'缺门票报价，请补全':'自动 · '+selected.ticketCost.toFixed(2)+' EX'} className="mt-1 block w-full rounded bg-slate-800 p-2"/>
          </label>
          <label>通关率 · {Math.round(selected.clear_rate*100)}%
            <input type="range" min="0" max="100" step="1" value={Math.round(selected.clear_rate*100)} onChange={event=>adjust_scenario({clear_pct:Number(event.target.value)})} className="mt-3 block w-full accent-amber-300"/>
          </label>
          <label>实际卖价占估价 · {Math.round(selected.sale_rate*100)}%
            <input type="range" min="0" max="100" step="1" value={Math.round(selected.sale_rate*100)} onChange={event=>adjust_scenario({sale_pct:Number(event.target.value)})} className="mt-3 block w-full accent-amber-300"/>
          </label>
        </div>
        <div role="status" className="text-sm leading-6">
          <strong className={selected.cost_verified&&selected.expectedNet>=0?'text-emerald-300':'text-amber-300'}>{decision}</strong>
          <p>保本总成本 {money(selected.expectedGross)} · 不计大货可承受 {money(Math.max(0,selected.floorNet+selected.ticketCost))}
          {selected.cost_verified&&' · 保本通关率 '+(selected.ticketCost===0?'0%':selected.break_even_clear==null||selected.break_even_clear>1?'满通关仍无法回本':(100*selected.break_even_clear).toFixed(1)+'%')}</p>
          {driver&&<p>最大收益来源 · {driver.itemName}，每次期望贡献 {money(driver.expectedValue)}（{(driver.expectedValue/selected.expectedGross*100).toFixed(1)}%）</p>}
        </div>
        {driver&&selected.cost_verified&&<p className="text-xs text-slate-300">
          若 {driver.itemName} 卖价下跌 20%，单次期望净利将变为 {money(selected.expectedNet-0.2*driver.expectedValue)}。
        </p>}
        {selected.config.id==='xesht'&&<p className="text-xs text-amber-200">按直接进入扭曲领域的 Breachlord Sac 计费。自行获取时，可手填整趟成本。</p>}
        <details className="text-xs text-slate-300 leading-6">
          <summary className="cursor-pointer">报价与假设 · {missing_drops.length} 项缺价掉落 · {missing_tickets.length} 项缺价门票</summary>
          {missing_tickets.length>0&&<p>缺价门票 · {missing_tickets.map(row=>row.itemName).join('、')}</p>}
          {missing_drops.length>0&&<p>缺价掉落 · {missing_drops.map(row=>row.itemName).join('、')}</p>}
          <p>失败消耗全部门票、无产出，用时与成功相同。卖价比例只作用于掉落物。手填总成本覆盖门票溢价，清空后恢复行情。以上三项按首领和档位保存。</p>
          <p>{valuationMode==='api_floor'?'缺价掉落与预设杂项收入不计入收益。':'期望模式含预设杂项、缺价估值和未鉴定溢价。'}掉率按通关后计算。</p>
          {selected.config.id==='xesht'&&<a className="underline" target="_blank" rel="noreferrer" href="https://poe2db.tw/us/Keepers_of_the_Flame">扭曲领域入场物 · Breachlord Sac</a>}
        </details>
      </section>

      {/* Selected Boss Primary 4-Column KPI Strip */}
      <div className="rounded-lg border border-[#252A36] bg-[#13161C] p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#1E232E]">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-lg font-semibold text-[#E6EAF2]">
                {selected.config.name}
              </h2>
              <span className="text-xs text-[#8F9AB0]">
                {selected.config.enName} · {selected.config.mechanicTag} ·{' '}
                <span className="text-[#E4C07A]">{tierLabels[difficulty]}</span>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3 mt-1.5 text-xs text-[#8F9AB0]">
              <span>
                门票：
                {selected.ticketBreakdown.map((t, i) => (
                  <span key={t.itemName} className="font-mono tabular-nums text-[#CBD3E1]">
                    {i > 0 ? ' + ' : ''}
                    {t.qty > 1 ? `${t.qty}× ` : ''}
                    {t.itemName} ({t.fromMarket?money(t.total)+' · '+formatPriceSource(t.priceSource):'缺价'})
                  </span>
                ))}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <label className="text-[#8F9AB0]">基础耗时(分/把)</label>
            <input
              type="number"
              min="0.5"
              step="0.5"
              value={selected.config.avgMinutesPerRun}
              onChange={(e) =>
                handleUpdateRunTime(selected.config.id, Number(e.target.value) || 1)
              }
              className="w-16 px-2 py-1 text-right font-mono tabular-nums bg-[#0C0E12] border border-[#2A3040] rounded text-[#E6EAF2] focus:outline-none focus:border-[#C89B53]"
            />
            <span className="text-[#6F7B91] font-mono tabular-nums">
              T{difficulty} 模型约 {selected.effectiveMinutesPerRun.toFixed(1)}m ({selected.runsPerHour.toFixed(1)} 把/h)
            </span>
          </div>
        </div>

        {!selected.cost_verified&&<p className="text-amber-300 text-sm">缺少门票行情，暂停净利和风险测算。请在上方补全总成本。</p>}
        {selected.cost_verified&&<div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="border-r-0 lg:border-r border-[#1E232E] pr-2">
            <div className="text-xs text-[#8F9AB0]">单把均值净利（含稀有大货）</div>
            <div
              className={`text-2xl font-mono font-semibold tabular-nums mt-1 ${
                selected.isNegativeEv ? 'text-[#F87171]' : 'text-[#4ADE80]'
              }`}
            >
              {selected.expectedNet >= 0 ? '+' : ''}
              {money(selected.expectedNet)}
            </div>
            <div className="text-xs text-[#7D889E] font-mono tabular-nums mt-1">
              毛产出 {money(selected.expectedGross)} · ROI{' '}
              {!selected.ticketCost?'—':selected.roiPct >= 0 ? `+${selected.roiPct.toFixed(1)}%` : `${selected.roiPct.toFixed(1)}%`}
            </div>
          </div>

          <div className="border-r-0 lg:border-r border-[#1E232E] pr-2">
            <div className="text-xs text-[#8F9AB0]">剔除大货后的期望净利</div>
            <div
              className={`text-2xl font-mono font-semibold tabular-nums mt-1 ${
                selected.floorNet >= 0 ? 'text-[#4ADE80]' : 'text-[#F59E0B]'
              }`}
            >
              {selected.floorNet >= 0 ? '+' : ''}
              {money(selected.floorNet)}
            </div>
            <div className="text-xs text-[#7D889E] font-mono tabular-nums mt-1">
              大货贡献占比 {selected.jackpotSharePct.toFixed(0)}% · 常规产出 {money(selected.baseDropValue)}
            </div>
          </div>

          <div className="border-r-0 lg:border-r border-[#1E232E] pr-2">
            <div className="text-xs text-[#8F9AB0]">干涸期风险（单把大货率 {selected.jackpotHitProbPct.toFixed(2)}%）</div>
            <div className="text-2xl font-mono font-semibold tabular-nums text-[#E4C07A] mt-1">
              {selected.runsFor90PctJackpot==null?'当前模型无大货':selected.runsFor90PctJackpot+' 把达到 90%'}
            </div>
            <div className="text-xs text-[#7D889E] font-mono tabular-nums mt-1">
              按独立击杀计算至少一次命中 · 刷 {simRuns} 把零大货率 {selected.dryStreakProbPct.toFixed(1)}%
            </div>
          </div>

          <div>
            <div className="text-xs text-[#8F9AB0]">理论时薪 & {simRuns} 把亏损率</div>
            <div
              className={`text-2xl font-mono font-semibold tabular-nums mt-1 ${
                selected.hourlyProfit >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'
              }`}
            >
              {selected.hourlyProfit >= 0 ? '+' : ''}
              {money(selected.hourlyProfit)}/h
            </div>
            <div className="text-xs text-[#7D889E] font-mono tabular-nums mt-1">
              连刷 {simRuns} 把中位 {selected.simP50Net >= 0 ? '+' : ''}
              {money(selected.simP50Net)} · 亏损率 {selected.simLossProbPct}%
            </div>
          </div>
        </div>}

        {/* Sub-View Navigation Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#1E232E]">
          <div className="flex flex-wrap items-center gap-1 p-0.5 bg-[#0C0E12] border border-[#252A36] rounded-md">
            {(
              [
                { id: 'drops', label: '掉落池与价格校准' },
                { id: 'simulation', label: `风险模拟 (${simRuns}把)` },
                { id: 'gamble', label: '未鉴定 vs 鉴定' },
                { id: 'runs', label: `实战记账复盘 (${selectedBossRuns.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setDetailView(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  detailView === tab.id
                    ? 'bg-[#252B3B] text-[#E4C07A]'
                    : 'text-[#8F9AB0] hover:text-[#E6EAF2]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 text-xs text-[#8F9AB0]">
            <span>模拟把数</span>
            {[10, 25, 50, 100].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setSimRuns(n)}
                className={`px-2 py-1 font-mono rounded border transition-colors ${
                  simRuns === n
                    ? 'border-[#C89B53] text-[#E4C07A] bg-[#C89B53]/10'
                    : 'border-[#252A36] text-[#8F9AB0] hover:text-[#E6EAF2]'
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        {/* =============================================================== */}
        {/* SUB-VIEW 1: Tiered Drop Pool + Provenance + Inline Calibration  */}
        {/* =============================================================== */}
        {detailView === 'drops' && (
          <div className="space-y-4">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#1E232E] text-[11px] text-[#7D889E] font-medium">
                    <th className="py-2.5 pr-3">掉落物品</th>
                    <th className="py-2.5 px-3">池类型 / 来源可信度</th>
                    <th className="py-2.5 px-3 text-right">基础权重 / 概率</th>
                    <th className="py-2.5 px-3 text-right">T{difficulty} 通关后概率 / 个人命中率</th>
                    <th className="py-2.5 px-3 text-right">计入估价 (原始API)</th>
                    <th className="py-2.5 px-3 text-right">每次入场期望贡献</th>
                    <th className="py-2.5 pl-3 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1A1F29] text-xs">
                  {selected.dropBreakdown.map((d) => {
                    const isEditing = editingPriceItem === d.itemName;
                    return (
                      <tr key={d.itemName} className="hover:bg-[#171B24] transition-colors">
                        <td className="py-3 pr-3">
                          <div className="font-medium text-[#E6EAF2] flex items-center gap-1.5">
                            <span>{d.itemName}</span>
                            {d.isJackpot && (
                              <span className="text-[11px] font-normal text-[#E4C07A]">· 大货</span>
                            )}
                          </div>
                          {d.zhLabel && (
                            <div className="text-[11px] text-[#7D889E] mt-0.5">{d.zhLabel}</div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-[11px] text-[#8F9AB0]">
                          <div>{d.corrupted_reference?'腐化报价 · ':''}{d.poolType === 'exclusive' ? '互斥专属池' : '独立额外池'}</div>
                          <div className="mt-0.5 flex items-center gap-1.5">
                            <span
                              className={
                                d.fromMarket
                                  ? d.confidence === 'high'
                                    ? 'text-[#4ADE80]'
                                    : d.confidence === 'low'
                                      ? 'text-[#F59E0B]'
                                      : 'text-[#CBD3E1]'
                                  : 'text-[#F59E0B]'
                              }
                            >
                              {formatPriceSource(d.priceSource)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{PRICE_CONFIDENCE_LABELS[d.confidence]}</span>
                            {d.divergencePct !== null && d.divergencePct >= 18 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-[#F59E0B]">分歧 {d.divergencePct}%</span>
                              </>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.5"
                            value={d.rawWeightOrPct}
                            onChange={(e) =>
                              handleUpdateDrop(selected.config.id, d.itemName, {
                                dropRatePct: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            aria-label={`${d.itemName} 权重`}
                            className="w-16 px-2 py-1 text-right font-mono tabular-nums bg-[#0C0E12] border border-[#2A3040] rounded text-[#E6EAF2] focus:outline-none focus:border-[#C89B53]"
                          />
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#CBD3E1]">
                          模型 {d.effectiveProbPct>0&&d.effectiveProbPct<0.01?'<0.01':d.effectiveProbPct.toFixed(2)}%
                          <div className="text-xs text-slate-300">{drop_observation(selectedBossRuns,d.itemName)}</div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">
                          {isEditing ? (
                            <div className="inline-flex items-center gap-1">
                              <input
                                type="number"
                                min="0.01"
                                step="any"
                                value={editingPriceVal}
                                onChange={(e) => setEditingPriceVal(e.target.value)}
                                className="w-20 px-1.5 py-1 text-right bg-[#0C0E12] border border-[#C89B53] rounded text-[#E6EAF2]"
                              />
                              <button
                                type="button"
                                disabled={savingPrice}
                                onClick={() => handleSaveInlinePrice(d.itemName, 'unique')}
                                className="p-1 text-[#4ADE80] hover:text-[#86EFAC]"
                                title="保存价格"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div>
                              <div className="text-[#E6EAF2] font-semibold">
                                {money(d.effectivePrice)}
                              </div>
                              {d.valuationBasis !== 'live_market' && d.valuationNote ? (
                                <div
                                  className={`text-[10px] font-sans mt-0.5 ${
                                    d.valuationBasis === 'manual_calibrated'
                                      ? 'text-[#4ADE80]'
                                      : d.valuationBasis === 'unid_floor_corrected' ||
                                          d.valuationBasis === 'thin_liquidity_damped'
                                        ? 'text-[#F59E0B]'
                                        : 'text-[#8F9AB0]'
                                  }`}
                                >
                                  {d.fromMarket &&
                                  d.valuationBasis !== 'manual_calibrated' &&
                                  Math.abs(d.marketPrice - d.effectivePrice) > 0.01
                                    ? `API ${money(d.marketPrice)} · ${d.valuationNote}`
                                    : d.valuationNote}
                                </div>
                              ) : null}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-[#4ADE80]">
                          {money(d.expectedValue)}
                        </td>
                        <td className="py-3 pl-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingPriceItem(d.itemName);
                                setEditingPriceVal(
                                  d.effectivePrice.toFixed(baseCurrency === 'divine' ? 2 : 1)
                                );
                              }}
                              className="text-[#8F9AB0] hover:text-[#E4C07A]"
                              title="手动校准实价（保存后以手动价为准）"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <a
                              href={buildTrade2SearchUrl(league, {
                                term: d.itemName,
                                rarity: d.quote_category==='unique'?'unique':undefined,
                                corrupted:d.corrupted_reference||undefined,
                                unidentified: valuationMode==='expected_unid'&&d.isVariableRoll&&!d.corrupted_reference?true:undefined,
                              })}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[#8F9AB0] hover:text-[#E4C07A]"
                              title="在 Trade2 核对同类挂单"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                            {d.gamblePresetId && (
                              <button
                                type="button"
                                onClick={() => {
                                  setGamblePresetId(d.gamblePresetId);
                                  setDetailView('gamble');
                                }}
                                className="text-[11px] text-[#E4C07A] hover:underline"
                              >
                                赌Roll对比
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {selected.lockedDrops.length > 0 && (
              <div className="px-4 py-3 rounded-md border border-[#252A36] bg-[#0F1218] text-xs text-[#8F9AB0]">
                更高难度解锁的稀有掉落：
                {selected.lockedDrops.map((ld, idx) => (
                  <span key={ld.itemName} className="text-[#CBD3E1]">
                    {idx > 0 ? '、' : ' '}
                    {ld.itemName} (需 T{ld.minDifficulty}+)
                  </span>
                ))}
                ，切换上方难度至 T4 可纳入完整大货期望。
              </div>
            )}
          </div>
        )}

        {/* =============================================================== */}
        {/* SUB-VIEW 2: Multi-Run Monte Carlo Distribution & Roster Compare */}
        {/* =============================================================== */}
        {detailView==='simulation'&&!selected.cost_verified&&<p className="text-amber-300">请先填写每次总成本，再查看风险分布。</p>}
        {detailView === 'simulation' && selected.cost_verified && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#E6EAF2]">
                  连刷 {simRuns} 把 {selected.config.name} (T{difficulty}) 净收益分布（1,500 次蒙特卡洛模拟）
                </h3>
                <span className="text-xs font-mono tabular-nums text-[#8F9AB0]">
                  总门票预算 {money(selected.ticketCost * simRuns)}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
                <div className="p-3 rounded-md border border-[#1E232E] bg-[#0F1218]">
                  <div className="text-[#7D889E] font-sans">P10 偏低结果</div>
                  <div className={`text-base font-semibold mt-1 ${selected.simP10Net >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'}`}>
                    {selected.simP10Net >= 0 ? '+' : ''}
                    {money(selected.simP10Net)}
                  </div>
                </div>
                <div className="p-3 rounded-md border border-[#1E232E] bg-[#0F1218]">
                  <div className="text-[#7D889E] font-sans">P50 中位净利</div>
                  <div className={`text-base font-semibold mt-1 ${selected.simP50Net >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'}`}>
                    {selected.simP50Net >= 0 ? '+' : ''}
                    {money(selected.simP50Net)}
                  </div>
                </div>
                <div className="p-3 rounded-md border border-[#1E232E] bg-[#0F1218]">
                  <div className="text-[#7D889E] font-sans">P90 偏高结果</div>
                  <div className={selected.simP90Net<0?"text-red-400":"text-emerald-300"}>
                    {selected.simP90Net >= 0 ? '+' : ''}
                    {money(selected.simP90Net)}
                  </div>
                </div>
                <div className="p-3 rounded-md border border-[#1E232E] bg-[#0F1218]">
                  <div className="text-[#7D889E] font-sans">{simRuns} 把亏损概率</div>
                  <div className={`text-base font-semibold mt-1 ${selected.simLossProbPct > 45 ? 'text-[#F87171]' : 'text-[#E4C07A]'}`}>
                    {selected.simLossProbPct.toFixed(1)}%
                  </div>
                </div>
              </div>

              <div className="h-64 w-full pt-2">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={selected.simHistogram} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke="#1E232E" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: '#7D889E', fontSize: 11 }}
                      axisLine={{ stroke: '#252A36' }}
                      tickLine={false}
                    />
                    <YAxis
                      unit="%"
                      tick={{ fill: '#7D889E', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0C0E12',
                        border: '1px solid #2A3040',
                        borderRadius: '6px',
                        fontSize: '12px',
                      }}
                      formatter={(val: unknown) => [`${val ?? 0}% 试验落入此区间`, '出现频率']}
                      labelFormatter={(lbl) => `净利区间中值: ${lbl} ${UNIT_LABELS[baseCurrency].short}`}
                    />

                    <Bar dataKey="countPct" radius={[3, 3, 0, 0]}>
                      {selected.simHistogram.map((bucket, idx) => (
                        <Cell
                          key={idx}
                          fill={bucket.isLoss ? '#EF4444' : '#22C55E'}
                          fillOpacity={0.82}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-5 space-y-3">
              <h3 className="text-sm font-semibold text-[#E6EAF2]">
                已确认门票的 T{difficulty} 时薪与成本对比 ({UNIT_LABELS[baseCurrency].short})
              </h3>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={comparisonChartData}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 16, bottom: 4 }}
                  >
                    <CartesianGrid stroke="#1E232E" strokeDasharray="3 3" horizontal={false} />
                    <XAxis
                      type="number"
                      tick={{ fill: '#7D889E', fontSize: 11 }}
                      axisLine={{ stroke: '#252A36' }}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={86}
                      tick={{ fill: '#CBD3E1', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0C0E12',
                        border: '1px solid #2A3040',
                        borderRadius: '6px',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="时薪净利" fill="#C89B53" radius={[0, 3, 3, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}

        {/* =============================================================== */}
        {/* SUB-VIEW 3: Unidentified vs Identified Gamble EV Calculator     */}
        {/* =============================================================== */}
        {detailView === 'gamble' && (
          <UnidGamblePanel
            league={league}
            items={items}
            rates={rates}
            baseCurrency={baseCurrency}
            initialPresetId={gamblePresetId}
          />
        )}

        {/* =============================================================== */}
        {/* SUB-VIEW 4: Actual Boss Run Logger vs Theoretical EV Review     */}
        {/* =============================================================== */}
        {detailView === 'runs' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left: Quick Kill Entry Form */}
            <div className="lg:col-span-5 rounded-md border border-[#1E232E] bg-[#0F1218] p-4 space-y-3.5">
              <div className="text-sm font-semibold text-[#E6EAF2]">
                记录本次击杀 · {selected.config.name} (T{difficulty})
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-[#8F9AB0] mb-1">
                    实际门票花费{missing_tickets.length?' · 需填写':''} ({UNIT_LABELS[baseCurrency].short})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={runTicketInput}
                    onChange={(e) => setRunTicketInput(e.target.value)}
                    className="w-full px-2.5 py-1.5 font-mono tabular-nums bg-[#0C0E12] border border-[#2A3040] rounded text-[#E6EAF2]"
                  />
                </div>
                <div>
                  <label className="block text-[#8F9AB0] mb-1">实际耗时 (分钟)</label>
                  <input
                    type="number"
                    min="0.5"
                    step="0.5"
                    value={runDurationInput}
                    onChange={(e) => setRunDurationInput(e.target.value)}
                    className="w-full px-2.5 py-1.5 font-mono tabular-nums bg-[#0C0E12] border border-[#2A3040] rounded text-[#E6EAF2]"
                  />
                </div>
              </div>

              <div>
                <div className="text-xs text-[#8F9AB0] mb-1.5">点选本次掉落，按当前模式估值。填写实收后以实收为准。</div>
                <div className="flex flex-wrap gap-1.5">
                  {selected.dropBreakdown.map((d) => {
                    const count = runDropsSelected[d.itemName] ?? 0;
                    return (
                      <button
                        key={d.itemName}
                        type="button"
                        onClick={() =>
                          setRunDropsSelected((prev) => ({
                            ...prev,
                            [d.itemName]: (prev[d.itemName] ?? 0) > 0 ? 0 : 1,
                          }))
                        }
                        className={`px-2.5 py-1 text-xs rounded border transition-colors ${
                          count > 0
                            ? 'border-[#22C55E] bg-[#22C55E]/15 text-[#86EFAC]'
                            : 'border-[#252A36] bg-[#13161C] text-[#9AA5B8] hover:text-[#E6EAF2]'
                        }`}
                      >
                        {d.itemName} ({!d.fromMarket&&valuationMode==='api_floor'?'缺价 · 不计收益':money(d.effectivePrice)})
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-[#8F9AB0] mb-1">
                    估值模式 · 额外通货 ({UNIT_LABELS[baseCurrency].short})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={runExtraReturn}
                    onChange={(e) => setRunExtraReturn(e.target.value)}
                    placeholder="留空按 0，不补模型收益"
                    className="w-full px-2.5 py-1.5 font-mono tabular-nums bg-[#0C0E12] border border-[#2A3040] rounded text-[#E6EAF2] placeholder:text-[#5B657A]"
                  />
                </div>
                <div><label>本把实际总收入（{UNIT_LABELS[baseCurrency].short}，含全部掉落，未扣成本）
                  <input type="number" min="0" step="any" value={receipt} onChange={event=>set_receipt(event.target.value)} placeholder="留空仅估值，填 0 表示零收入" className="w-full p-2 bg-slate-900 rounded"/></label>
              <label className="flex items-start gap-2 text-sm text-slate-300">
                <input type="checkbox" checked={loot_checked} onChange={event=>set_loot_checked(event.target.checked)}/>
                本场掉落已完整记录，计入个人掉率（无掉落也勾选）
              </label>
                  <p>填入后覆盖掉落估值和额外通货。请核对预填的门票与耗时，每次击杀均需记录。</p></div>
                <div>
                  <label className="block text-[#8F9AB0] mb-1">备注（可选）</label>
                  <input
                    type="text"
                    value={runNotes}
                    onChange={(e) => setRunNotes(e.target.value)}
                    placeholder="如：78% Ingenuity"
                    className="w-full px-2.5 py-1.5 bg-[#0C0E12] border border-[#2A3040] rounded text-[#E6EAF2] placeholder:text-[#5B657A]"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={handleLogBossRun}
                disabled={submittingRun}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-md bg-[#C89B53] text-[#0C0E12] hover:bg-[#D9AF6B] disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                {submittingRun ? '保存到本浏览器…' : '记录本次击杀并更新复盘'}
              </button>
            </div>

            {/* Right: Actual vs Theoretical Comparison + History */}
            <div className="lg:col-span-7 space-y-4">
              <div className="p-3 bg-slate-900 rounded text-sm">
                <strong>T{difficulty} · 实收复盘</strong>
                <p>{settled?settled.count+' 把 · 净收益 '+money(settled.net)+' · '+money(settled.hourly)+'/h · 平均保本门票 '+money(settled.break_even)+'':'暂无实收记录。估值与旧记录不计入实收。'}</p>
                <p>下方为全部记录（含估值），按录入时价格统计。旧版可能自动补入常规产出。</p>
              </div>
              {actualStats ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
                  <div className="p-3 rounded-md border border-[#1E232E] bg-[#0F1218]">
                    <div className="text-[#7D889E] font-sans">已记把数</div>
                    <div className="text-lg font-semibold text-[#E6EAF2] mt-1">
                      {actualStats.totalRuns} 把
                    </div>
                  </div>
                  <div className="p-3 rounded-md border border-[#1E232E] bg-[#0F1218]">
                    <div className="text-[#7D889E] font-sans">记录净额（含估值）</div>
                    <div
                      className={`text-lg font-semibold mt-1 ${
                        actualStats.totalNetBase >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'
                      }`}
                    >
                      {actualStats.totalNetBase >= 0 ? '+' : ''}
                      {money(actualStats.totalNetBase)}
                    </div>
                  </div>
                  <div className="p-3 rounded-md border border-[#1E232E] bg-[#0F1218]">
                    <div className="text-[#7D889E] font-sans">理论累计期望</div>
                    <div className="text-lg font-semibold text-[#CBD3E1] mt-1">
                      {actualStats.theoreticalCumulativeNet >= 0 ? '+' : ''}
                      {money(actualStats.theoreticalCumulativeNet)}
                    </div>
                  </div>
                  <div className="p-3 rounded-md border border-[#1E232E] bg-[#0F1218]">
                    <div className="text-[#7D889E] font-sans">全记录与当前模型差额</div>
                    <div
                      className={`text-lg font-semibold mt-1 ${
                        actualStats.luckDelta >= 0 ? 'text-[#4ADE80]' : 'text-[#F59E0B]'
                      }`}
                    >
                      {actualStats.luckDelta >= 0 ? '+' : ''}
                      {money(actualStats.luckDelta)}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-md border border-[#1E232E] bg-[#0F1218] text-xs text-[#8F9AB0]">
                  尚无 {selected.config.name} 的实战击杀记录。在左侧录入首把掉落后，将自动对照当前 T{difficulty} 理论期望计算记录时薪与模型差额。
                </div>
              )}

              {selectedBossRuns.length > 0 && (
                <div className="overflow-x-auto max-h-64 overflow-y-auto border border-[#1E232E] rounded-md">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[#1E232E] bg-[#0F1218] text-[11px] text-[#7D889E]">
                        <th className="py-2 px-3">时间 / 难度</th>
                        <th className="py-2 px-3">掉落记录</th>
                        <th className="py-2 px-3 text-right">净收益</th>
                        <th className="py-2 px-3 text-right">操作</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1A1F29]">
                      {selectedBossRuns.map((r) => {
                        const netBase = convertPrice(
                          r.gross_return_ex - r.ticket_cost_ex,
                          'exalted',
                          baseCurrency,
                          rates
                        );
                        return (
                          <tr key={r.id} className="hover:bg-[#171B24]">
                            <td className="py-2.5 px-3 font-mono tabular-nums text-[#8F9AB0] whitespace-nowrap">
                              {r.basis==='settled'?'实收':r.basis==='estimate'?'估值':'旧记录'} · T{r.difficulty} · {r.recorded_at.slice(5, 16).replace('T', ' ')}
                            </td>
                            <td className="py-2.5 px-3 text-[#CBD3E1]">
                              {r.drops.length > 0
                                ? r.drops.map((d) => `${d.itemName}×${d.qty}`).join(', ')
                                : r.loot_checked?'确认空场':'未记录掉落'}
                              {r.loot_checked?' · 已计掉率':' · 未计掉率'}{r.notes ? <span className="text-[#7D889E]"> · {r.notes}</span> : null}
                            </td>
                            <td
                              className={`py-2.5 px-3 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                                netBase >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'
                              }`}
                            >
                              {netBase >= 0 ? '+' : ''}
                              {money(netBase)}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <button
                                type="button"
                                onClick={() => handleDeleteBossRun(r.id)}
                                className="text-[#6F7B91] hover:text-[#F87171]"
                                title="删除该记录"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
      </>}
    </div>
  );
}