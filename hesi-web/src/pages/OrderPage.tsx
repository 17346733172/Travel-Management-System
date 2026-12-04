import React, { useState } from 'react';
import { X, ShieldCheck, PlaneTakeoff, Receipt } from 'lucide-react';
import { ordersApi } from '../api/services';
import { MobileShell } from '../components/MobileShell';
import { TopBar } from '../components/TopBar';
import { useToastStore } from '../components/Toast';
import { useAuthStore } from '../stores/useAuthStore';

const SLIDES = [
  {
    badge: '一站式消费，省钱无忧',
    title: '合思商旅',
    subtitle: '消费即合规，采购即报销',
    bubble: '无需报销',
  },
  {
    badge: '企业直结，员工免垫付',
    title: '因公消费全覆盖',
    subtitle: '机票 / 酒店 / 高铁 / 用车统一对账',
    bubble: '免垫付免贴票',
  },
  {
    badge: '差标自动拦截',
    title: '事前管控更轻松',
    subtitle: '超标消费实时预警，财务月底一键结算',
    bubble: '合规降本',
  },
];

export const OrderPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const showToast = useToastStore((s) => s.show);

  const [slideIdx, setSlideIdx] = useState(0);
  const [showConsult, setShowConsult] = useState(false);
  const [companyName, setCompanyName] = useState('土溪科技有限公司');
  const [contactName, setContactName] = useState(user?.name || '刘金镛');
  const [contactPhone, setContactPhone] = useState(user?.phone || '13800138001');
  const [remark, setRemark] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const currentSlide = SLIDES[slideIdx];

  const handleSubmitConsult = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await ordersApi.submitConsultation({
        companyName,
        contactName,
        contactPhone,
        remark,
      });
      showToast('开通咨询已提交，商旅顾问将尽快联系您', 'success');
      setShowConsult(false);
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickDemoOrder = async () => {
    try {
      await ordersApi.createOrder({
        orderType: 'FLIGHT',
        title: 'CA1501 北京首都 → 上海虹桥',
        amount: '980.00',
        detailJson: { cabin: '经济舱', date: '2026-12-10' },
      });
      showToast('已生成商旅免报销体验订单，可在「个人中心 → 商旅订单」查看', 'success');
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  return (
    <MobileShell>
      <TopBar title="订购 · 合思商旅" />

      <div className="space-y-5">
        {/* 主视觉大卡片：左右分栏 */}
        <section className="overflow-hidden rounded-2xl border border-[#DCE6FF] bg-gradient-to-br from-[#EFF5FF] via-[#F7FAFF] to-white p-8 shadow-[0_2px_12px_rgba(15,23,42,0.04)] lg:p-12">
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
            {/* 左：卖点与行动区 */}
            <div className="space-y-5 lg:col-span-7">
              <div className="inline-block rounded-lg bg-[#2B62F6] px-4 py-1.5 text-sm font-medium text-white shadow-sm">
                {currentSlide.badge}
              </div>

              <h2 className="text-4xl font-bold tracking-[0.14em] text-[#2E3750]">
                {currentSlide.title}
              </h2>

              <p className="inline-block border-y border-gray-200 py-2 text-base text-[#4B5563]">
                {currentSlide.subtitle}
              </p>

              {/* 轮播指示器 */}
              <div className="flex items-center gap-2 pt-1">
                {SLIDES.map((s, i) => (
                  <button
                    key={s.title}
                    type="button"
                    onClick={() => setSlideIdx(i)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                      i === slideIdx
                        ? 'bg-[#2B62F6] text-white'
                        : 'bg-white text-gray-500 hover:bg-gray-100'
                    }`}
                  >
                    {s.bubble}
                  </button>
                ))}
              </div>

              {/* 底部行动按钮 */}
              <div className="flex flex-wrap items-center gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => setShowConsult(true)}
                  className="rounded-xl bg-[#2B62F6] px-7 py-3 text-sm font-semibold text-white shadow-sm hover:bg-[#1E50DB]"
                >
                  现在开通 · 立享优惠（开通咨询）
                </button>
                <button
                  type="button"
                  onClick={handleQuickDemoOrder}
                  className="rounded-xl border border-[#2B62F6] bg-white px-5 py-3 text-sm font-medium text-[#2B62F6] hover:bg-[#EFF5FF]"
                >
                  体验一笔商旅免报销机票订单
                </button>
              </div>
            </div>

            {/* 右：合思商旅矢量插画 */}
            <div className="flex justify-center lg:col-span-5">
              <div
                onClick={() => setSlideIdx((prev) => (prev + 1) % SLIDES.length)}
                className="relative cursor-pointer select-none"
                title="点击切换宣传页"
              >
                <div className="absolute -left-6 top-6 rounded-lg bg-[#2B62F6] px-3.5 py-1.5 text-xs font-medium text-white shadow-md">
                  {currentSlide.bubble}
                </div>

                <svg width="280" height="260" viewBox="0 0 240 230" fill="none">
                  <path
                    d="M120 20C160 20 190 50 190 88C190 135 120 205 120 205C120 205 50 135 50 88C50 50 80 20 120 20Z"
                    fill="#FFFFFF"
                    stroke="#93C5FD"
                    strokeWidth="2"
                  />
                  <circle cx="120" cy="84" r="46" fill="#DBEAFE" />
                  <path
                    d="M42 135C62 115 162 145 198 118"
                    stroke="#22C55E"
                    strokeWidth="12"
                    strokeLinecap="round"
                    opacity="0.85"
                  />
                  <circle cx="116" cy="70" r="10" fill="#1D4ED8" />
                  <path
                    d="M90 92C90 83 102 80 116 80C130 80 142 84 148 94L162 84L170 92L146 112L144 185H124L118 140L106 185H86L95 124L74 140L68 130L90 92Z"
                    fill="#1D4ED8"
                  />
                  <path d="M114 84H120L122 112L117 118L112 112L114 84Z" fill="#22C55E" />
                  <rect x="160" y="64" width="22" height="34" rx="4" fill="#FFFFFF" stroke="#93C5FD" strokeWidth="2" />
                  <g transform="rotate(18 68 168)">
                    <rect x="46" y="142" width="32" height="44" rx="4" fill="#DBEAFE" stroke="#60A5FA" strokeWidth="2" />
                    <rect x="74" y="150" width="5" height="24" rx="2" fill="#22C55E" />
                  </g>
                </svg>
              </div>
            </div>
          </div>
        </section>

        {/* 3 列商旅权益说明 */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-[#EAEFF6] bg-white p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-[#2B62F6]">
              <PlaneTakeoff className="h-5 w-5" />
            </div>
            <h3 className="mt-3 text-sm font-semibold text-[#1F2430]">企业直结 · 员工免垫付</h3>
            <p className="mt-1 text-xs leading-relaxed text-gray-500">
              覆盖国内外机票、协议酒店与铁路客票，员工因公出行无需个人垫资、无需贴票报销。
            </p>
          </div>
          <div className="rounded-2xl border border-[#EAEFF6] bg-white p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <h3 className="mt-3 text-sm font-semibold text-[#1F2430]">差标管控 · 消费即合规</h3>
            <p className="mt-1 text-xs leading-relaxed text-gray-500">
              自动匹配企业差旅标准与部门预算，超标预订事前自动提醒或拦截，省心降本。
            </p>
          </div>
          <div className="rounded-2xl border border-[#EAEFF6] bg-white p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-50 text-purple-600">
              <Receipt className="h-5 w-5" />
            </div>
            <h3 className="mt-3 text-sm font-semibold text-[#1F2430]">统一开票 · 月底一键对账</h3>
            <p className="mt-1 text-xs leading-relaxed text-gray-500">
              订单自动关联出差申请单并沉淀至商旅台账，财务月底集中对账结算，告别零散票据。
            </p>
          </div>
        </div>
      </div>

      {/* 开通咨询弹窗 */}
      {showConsult && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setShowConsult(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#1F2430]">合思商旅开通咨询</h3>
              <button type="button" onClick={() => setShowConsult(false)}>
                <X className="h-4 w-4 text-gray-400" />
              </button>
            </div>
            <form onSubmit={handleSubmitConsult} className="space-y-3 text-sm">
              <div>
                <label className="mb-1 block text-xs text-gray-500">企业名称</label>
                <input
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 outline-none focus:border-[#2B62F6]"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-gray-500">联系人</label>
                <input
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 outline-none focus:border-[#2B62F6]"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-gray-500">联系电话</label>
                <input
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 outline-none focus:border-[#2B62F6]"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-gray-500">补充说明</label>
                <textarea
                  value={remark}
                  onChange={(e) => setRemark(e.target.value)}
                  rows={2}
                  placeholder="例如：月结人数规模、主要出差城市"
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 outline-none focus:border-[#2B62F6]"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-[#2B62F6] py-2.5 text-sm font-semibold text-white hover:bg-[#1E50DB] disabled:opacity-60"
              >
                {submitting ? '提交中...' : '立即提交咨询'}
              </button>
            </form>
          </div>
        </div>
      )}
    </MobileShell>
  );
};
