import { useEffect, useMemo, useState } from 'react';
import { Bell, ExternalLink, Pencil, Plus, Search, Send, Settings2, Trash2, Volume2, X } from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  createAlert,
  deleteAlert,
  fetchItemHistory,alert_market,
  fetchSettings,
  saveSettings,
  testWebhook,
  updateAlert,
} from '../lib/api';
import {chart_points} from '../lib/market_checks.mjs'
import {
  buildTrade2SearchUrl,
  playAlertChime,
  sendBrowserAlertNotification,
} from '../lib/poe2Tools';
import {
  CATEGORY_LABELS,
  convertPrice,
  formatCurrency,
  formatPriceSource,
  formatSignedPercent,
  normalizeConfidence,
  PRICE_CONFIDENCE_LABELS,
  UNIT_LABELS,
} from '../shared/types';
import type {
  AlertCondition,
  AutomationSettings,
  CurrencyRates,
  CurrencyUnit,
  ItemCategory,
  MarketItem,
  PriceAlert,
  PriceSnapshot,
} from '../shared/types';

interface MarketSpikeAlertsProps {
  league: string;
  leagues: string[];
  items: MarketItem[];
  alerts: PriceAlert[];
  rates: CurrencyRates;
  baseCurrency: CurrencyUnit;
  token: string;
  initialFocusItem?: string;
  onAlertsChanged: () => Promise<void>;
  onSettingsChanged?: (settings: AutomationSettings) => void;
  onLoadMock: () => void;
  loading: boolean;
}

