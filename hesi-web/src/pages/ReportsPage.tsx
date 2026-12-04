import React, { useEffect, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { reportsApi } from '../api/services';
import { MobileShell } from '../components/MobileShell';
import { TopBar } from '../components/TopBar';
import { useToastStore } from '../components/Toast';
import type { BudgetReportData, PersonalReportData } from '../types';
import { formatDateShort, formatYuan } from '../utils/money';

type RangeKey = 'month' | 'quarter' | 'year' | 'last_year' | 'custom';

const RANGE_OPTIONS: Array<{ key: RangeKey; label: string }> = [
  { key: 'month', label: '本月' },
  { key: 'quarter', label: '本季' },
  { key: 'year', label: '本年' },
  { key: 'last_year', label: '去年' },
  { key: 'custom', label: '自定义' },
];

const STATUS_CN: Record<string, string> = {
  DRAFT: '草稿',
  PENDING_APPROVAL: '审批中',
  PENDING_PAYMENT: '待支付',
  COMPLETED: '已完成',
  REJECTED: '已驳回',
};

export const ReportsPage: React.FC = () => {
  const navigate = useNavigate();
  const showToast = useToastStore((s) => s.show);

  const [activeTab, setActiveTab] = useState<'personal' | 'budget'>('personal');
  const [range, setRange] = useState<RangeKey>('month');
  const [startDate, setStartDate] = useState('2026-12-01');
  const [endDate, setEndDate] = useState('2026-12-31');
  const [personalData, setPersonalData] = useState<PersonalReportData | null>(null);
  const [budgetData, setBudgetData] = useState<BudgetReportData | null>(null);
  const [showDetailModal, setShowDetailModal] = useState(false);

  const trendChartRef = useRef<HTMLDivElement | null>(null);
  const ringChartRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const fetchReports = async () => {
      try {
        if (activeTab === 'personal') {
          const data = await reportsApi.personal(
            range,
            range === 'custom' ? startDate : undefined,
            range === 'custom' ? endDate : undefined,
          );
          setPersonalData(data);
        } else {
          const data = await reportsApi.budget(range);
          setBudgetData(data);
        }
      } catch (err) {
        showToast((err as Error).message, 'error');
      }
    };
    fetchReports();
  }, [activeTab, range, startDate, endDate]);

  useEffect(() => {
    if (activeTab !== 'personal' || !trendChartRef.current || !personalData) return;
    const chart = echarts.init(trendChartRef.current);

    chart.setOption({
      tooltip: { trigger: 'axis' },
      grid: { left: 48, right: 20, top: 24, bottom: 30 },
      xAxis: {
        type: 'category',
        data: personalData.trend.map((t) => t.label),
        axisLine: { lineStyle: { color: '#E5E7EB' } },
        axisLabel: { color: '#6B7280', fontSize: 12 },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: '#F3F4F6' } },
        axisLabel: { color: '#9CA3AF', fontSize: 11 },
      },
      series: [
        {
          name: '审批中+支付中',
          type: 'bar',
          barMaxWidth: 26,
          itemStyle: { color: '#22C55E', borderRadius: [5, 5, 0, 0] },
          data: personalData.trend.map((t) => t.inProgress),
        },
        {
          name: '已完成',
          type: 'bar',
          barMaxWidth: 26,
          itemStyle: { color: '#3B82F6', borderRadius: [5, 5, 0, 0] },
          data: personalData.trend.map((t) => t.completed),
        },
      ],
    });

    const onResize = () => chart.resize();
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      chart.dispose();
    };
  }, [activeTab, personalData]);

  useEffect(() => {
    if (activeTab !== 'personal' || !ringChartRef.current || !personalData) return;
    const chart = echarts.init(ringChartRef.current);

    const hasItems = personalData.distribution.items.length > 0;
    const seriesData = hasItems
      ? personalData.distribution.items.map((item) => ({
          name: item.label,
          value: item.numericAmount,
        }))
      : [{ name: '暂无数据', value: 1 }];

    chart.setOption({
      tooltip: { trigger: 'item', formatter: '{b}: ¥{c}' },
      color: hasItems
        ? ['#2B62F6', '#22C55E', '#F59E0B', '#A855F7', '#06B6D4', '#EC4899']
        : ['#CBD5E1'],
      series: [
        {
          type: 'pie',
          radius: ['62%', '84%'],
          avoidLabelOverlap: true,
          label: { show: false },
          itemStyle: { borderColor: '#fff', borderWidth: 3 },
          data: seriesData,
        },
      ],
    });

    const onResize = () => chart.resize();
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      chart.dispose();
    };
  }, [activeTab, personalData]);

  return (
    <MobileShell>
      <TopBar title="费用与预算报表" />

      {/* 顶部控制栏：Tab + 时间范围 */}
      <div className="mb-5 flex flex-col justify-between gap-3 rounded-2xl border border-[#EAEFF6] bg-white px-5 py-3 shadow-[0_2px_10px_rgba(15,23,42,0.03)] md:flex-row md:items-center">
        <div className="flex items-center gap-6 border-b border-gray-100 pb-2 md:border-b-0 md:pb-0">
          {[
            { key: 'personal' as const, label: '个人报表' },
            { key: 'budget' as const, label: '预算报表' },
          ].map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className="relative py-1.5 text-sm font-semibold"
              >
                <span className={active ? 'text-[#2B62F6]' : 'text-[#4B5563]'}>{tab.label}</span>
                {active && (
                  <span className="absolute -bottom-1 left-0 right-0 h-[2.5px] rounded-full bg-[#2B62F6]" />
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {RANGE_OPTIONS.map((opt) => {
            const active = range === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => setRange(opt.key)}
                className={`rounded-full px-4 py-1.5 text-xs font-medium transition ${
                  active ? 'bg-[#2B62F6] text-white' : 'bg-[#F3F4F6] text-[#4B5563] hover:bg-gray-200'
                }`}
              >
                {opt.label}
              </button>
            );
          })}

          {range === 'custom' && (
            <div className="flex items-center gap-2 text-xs">
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="rounded-lg border border-gray-200 px-2.5 py-1"
              />
              <span className="text-gray-400">至</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="rounded-lg border border-gray-200 px-2.5 py-1"
              />
            </div>
          )}
        </div>
      </div>

      {activeTab === 'personal' ? (
        <div className="space-y-5">
          {/* 双图并排 */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* 左：个人费用趋势报表 */}
            <section className="rounded-2xl border border-[#EAEFF6] bg-white p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)] lg:col-span-7">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-[#1F2430]">个人费用趋势报表</h2>
                <button
                  type="button"
                  onClick={() => setShowDetailModal(true)}
                  className="text-xs font-medium text-[#2B62F6] hover:underline"
                >
                  查看详情
                </button>
              </div>

              <div ref={trendChartRef} className="mt-3 h-72 w-full" />

              <div className="mt-2 flex items-center justify-center gap-10 text-xs text-gray-600">
                <div className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-[3px] bg-[#22C55E]" />
                  <span>审批中+支付中</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-[3px] bg-[#3B82F6]" />
                  <span>已完成</span>
                </div>
              </div>
            </section>

            {/* 右：经手单据分布报表 */}
            <section className="rounded-2xl border border-[#EAEFF6] bg-white p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)] lg:col-span-5">
              <h2 className="text-base font-semibold text-[#1F2430]">经手单据分布报表</h2>

              <div className="relative mx-auto mt-4 h-56 w-56">
                <div ref={ringChartRef} className="h-full w-full" />
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-xs text-gray-400">总金额</span>
                  <span className="mt-0.5 text-xl font-bold text-[#1F2430]">
                    {formatYuan(personalData?.distribution.totalAmount ?? '0.00')}
                  </span>
                </div>
              </div>

              {personalData && personalData.distribution.items.length > 0 && (
                <div className="mt-3 space-y-2 border-t border-gray-100 pt-3">
                  {personalData.distribution.items.map((item) => (
                    <div key={item.type} className="flex items-center justify-between text-xs">
                      <span className="text-gray-600">
                        {item.label}（{item.count} 笔）
                      </span>
                      <span className="font-semibold text-[#1F2430]">
                        {formatYuan(item.amount)} · {item.percentage}%
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* 下方全宽明细表格 */}
          <section className="rounded-2xl border border-[#EAEFF6] bg-white p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
            <h2 className="mb-3 text-base font-semibold text-[#1F2430]">
              区间单据明细（{personalData?.startDate} ~ {personalData?.endDate}）
            </h2>

            {!personalData || personalData.details.length === 0 ? (
              <div className="py-10 text-center text-xs text-gray-400">该时间段暂无单据记录</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-gray-100 bg-[#F8FAFC] text-gray-500">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">单据编号</th>
                      <th className="px-4 py-2.5 font-medium">单据类型</th>
                      <th className="px-4 py-2.5 font-medium">单据标题</th>
                      <th className="px-4 py-2.5 font-medium">金额</th>
                      <th className="px-4 py-2.5 font-medium">状态</th>
                      <th className="px-4 py-2.5 font-medium">创建日期</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {personalData.details.map((d) => (
                      <tr
                        key={d.id}
                        onClick={() => navigate(`/documents/${d.id}`)}
                        className="cursor-pointer transition hover:bg-[#F5F8FF]"
                      >
                        <td className="px-4 py-3 font-mono text-gray-600">{d.docNo}</td>
                        <td className="px-4 py-3">
                          <span className="rounded bg-blue-50 px-2 py-0.5 text-[#2B62F6]">
                            {d.templateLabel}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-medium text-[#1F2430]">{d.title}</td>
                        <td className="px-4 py-3 font-semibold text-[#1F2430]">
                          {formatYuan(d.amount)}
                        </td>
                        <td className="px-4 py-3 text-gray-600">{STATUS_CN[d.status] || d.status}</td>
                        <td className="px-4 py-3 text-gray-400">{formatDateShort(d.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {!budgetData || budgetData.items.length === 0 ? (
            <div className="col-span-full rounded-2xl bg-white p-10 text-center text-xs text-gray-400">
              暂无预算台账数据
            </div>
          ) : (
            budgetData.items.map((b) => (
              <div
                key={b.id}
                className="rounded-2xl border border-[#EAEFF6] bg-white p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)]"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <span className="rounded bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-[#2B62F6]">
                      {b.scopeLabel}
                    </span>
                    <span className="ml-2 text-sm font-semibold text-[#1F2430]">{b.scopeName}</span>
                  </div>
                  <span className="text-xs text-gray-400">周期 {b.period}</span>
                </div>

                <div className="mt-4 flex items-center justify-between text-xs text-gray-500">
                  <span>预算执行率</span>
                  <span className="font-semibold text-[#1F2430]">{b.usageRate}%</span>
                </div>
                <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-gray-100">
                  <div
                    className={`h-full rounded-full ${
                      b.usageRate >= 90 ? 'bg-rose-500' : 'bg-[#2B62F6]'
                    }`}
                    style={{ width: `${Math.min(100, b.usageRate)}%` }}
                  />
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="rounded-xl bg-[#F7F9FC] p-2.5">
                    <div className="text-[11px] text-gray-400">预算总额</div>
                    <div className="mt-0.5 font-semibold text-[#1F2430]">
                      {formatYuan(b.totalAmount)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#F7F9FC] p-2.5">
                    <div className="text-[11px] text-gray-400">已用/冻结</div>
                    <div className="mt-0.5 font-semibold text-amber-600">
                      {formatYuan(Number(b.usedAmount) + Number(b.frozenAmount))}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#F7F9FC] p-2.5">
                    <div className="text-[11px] text-gray-400">剩余可用</div>
                    <div className="mt-0.5 font-semibold text-emerald-600">
                      {formatYuan(b.remainingAmount)}
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* 费用趋势明细弹窗 */}
      {showDetailModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setShowDetailModal(false)}
        >
          <div
            className="max-h-[75vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#1F2430]">单据明细列表</h3>
              <button type="button" onClick={() => setShowDetailModal(false)}>
                <X className="h-4 w-4 text-gray-400" />
              </button>
            </div>
            {!personalData || personalData.details.length === 0 ? (
              <div className="py-8 text-center text-xs text-gray-400">该时间段暂无单据记录</div>
            ) : (
              <div className="space-y-2">
                {personalData.details.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => {
                      setShowDetailModal(false);
                      navigate(`/documents/${d.id}`);
                    }}
                    className="flex w-full items-center justify-between rounded-xl bg-[#F8FAFC] p-3 text-left hover:bg-[#EFF4FF]"
                  >
                    <div>
                      <div className="text-sm font-medium text-[#1F2430]">{d.title}</div>
                      <div className="mt-0.5 text-[11px] text-gray-400">
                        {d.templateLabel} · {d.docNo}
                      </div>
                    </div>
                    <span className="text-sm font-semibold text-[#2B62F6]">
                      {formatYuan(d.amount)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </MobileShell>
  );
};
