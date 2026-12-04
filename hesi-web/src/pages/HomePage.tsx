import React, { useEffect, useState } from 'react';
import {
  ChevronRight,
  FileText,
  Printer,
  Send,
  WalletCards,
  X,
  Check,
  Plus,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { documentsApi, profileApi } from '../api/services';
import { DocumentCard } from '../components/DocumentCard';
import { EmptyDocumentSvg } from '../components/EmptyDocumentSvg';
import { MobileShell } from '../components/MobileShell';
import { TopBar } from '../components/TopBar';
import { useToastStore } from '../components/Toast';
import type { DocumentItem, ShortcutConfig } from '../types';

const DEFAULT_SHORTCUTS: ShortcutConfig[] = [
  { key: 'requests', label: '申请事项', enabled: true },
  { key: 'to_print', label: '待我打印', enabled: true },
  { key: 'cc_me', label: '抄送我的', enabled: true },
  { key: 'to_pay', label: '待我支付', enabled: true },
];

const SHORTCUT_STYLE: Record<
  ShortcutConfig['key'],
  { bg: string; iconColor: string; desc: string; Icon: React.FC<{ className?: string }> }
> = {
  requests: {
    bg: 'bg-[#EEF3FF]',
    iconColor: 'text-[#2B62F6]',
    desc: '出差、借款、备用金与团建事前申请',
    Icon: FileText,
  },
  to_print: {
    bg: 'bg-[#FFF5E8]',
    iconColor: 'text-[#F59E0B]',
    desc: '待财务收单归档与打印的报销单据',
    Icon: Printer,
  },
  cc_me: {
    bg: 'bg-[#EAFBF0]',
    iconColor: 'text-[#10B981]',
    desc: '同事抄送知会的费用与审批动态',
    Icon: Send,
  },
  to_pay: {
    bg: 'bg-[#F5EEFF]',
    iconColor: 'text-[#9333EA]',
    desc: '已审批待财务打款确认的单据',
    Icon: WalletCards,
  },
};

export const HomePage: React.FC = () => {
  const navigate = useNavigate();
  const showToast = useToastStore((s) => s.show);

  const [showBanner, setShowBanner] = useState(
    () => sessionStorage.getItem('hesi_hide_banner') !== '1',
  );
  const [shortcuts, setShortcuts] = useState<ShortcutConfig[]>(DEFAULT_SHORTCUTS);
  const [myDocs, setMyDocs] = useState<DocumentItem[]>([]);
  const [pendingDocs, setPendingDocs] = useState<DocumentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingShortcuts, setEditingShortcuts] = useState(false);
  const [draftShortcuts, setDraftShortcuts] = useState<ShortcutConfig[]>(DEFAULT_SHORTCUTS);

  const loadData = async () => {
    setLoading(true);
    try {
      const [overview, mine, pending] = await Promise.all([
        profileApi.overview(),
        documentsApi.list('mine'),
        documentsApi.list('pending_approval'),
      ]);
      if (Array.isArray(overview.config.shortcuts) && overview.config.shortcuts.length > 0) {
        setShortcuts(overview.config.shortcuts);
      }
      setMyDocs(mine);
      setPendingDocs(pending);
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const closeBanner = () => {
    sessionStorage.setItem('hesi_hide_banner', '1');
    setShowBanner(false);
  };

  const openShortcutEditor = () => {
    setDraftShortcuts(shortcuts.map((s) => ({ ...s })));
    setEditingShortcuts(true);
  };

  const toggleDraftShortcut = (key: ShortcutConfig['key']) => {
    setDraftShortcuts((prev) =>
      prev.map((item) => (item.key === key ? { ...item, enabled: !item.enabled } : item)),
    );
  };

  const saveShortcuts = async () => {
    try {
      await profileApi.updateShortcuts(draftShortcuts);
      setShortcuts(draftShortcuts);
      setEditingShortcuts(false);
      showToast('常用功能配置已保存', 'success');
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const visibleShortcuts = shortcuts.filter((s) => s.enabled);

  return (
    <MobileShell>
      <TopBar
        title="首页工作台"
        rightSlot={
          <button
            type="button"
            onClick={() => navigate('/create')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2B62F6] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#1E50DB]"
          >
            <Plus className="h-4 w-4" />
            <span>新建单据</span>
          </button>
        }
      />

      <div className="space-y-5">
        {/* 全宽商旅横幅 Banner */}
        {showBanner && (
          <div className="relative overflow-hidden rounded-2xl border border-[#E2EAFF] bg-gradient-to-r from-[#EFF3FB] via-[#F7F9FF] to-[#E9EEFF] px-6 py-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
            <button
              type="button"
              onClick={closeBanner}
              className="absolute right-3 top-3 z-10 flex items-center gap-1 rounded-md bg-black/20 px-2 py-0.5 text-[11px] text-white hover:bg-black/35"
            >
              <span>不感兴趣</span>
              <X className="h-3 w-3" />
            </button>

            <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
              <div className="z-10">
                <div className="flex items-center gap-3">
                  <h2 className="text-2xl font-bold tracking-tight text-[#2B62F6]">合思商旅</h2>
                  <span className="rounded-full bg-white/90 px-2.5 py-0.5 text-[11px] font-medium text-[#2B62F6] shadow-xs">
                    消费即合规 · 采购即报销
                  </span>
                </div>
                <p className="mt-1.5 text-sm text-[#374151]">
                  始于便捷预定，衷于全程<strong className="text-[#1F2430]">守护</strong> —— 支持机票、酒店、高铁企业直结免垫付
                </p>
                <div className="mt-4 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => navigate('/order')}
                    className="rounded-full bg-[#2B62F6] px-5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-[#1E50DB]"
                  >
                    了解详情
                  </button>
                </div>
              </div>

              {/* 飞机 + 高铁矢量插画 */}
              <div className="relative h-24 w-64 shrink-0 self-end sm:self-center">
                <svg viewBox="0 0 220 96" className="h-full w-full" fill="none">
                  <path
                    d="M42 34L138 14L156 22L108 37L126 46L115 50L92 40L64 47L55 41L75 35L42 34Z"
                    fill="#3B82F6"
                    opacity="0.9"
                  />
                  <path d="M72 28L116 19L125 24L80 34Z" fill="#DBEAFE" />
                  <rect x="64" y="60" width="136" height="22" rx="11" fill="#FFFFFF" stroke="#93C5FD" strokeWidth="1.5" />
                  <path d="M68 71H196" stroke="#2B62F6" strokeWidth="3" strokeLinecap="round" />
                  <path d="M30 86H204" stroke="#CBD5E1" strokeWidth="2" strokeDasharray="4 4" />
                  <rect x="92" y="64" width="14" height="5" rx="1.5" fill="#1E293B" />
                  <rect x="112" y="64" width="14" height="5" rx="1.5" fill="#1E293B" />
                  <rect x="132" y="64" width="14" height="5" rx="1.5" fill="#1E293B" />
                  <rect x="152" y="64" width="14" height="5" rx="1.5" fill="#1E293B" />
                </svg>
                <span className="absolute left-0 top-1 rounded-full bg-[#2B62F6]/90 px-2 py-0.5 text-[10px] text-white">
                  以客为先
                </span>
                <span className="absolute bottom-1 left-4 rounded-full bg-white/95 px-2 py-0.5 text-[10px] text-[#2B62F6] shadow-xs">
                  专业引领
                </span>
              </div>
            </div>
          </div>
        )}

        {/* 我的常用（宽屏 4 列大卡片） */}
        <section className="rounded-2xl border border-[#EAEFF6] bg-white p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#1F2430]">我的常用</h2>
            <button
              type="button"
              onClick={openShortcutEditor}
              className="flex items-center gap-0.5 text-xs font-medium text-gray-500 hover:text-[#2B62F6]"
            >
              <span>编辑</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {visibleShortcuts.map((item) => {
              const style = SHORTCUT_STYLE[item.key] || SHORTCUT_STYLE.requests;
              const Icon = style.Icon;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => navigate(`/documents?scope=${item.key}`)}
                  className="flex items-center gap-3.5 rounded-xl border border-[#F1F4F9] bg-[#FAFBFE] p-4 text-left transition hover:border-[#2B62F6]/40 hover:bg-[#F5F8FF]"
                >
                  <div
                    className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${style.bg}`}
                  >
                    <Icon className={`h-6 w-6 ${style.iconColor}`} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#1F2430]">{item.label}</div>
                    <div className="mt-0.5 truncate text-[11px] text-gray-400">{style.desc}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* 下方左右两栏并排：我的单据 + 待我审批 */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* 我的单据 */}
          <section className="rounded-2xl border border-[#EAEFF6] bg-white p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-[#1F2430]">我的单据</h2>
                <span className="rounded-full bg-[#F3F4F6] px-2 py-0.5 text-[11px] text-gray-500">
                  {myDocs.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => navigate('/documents?scope=mine')}
                className="flex items-center text-xs font-medium text-gray-500 hover:text-[#2B62F6]"
              >
                <span>全部</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {loading ? (
              <div className="py-12 text-center text-xs text-gray-400">加载中...</div>
            ) : myDocs.length === 0 ? (
              <EmptyDocumentSvg text="暂无单据" />
            ) : (
              <div className="space-y-2.5">
                {myDocs.slice(0, 6).map((doc) => (
                  <DocumentCard
                    key={doc.id}
                    doc={doc}
                    onClick={() => navigate(`/documents/${doc.id}`)}
                  />
                ))}
              </div>
            )}
          </section>

          {/* 待我审批 */}
          <section className="rounded-2xl border border-[#EAEFF6] bg-white p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-[#1F2430]">待我审批</h2>
                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-600">
                  {pendingDocs.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => navigate('/documents?scope=pending_approval')}
                className="flex items-center text-xs font-medium text-gray-500 hover:text-[#2B62F6]"
              >
                <span>全部</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {loading ? (
              <div className="py-12 text-center text-xs text-gray-400">加载中...</div>
            ) : pendingDocs.length === 0 ? (
              <EmptyDocumentSvg text="暂无待审批单据（可在右上角切换“张明·主管”查看待审）" />
            ) : (
              <div className="space-y-2.5">
                {pendingDocs.slice(0, 6).map((doc) => (
                  <DocumentCard
                    key={doc.id}
                    doc={doc}
                    onClick={() => navigate(`/documents/${doc.id}`)}
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* 编辑常用弹窗 */}
      {editingShortcuts && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setEditingShortcuts(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#1F2430]">编辑「我的常用」</h3>
              <button
                type="button"
                onClick={() => setEditingShortcuts(false)}
                className="rounded-full p-1 text-gray-400 hover:bg-gray-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              {draftShortcuts.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => toggleDraftShortcut(item.key)}
                  className="flex w-full items-center justify-between rounded-xl border border-gray-100 bg-[#F8FAFC] px-4 py-3 text-sm hover:border-[#2B62F6]/30"
                >
                  <span className="font-medium text-[#1F2430]">{item.label}</span>
                  <span
                    className={`flex h-5 w-5 items-center justify-center rounded-full ${
                      item.enabled ? 'bg-[#2B62F6] text-white' : 'border border-gray-300 bg-white'
                    }`}
                  >
                    {item.enabled && <Check className="h-3.5 w-3.5" />}
                  </span>
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={saveShortcuts}
              className="mt-5 w-full rounded-xl bg-[#2B62F6] py-2.5 text-sm font-semibold text-white hover:bg-[#1E50DB]"
            >
              保存设置
            </button>
          </div>
        </div>
      )}
    </MobileShell>
  );
};