export function MarketSpikeAlerts({
  league,
  leagues,
  items,
  alerts,
  rates,
  baseCurrency,
  token,
  initialFocusItem,
  onAlertsChanged,
  onSettingsChanged,
  onLoadMock,
  loading,
}: MarketSpikeAlertsProps) {
  const [book,set_book]=useState(null)
  const [history_source,set_history_source]=useState('')
  const [liquid_only,set_liquid_only]=useState(false)
  const market_rows=book?.items===items?book.rows:items
  const cloud_time=market_rows[0]?.cloud_stamp
  const weak=item=>(item.listing?!(item.sample_count>=5):!(item.volume_primary>=10))||item.weak_periods?.includes(windowKey)
  useEffect(()=>{
    const controller=new AbortController()
    alert_market(items,league,AbortSignal.any([controller.signal,AbortSignal.timeout(12000)])).then(rows=>{
     if(!controller.signal.aborted)set_book({items,rows})
    })
    return ()=>controller.abort()
  },[items,league])
  const [windowKey, setWindowKey] = useState<'1h' | '4h' | '24h'>('24h');
  const [direction, setDirection] = useState<'all' | 'up' | 'down'>('all');
  const [minAbsPct, setMinAbsPct] = useState<number>(0);
  const [minSamples, setMinSamples] = useState<number>(0);
  const [categoryFilter, setCategoryFilter] = useState<'all' | ItemCategory>('all');
  const [searchQuery, setSearchQuery] = useState<string>(initialFocusItem ?? '');

  // Automation & Notification Settings State
  const [showAutomation, setShowAutomation] = useState(false);
  const [settings, setSettings] = useState<AutomationSettings>({
    autoSyncEnabled: false,
    autoSyncIntervalMinutes: 30,
    autoSyncLeague: 'Standard',
    browserNotifyEnabled: true,
    soundAlertEnabled: false,
    webhookEnabled: false,
    webhookUrl: '',
  });
  const [savingSettings, setSavingSettings] = useState(false);
  const [testingHook, setTestingHook] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState<string | null>(null);
  const [settingsErr, setSettingsErr] = useState<string | null>(null);

  useEffect(() => {
    fetchSettings()
      .then((res) => {
        setSettings(res.settings);
        onSettingsChanged?.(res.settings);
      })
      .catch(() => {
        // non-fatal
      });
  }, []);

  useEffect(() => {
    if (initialFocusItem) {
      setSearchQuery(initialFocusItem);
      setSelectedItemName(initialFocusItem);
    }
  }, [initialFocusItem]);

  const handleSaveAutomation = async () => {
    setSavingSettings(true);
    setSettingsErr(null);
    setSettingsMsg(null);
    try {
      const saved = await saveSettings(settings, token);
      setSettings(saved);
      onSettingsChanged?.(saved);
      setSettingsMsg('定时同步与通知配置已保存');
      setTimeout(() => setSettingsMsg(null), 2600);
    } catch (err) {
      setSettingsErr(err instanceof Error ? err.message : '保存设置失败');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleEnableBrowserNotify = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setSettingsErr('当前浏览器不支持桌面通知');
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      sendBrowserAlertNotification('PoE2 Market Atlas', '桌面价格预警通知已开启！');
      if (settings.soundAlertEnabled) playAlertChime();
      setSettingsMsg('浏览器桌面通知权限已授权');
    } else {
      setSettingsErr('浏览器桌面通知权限被拒绝，请在浏览器地址栏设置中开启');
    }
  };

  const handleTestWebhook = async () => {
    setTestingHook(true);
    setSettingsErr(null);
    setSettingsMsg(null);
    try {
      await testWebhook(settings.webhookUrl, token);
      setSettingsMsg('测试消息已推送至目标 Webhook');
    } catch (err) {
      setSettingsErr(err instanceof Error ? err.message : 'Webhook 测试失败');
    } finally {
      setTestingHook(false);
    }
  };

  // Selected item for snapshot chart
  const [selectedItemName, setSelectedItemName] = useState<string | null>(
    initialFocusItem ?? null
  );
  const [snapshots, setSnapshots] = useState<PriceSnapshot[]>([]);
  const [loadingHistory, setLoadingHistory] = useState<boolean>(false);

  // Alert Form State (Create / Edit)
  const [editingAlertId, setEditingAlertId] = useState<number | null>(null);
  const [alertItemName, setAlertItemName] = useState<string>('');
  const [alertCondition, setAlertCondition] = useState<AlertCondition>('below');
  const [alertTargetPrice, setAlertTargetPrice] = useState<string>('');
  const [alertUnit, setAlertUnit] = useState<CurrencyUnit>('divine');
  const [alertNotes, setAlertNotes] = useState<string>('');
  const [alertSaving, setAlertSaving] = useState<boolean>(false);
  const [alertError, setAlertError] = useState<string | null>(null);

  const getChangeForWindow = (item: MarketItem): number | null => {
    if (windowKey === '1h') return item.change_1h;
    if (windowKey === '4h') return item.change_4h;
    return item.change_24h;
  };

  const filteredItems = useMemo(() => {
    return market_rows
      .filter((item) => {
        if (liquid_only && weak(item)) return false;
        if (item.sample_count < minSamples) return false;
        if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
        if (searchQuery.trim()) {
          const q = searchQuery.trim().toLowerCase();
          if (!item.name.toLowerCase().includes(q)) return false;
        }
        const change = getChangeForWindow(item);
        if (minAbsPct > 0 && (change === null || Math.abs(change) < minAbsPct)) {
          return false;
        }
        if (direction === 'up' && (change === null || change <= 0)) return false;
        if (direction === 'down' && (change === null || change >= 0)) return false;
        return true;
      })
      .sort((a, b) => {
        const ca = getChangeForWindow(a) == null ? -1 : Math.abs(getChangeForWindow(a));
        const cb = getChangeForWindow(b) == null ? -1 : Math.abs(getChangeForWindow(b));
        return cb - ca;
      });
  }, [market_rows, liquid_only, windowKey, direction, minAbsPct, minSamples, categoryFilter, searchQuery]);

  const activeItem =
    filteredItems.find((i) => i.name.toLowerCase() === (selectedItemName ?? '').toLowerCase()) ??
    filteredItems[0] ??
    null;

  useEffect(() => {
    if (!activeItem) {
      setSnapshots([]);setLoadingHistory(false);set_history_source('');
      return;
    }
    let cancelled = false;
    setLoadingHistory(true);
    const controller=new AbortController()
    setSnapshots([]);set_history_source('')
    fetchItemHistory(league, activeItem, 48,AbortSignal.any([controller.signal,AbortSignal.timeout(14000)]))
      .then((data) => {
        if (!cancelled){setSnapshots(data.points);set_history_source(data.source)}
      })
      .catch(() => {
        if (!cancelled) setSnapshots([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingHistory(false);
      });
    return () => {
      cancelled = true;controller.abort();
    };
  }, [league, activeItem?.name,activeItem?.updated_at,activeItem?.history_id]);

  const chartData = useMemo(()=>chart_points(snapshots),[snapshots])

  const startCreateForItem = (item: MarketItem) => {
    setEditingAlertId(null);
    setAlertItemName(item.name);
    setAlertCondition('below');
    setAlertUnit(item.unit);
    setAlertTargetPrice(String(Number((item.avg_price * 0.88).toPrecision(5))));
    setAlertNotes('低于均价 12% 抄底预警');
    setAlertError(null);
  };

  const startEditAlert = (alert: PriceAlert) => {
    setEditingAlertId(alert.id);
    setAlertItemName(alert.item_name);
    setAlertCondition(alert.condition);
    setAlertTargetPrice(String(alert.target_price));
    setAlertUnit(alert.unit);
    setAlertNotes(alert.notes);
    setAlertError(null);
  };

  const resetAlertForm = () => {
    setEditingAlertId(null);
    setAlertItemName('');
    setAlertTargetPrice('');
    setAlertNotes('');
    setAlertError(null);
  };

  const handleSaveAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetNum = Number(alertTargetPrice);
    if (!alertItemName.trim()) {
      setAlertError('请填写监控物品名称');
      return;
    }
    if (!Number.isFinite(targetNum) || targetNum <= 0) {
      setAlertError('目标价必须大于 0');
      return;
    }

    setAlertSaving(true);
    setAlertError(null);
    try {
      if (editingAlertId !== null) {
        await updateAlert(
          editingAlertId,
          {
            item_name: alertItemName.trim(),
            league,
            condition: alertCondition,
            target_price: targetNum,
            unit: alertUnit,
            notes: alertNotes.trim(),
          },
          token
        );
      } else {
        await createAlert(
          {
            item_name: alertItemName.trim(),
            league,
            condition: alertCondition,
            target_price: targetNum,
            unit: alertUnit,
            notes: alertNotes.trim(),
          },
          token
        );
      }
      resetAlertForm();
      await onAlertsChanged();
    } catch (err) {
      setAlertError(err instanceof Error ? err.message : '保存失败');
    } finally {
      setAlertSaving(false);
    }
  };

  const handleToggleAlert = async (alert: PriceAlert) => {
    setAlertError(null);
    try {
      await updateAlert(alert.id, { enabled: !alert.enabled }, token);
      await onAlertsChanged();
    } catch (err) {
      setAlertError(err instanceof Error ? err.message : '更新状态失败');
    }
  };

  const handleDeleteAlert = async (id: number) => {
    setAlertError(null);
    try {
      await deleteAlert(id, token);
      if (editingAlertId === id) resetAlertForm();
      await onAlertsChanged();
    } catch (err) {
      setAlertError(err instanceof Error ? err.message : '删除失败');
    }
  };

  const triggeredCount = alerts.filter((a) => a.triggered).length;

  if (!loading && items.length === 0 && alerts.length === 0) {
    return (
      <div className="border border-[#252A36] bg-[#13161C] rounded-lg p-12 text-center">
        <h2 className="text-lg font-semibold text-[#E6EAF2]">当前联赛尚无快照与监控数据</h2>
        <p className="mt-2 text-sm text-[#8F9AB0] max-w-md mx-auto">
          暂无行情，检查赛季后重试。
        </p>
        <button
          type="button"
          onClick={onLoadMock}
          className="mt-6 px-5 py-2.5 text-sm font-semibold rounded-md bg-[#C89B53] text-[#0C0E12] hover:bg-[#D9AF6B] transition-colors"
        >
          重新获取行情
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="market-note">
       <div><strong>{cloud_time?'云端快照 · '+new Date(cloud_time).toLocaleString('zh-CN'):book?.items===items?'云端无可用记录 · 本机快照':'正在核对云端快照…'}</strong>
       <small>按各时点汇率折算 EX，缺少可比记录显示 —。挂单少于 5 条、成交额低于 10 个原计价单位或数据不全标为弱样本。提醒只使用市场价。</small></div>
       <label><input type="checkbox" checked={liquid_only} onChange={event=>set_liquid_only(event.target.checked)}/> 隐藏弱样本</label>
      </div>
      <div className="studio-verdict">
        <div><small>当前观察</small><strong>{activeItem?.name||'暂无报价'}</strong></div>
        <div><small>{windowKey} 符合筛选</small><strong>{filteredItems.length} 项</strong></div>
        <div><small>已触发 / 全部提醒</small><strong>{alerts.filter(row=>row.triggered).length} / {alerts.length}</strong></div>
        <button onClick={()=>document.getElementById('rule-list')?.scrollIntoView()}>管理提醒 ↓</button>
      </div>
      <div className="border border-[#252A36] bg-[#13161C] rounded-lg p-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            {/* Window selector */}
            <div className="flex items-center gap-1 p-1 bg-[#0C0E12] border border-[#252A36] rounded-md">
              {(['1h', '4h', '24h'] as const).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setWindowKey(w)}
                  className={`px-3 py-1 text-xs font-mono font-medium rounded transition-colors ${
                    windowKey === w
                      ? 'bg-[#212633] text-[#E4C07A]'
                      : 'text-[#8F9AB0] hover:text-[#E6EAF2]'
                  }`}
                >
                  {w} 异动
                </button>
              ))}
            </div>

            {/* Direction selector */}
            <div className="flex items-center gap-1 p-1 bg-[#0C0E12] border border-[#252A36] rounded-md">
              {(
                [
                  { id: 'all', label: '全部波动' },
                  { id: 'up', label: '飙升上涨' },
                  { id: 'down', label: '抄底回调' },
                ] as const
              ).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setDirection(d.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    direction === d.id
                      ? 'bg-[#212633] text-[#E6EAF2]'
                      : 'text-[#8F9AB0] hover:text-[#E6EAF2]'
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'all' | ItemCategory)}
              className="px-2.5 py-1.5 text-xs bg-[#0C0E12] border border-[#252A36] rounded-md text-[#CBD3E1] focus:outline-none focus:border-[#C89B53]"
            >
              <option value="all">全部分类</option>
              {(Object.keys(CATEGORY_LABELS) as ItemCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5 text-xs text-[#8F9AB0]">
              <span>涨跌幅 ≥</span>
              <input
                type="number"
                min={0}
                max={100}
                step={5}
                value={minAbsPct}
                onChange={(e) => setMinAbsPct(Math.max(0, Number(e.target.value) || 0))}
                className="w-14 px-2 py-1 text-xs font-mono tabular-nums bg-[#0C0E12] border border-[#252A36] rounded text-[#E6EAF2] text-right focus:outline-none focus:border-[#C89B53]"
              />
              <span>%</span>
            </label>

            <label className="flex items-center gap-1.5 text-xs text-[#8F9AB0]">
              <span>挂单数 ≥（通货无此值）</span>
              <input
                type="number"
                min={0}
                step={20}
                value={minSamples}
                onChange={(e) => setMinSamples(Math.max(0, Number(e.target.value) || 0))}
                className="w-16 px-2 py-1 text-xs font-mono tabular-nums bg-[#0C0E12] border border-[#252A36] rounded text-[#E6EAF2] text-right focus:outline-none focus:border-[#C89B53]"
              />
            </label>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#6F7B91] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜索物品..."
                className="w-44 pl-8 pr-2.5 py-1.5 text-xs bg-[#0C0E12] border border-[#252A36] rounded-md text-[#E6EAF2] placeholder:text-[#5B657A] focus:outline-none focus:border-[#C89B53]"
              />
            </div>

          </div>
        </div>
      </div>
      {/* Main Split: Spike Table (Left) + Snapshot Chart & Price Alerts Manager (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Spike Leaderboard */}
        <div className="lg:col-span-7 border border-[#252A36] bg-[#13161C] rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#252A36] flex items-center justify-between">
            <span className="text-sm font-semibold text-[#E6EAF2]">
              物价异动榜 ({filteredItems.length})
            </span>
            <span className="text-xs text-[#8F9AB0]">按 {windowKey} 绝对涨跌幅排序</span>
          </div>

          <div className="overflow-x-auto max-h-[640px] overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-[#101318] z-10">
                <tr className="border-b border-[#252A36] text-xs text-[#8F9AB0]">
                  <th className="py-3 px-4 font-medium">物品名称 / 分类</th>
                  <th className="py-3 px-3 font-medium text-right">当前均价</th>
                  <th className="py-3 px-2.5 font-medium text-right">1h</th>
                  <th className="py-3 px-2.5 font-medium text-right">4h</th>
                  <th className="py-3 px-2.5 font-medium text-right">24h</th>
                  <th className="py-3 px-3 font-medium text-right">挂单 / 成交额</th>
                  <th className="py-3 px-4 font-medium text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E232E] text-sm">
                {filteredItems.map((item) => {
                  const isSelected = activeItem?.id === item.id;
                  const priceBase = convertPrice(item.avg_price, item.unit, baseCurrency, rates);
                  const renderDelta = (val: number | null) => {
                    if (val === null) return <span className="text-[#5B657A]">—</span>;
                    const cls =
                      val >= 15
                        ? 'text-[#EAB308] font-semibold'
                        : val > 0
                          ? 'text-[#22C55E]'
                          : val <= -12
                            ? 'text-[#38BDF8] font-semibold'
                            : 'text-[#EF4444]';
                    return <span className={cls}>{formatSignedPercent(val)}</span>;
                  };

                  return (
                    <tr
                      key={item.id}
                      onClick={() => setSelectedItemName(item.name)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-[#1C212D]' : 'hover:bg-[#171B24]'
                      }`}
                    >
                      <td className="py-2.5 px-4">
                        <div className="text-xs font-medium text-[#E6EAF2]">{item.name}</div>
                        <div className="text-[11px] text-[#7A859C] flex flex-wrap items-center gap-x-1.5">
                          <span>{CATEGORY_LABELS[item.category]}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              item.price_source === 'dual_api' || item.price_source === 'trade2_live'
                                ? 'text-[#4ADE80]'
                                : item.price_source === 'poe2scout' || item.price_source === 'poe.ninja'
                                  ? 'text-[#9AA5B8]'
                                  : 'text-[#6F7B91]'
                            }
                          >
                            {formatPriceSource(item.price_source)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {PRICE_CONFIDENCE_LABELS[normalizeConfidence(item.confidence)]}
                          </span>
                          {item.source_divergence_pct !== null &&
                            item.source_divergence_pct !== undefined &&
                            item.source_divergence_pct >= 18 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-[#F59E0B] font-mono tabular-nums">
                                  分歧 {item.source_divergence_pct.toFixed(0)}%
                                </span>
                              </>
                            )}
                          {!weak(item) && !item.weak_periods?.includes("24h") && item.change_24h !== null && item.change_24h >= 15 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[#EAB308]">异动飙升</span>
                            </>
                          )}
                          {!weak(item) && !item.weak_periods?.includes("24h") && item.change_24h !== null && item.change_24h <= -12 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[#22C55E]">深度回调</span>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-[#E6EAF2] whitespace-nowrap">
                        {formatCurrency(priceBase, baseCurrency)}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-xs whitespace-nowrap">
                        {renderDelta(item.change_1h)}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-xs whitespace-nowrap">
                        {renderDelta(item.change_4h)}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-xs whitespace-nowrap">
                        {renderDelta(item.change_24h)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-[#8F9AB0]">
                        {item.listing?(item.sample_count||'—')+' 单':Number.isFinite(item.volume_ex)?Number(item.volume_ex.toPrecision(3))+' EX':'—'}
                        {weak(item)&&<small className="block text-amber-300">弱样本</small>}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedItemName(item.name);
                            startCreateForItem(item);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded border border-[#2E3545] text-[#CBD3E1] hover:border-[#C89B53] hover:text-[#E4C07A] transition-colors"
                        >
                          <Bell className="w-3 h-3" />
                          监控
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {filteredItems.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-sm text-[#8F9AB0]">
                      当前筛选条件下无匹配物品。
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Column: Snapshot History Chart + Alert Rules CRUD */}
        <div className="lg:col-span-5 space-y-6">
          {/* Price Snapshot Chart */}
          <div className="border border-[#252A36] bg-[#13161C] rounded-lg p-5">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-[#E6EAF2] truncate">
                  {activeItem ? `${activeItem.name} · 历史快照走势` : '历史快照走势'}
                </h3>
                {activeItem && (
                  <p className="text-xs text-[#8F9AB0] mt-0.5 font-mono tabular-nums">
                    {history_source&&<span className="block">{history_source} · {snapshots.length} 个采样点{chartData.length>snapshots.length?' · 断线处缺采':''}</span>}
                    当前均价 {formatCurrency(convertPrice(activeItem.avg_price, activeItem.unit, baseCurrency, rates), baseCurrency)} · 24h {formatSignedPercent(activeItem.change_24h)} · {formatPriceSource(activeItem.price_source)}
                  </p>
                )}
              </div>
              {activeItem && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <a
                    href={buildTrade2SearchUrl(league, activeItem.name)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded border border-[#2E3545] text-[#CBD3E1] hover:border-[#C89B53] hover:text-[#E4C07A] whitespace-nowrap"
                  >
                    Trade2
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <button
                    type="button"
                    onClick={() => startCreateForItem(activeItem)}
                    className="px-2.5 py-1 text-xs rounded bg-[#1D222E] border border-[#2E3545] text-[#E4C07A] hover:border-[#C89B53] whitespace-nowrap"
                  >
                    设为监控目标
                  </button>
                </div>
              )}
            </div>

            <div className="h-44 w-full">
              {loadingHistory ? (
                <div className="h-full flex items-center justify-center text-xs text-[#8F9AB0]">
                  正在读取历史快照...
                </div>
              ) : chartData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1E232E" />
                    <XAxis dataKey="time" type="number" domain={['dataMin','dataMax']} tickFormatter={value=>new Date(value).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})} stroke="#6F7B91" tick={{ fill: '#8F9AB0', fontSize: 11 }} />
                    <YAxis
                      stroke="#6F7B91"
                      tick={{ fill: '#8F9AB0', fontSize: 11 }}
                      domain={['auto', 'auto']}
                    />
                    <Tooltip labelFormatter={value=>new Date(Number(value)).toLocaleString('zh-CN')}
                      contentStyle={{
                        backgroundColor: '#101318',
                        borderColor: '#2E3545',
                        borderRadius: '6px',
                        fontSize: '12px',
                      }}
                      formatter={(val: unknown) => [
                        `${val} ${UNIT_LABELS[baseCurrency].short}`,
                        '快照价格',
                      ]}
                    />
                    <Line
                      type="linear" connectNulls={false}
                      dataKey="price"
                      stroke="#C89B53"
                      strokeWidth={2}
                      dot={{ r: 3, fill: '#C89B53' }}
                      activeDot={{ r: 5 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-[#7A859C]">
          暂无可比历史快照，等待下一次采集。
                </div>
              )}
            </div>
          </div>

          {/* Custom Price Alerts Panel */}
          <div className="border border-[#252A36] bg-[#13161C] rounded-lg p-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#252A36]">
              <div>
                <h3 className="text-sm font-semibold text-[#E6EAF2]">
                  <span id="rule-list">自定义价格监控规则 ({alerts.length})</span>
                </h3>
                <p className="text-xs text-[#8F9AB0] mt-0.5">
                  {triggeredCount > 0 ? (
                    <span className="text-[#22C55E] font-medium">
                      当前已触发 {triggeredCount} 条抄底/出货条件
                    </span>
                  ) : (
                    '实时比对最新市价，达成阈值自动高亮提醒'
                  )}
                </p>
              </div>
              {editingAlertId !== null && (
                <button
                  type="button"
                  onClick={resetAlertForm}
                  className="inline-flex items-center gap-1 text-xs text-[#8F9AB0] hover:text-[#E6EAF2]"
                >
                  <X className="w-3.5 h-3.5" />
                  取消编辑
                </button>
              )}
            </div>

            {/* Create / Edit Form */}
            <form onSubmit={handleSaveAlert} className="mt-4 space-y-3 pb-4 border-b border-[#1E232E]">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  list="atlas-alert-items-list"
                  value={alertItemName}
                  onChange={(e) => setAlertItemName(e.target.value)}
                  placeholder="物品名称 (如 Ingenuity Utility Belt)"
                  className="sm:col-span-6 px-2.5 py-1.5 text-xs bg-[#0C0E12] border border-[#252A36] rounded text-[#E6EAF2] placeholder:text-[#5B657A] focus:outline-none focus:border-[#C89B53]"
                />
                <datalist id="atlas-alert-items-list">
                  {items.map((it) => (
                    <option key={it.id} value={it.name} />
                  ))}
                </datalist>

                <select
                  value={alertCondition}
                  onChange={(e) => setAlertCondition(e.target.value as AlertCondition)}
                  className="sm:col-span-2 px-2 py-1.5 text-xs bg-[#0C0E12] border border-[#252A36] rounded text-[#E6EAF2] focus:outline-none focus:border-[#C89B53]"
                >
                  <option value="below">低于 ≤</option>
                  <option value="above">高于 ≥</option>
                </select>

                <input
                  type="number"
                  step="any"
                  min="0"
                  value={alertTargetPrice}
                  onChange={(e) => setAlertTargetPrice(e.target.value)}
                  placeholder="目标价"
                  className="sm:col-span-2 px-2 py-1.5 text-xs font-mono tabular-nums bg-[#0C0E12] border border-[#252A36] rounded text-[#E6EAF2] focus:outline-none focus:border-[#C89B53]"
                />

                <select
                  value={alertUnit}
                  onChange={(e) => setAlertUnit(e.target.value as CurrencyUnit)}
                  className="sm:col-span-2 px-2 py-1.5 text-xs bg-[#0C0E12] border border-[#252A36] rounded text-[#E6EAF2] focus:outline-none focus:border-[#C89B53]"
                >
                  <option value="divine">div</option>
                  <option value="exalted">ex</option>
                  <option value="chaos">c</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={alertNotes}
                  onChange={(e) => setAlertNotes(e.target.value)}
                  placeholder="备注（可选，例如抄底逻辑或目标 Roll 值）"
                  className="flex-1 px-2.5 py-1.5 text-xs bg-[#0C0E12] border border-[#252A36] rounded text-[#E6EAF2] placeholder:text-[#5B657A] focus:outline-none focus:border-[#C89B53]"
                />
                <button
                  type="submit"
                  disabled={alertSaving}
                  className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-semibold rounded bg-[#C89B53] text-[#0C0E12] hover:bg-[#D9AF6B] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {editingAlertId !== null ? '更新规则' : '添加预警'}
                </button>
              </div>

              {alertError && <p className="text-xs text-[#EF4444]">{alertError}</p>}
            </form>

            {/* Alerts List */}
            <div className="mt-3 space-y-2 max-h-72 overflow-y-auto">
              {alerts.map((alert) => {
                const liveInAlertUnit =
                  alert.current_price !== null && alert.current_unit !== null
                    ? convertPrice(alert.current_price, alert.current_unit, alert.unit, rates)
                    : null;

                return (
                  <div
                    key={alert.id}
                    className={`p-3 rounded-md border transition-colors ${
                      alert.triggered
                        ? 'border-[#22C55E]/50 bg-[#22C55E]/10'
                        : 'border-[#222733] bg-[#0F1218]'
                    } ${!alert.enabled ? 'opacity-55' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs font-semibold text-[#E6EAF2]">
                          <span className="truncate">{alert.item_name}</span>
                          {alert.triggered && (
                            <span className="text-[11px] font-semibold text-[#4ADE80] shrink-0">
                              已触发 · 达成条件
                            </span>
                          )}
                        </div>
                        <div className="mt-1 text-xs font-mono tabular-nums text-[#9AA5B8]">
                          目标: {alert.condition === 'below' ? '低于 ≤' : '高于 ≥'}{' '}
                          <span className="text-[#E4C07A]">
                            {formatCurrency(alert.target_price, alert.unit)}
                          </span>
                          <span className="mx-1.5 text-[#4B5568]">·</span>
                          现价:{' '}
                          {liveInAlertUnit !== null
                            ? formatCurrency(liveInAlertUnit, alert.unit)
                            : '暂无报价'}
                        </div>
                        {alert.notes && (
                          <div className="mt-1 text-[11px] text-[#7A859C]">{alert.notes}</div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleToggleAlert(alert)}
                          className="px-2 py-1 text-[11px] rounded border border-[#2E3545] text-[#CBD3E1] hover:border-[#C89B53]"
                        >
                          {alert.enabled ? '暂停' : '启用'}
                        </button>
                        <button
                          type="button"
                          onClick={() => startEditAlert(alert)}
                          title="编辑规则"
                          className="p-1.5 text-[#8F9AB0] hover:text-[#E4C07A]"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteAlert(alert.id)}
                          title="删除规则"
                          className="p-1.5 text-[#8F9AB0] hover:text-[#EF4444]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}

              {alerts.length === 0 && (
                <p className="py-6 text-center text-xs text-[#7A859C]">
                  暂无监控规则。点击左侧榜单的“监控”按钮或使用上方表单创建第一条价格预警。
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}