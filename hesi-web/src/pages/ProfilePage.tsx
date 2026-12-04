import React, { useEffect, useState } from 'react';
import {
  ChevronRight,
  Wallet,
  CreditCard,
  Receipt,
  Bookmark,
  CheckSquare,
  FileCheck2,
  CircleDollarSign,
  Contact,
  KeyRound,
  Upload,
  Trash2,
  Settings,
  User as UserIcon,
  X,
  Copy,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { documentsApi, ordersApi, profileApi } from '../api/services';
import { MobileShell } from '../components/MobileShell';
import { TopBar } from '../components/TopBar';
import { useToastStore } from '../components/Toast';
import { useAuthStore } from '../stores/useAuthStore';
import type { ProfileOverview, TravelOrderItem } from '../types';
import { formatDateShort, formatYuan } from '../utils/money';

type ModalType =
  | null
  | 'profile_edit'
  | 'wallet'
  | 'yishang'
  | 'invoice_title'
  | 'travel_orders'
  | 'repayments'
  | 'contacts'
  | 'delegation'
  | 'export'
  | 'settings';

export const ProfilePage: React.FC = () => {
  const navigate = useNavigate();
  const { user, switchDemo, logout } = useAuthStore();
  const showToast = useToastStore((s) => s.show);

  const [overview, setOverview] = useState<ProfileOverview | null>(null);
  const [modal, setModal] = useState<ModalType>(null);
  const [orders, setOrders] = useState<TravelOrderItem[]>([]);
  const [contacts, setContacts] = useState<
    Array<{
      id: string;
      username: string;
      name: string;
      department: string;
      title: string;
      phone?: string;
      email?: string;
    }>
  >([]);

  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editEmail, setEditEmail] = useState('');

  const [delegateEnabled, setDelegateEnabled] = useState(false);
  const [delegateName, setDelegateName] = useState('张明');

  const loadOverview = async () => {
    try {
      const data = await profileApi.overview();
      setOverview(data);
      setEditName(data.user.name);
      setEditPhone(data.user.phone || '');
      setEditEmail(data.user.email || '');
      setDelegateEnabled(Boolean(data.config.delegation?.enabled));
      setDelegateName(data.config.delegation?.delegateUserName || '张明');
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const openModal = async (type: ModalType) => {
    setModal(type);
    if (type === 'travel_orders') {
      ordersApi.list().then(setOrders).catch(() => {});
    } else if (type === 'contacts' || type === 'delegation') {
      profileApi.contacts().then(setContacts).catch(() => {});
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await profileApi.updateUser({ name: editName, phone: editPhone, email: editEmail });
      showToast('个人资料已更新', 'success');
      setModal(null);
      loadOverview();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const handleSaveDelegation = async () => {
    try {
      await profileApi.updateConfig({
        delegationJson: {
          enabled: delegateEnabled,
          delegateUserName: delegateName,
          updatedAt: new Date().toISOString().slice(0, 10),
        },
      });
      showToast('委托授权设置已保存', 'success');
      setModal(null);
      loadOverview();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const handleExportCsv = async () => {
    try {
      const blob = await documentsApi.exportCsvBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `合思报销导出_${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('已开始下载 CSV 台账文件', 'success');
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const copyText = (text: string) => {
    navigator.clipboard.writeText(text);
    showToast('已复制到剪贴板', 'success');
  };

  const displayUser = overview?.user || user;

  return (
    <MobileShell>
      <TopBar title="个人中心" />

      <div className="space-y-5">
        {/* 顶部全宽个人名片 */}
        <section className="flex flex-col justify-between gap-4 rounded-2xl border border-[#EAEFF6] bg-white p-6 shadow-[0_2px_10px_rgba(15,23,42,0.03)] sm:flex-row sm:items-center">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#2B62F6]/10 text-[#2B62F6]">
              <UserIcon className="h-8 w-8" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xl font-bold text-[#1F2430]">{displayUser?.name || '刘金镛'}</span>
                <span className="rounded-full bg-[#EEF4FF] px-2.5 py-0.5 text-xs font-medium text-[#2B62F6]">
                  {displayUser?.department || '土溪'} · {displayUser?.title || '项目经理'}
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-4 text-xs text-gray-500">
                <span>账号：{displayUser?.username || 'liujinyong'}</span>
                <span>手机：{displayUser?.phone || '13800138001'}</span>
                <span>邮箱：{displayUser?.email || 'liujinyong@tuxi.example.com'}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => openModal('profile_edit')}
            className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-xs font-medium text-[#1F2430] hover:border-[#2B62F6] hover:text-[#2B62F6]"
          >
            编辑资料
          </button>
        </section>

        {/* 4 列财务与资产金刚卡 */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => openModal('wallet')}
            className="flex items-center gap-4 rounded-2xl border border-[#EAEFF6] bg-white p-5 text-left shadow-[0_2px_10px_rgba(15,23,42,0.03)] transition hover:border-[#2B62F6]/40"
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#EEF4FF]">
              <Wallet className="h-6 w-6 text-[#3B82F6]" />
            </div>
            <div>
              <div className="text-xs text-gray-400">我的钱包</div>
              <div className="mt-0.5 text-lg font-bold text-[#1F2430]">
                {formatYuan(displayUser?.walletBalance)}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => openModal('yishang')}
            className="flex items-center gap-4 rounded-2xl border border-[#EAEFF6] bg-white p-5 text-left shadow-[0_2px_10px_rgba(15,23,42,0.03)] transition hover:border-[#2B62F6]/40"
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#FEEEEE]">
              <CreditCard className="h-6 w-6 text-[#EF4444]" />
            </div>
            <div>
              <div className="text-xs text-gray-400">易商卡可用额度</div>
              <div className="mt-0.5 text-lg font-bold text-[#1F2430]">
                {formatYuan(overview?.config.yishangCard?.availableLimit || 18500)}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => openModal('invoice_title')}
            className="flex items-center gap-4 rounded-2xl border border-[#EAEFF6] bg-white p-5 text-left shadow-[0_2px_10px_rgba(15,23,42,0.03)] transition hover:border-[#2B62F6]/40"
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#E6FAF8]">
              <Receipt className="h-6 w-6 text-[#14B8A6]" />
            </div>
            <div className="min-w-0">
              <div className="text-xs text-gray-400">开票信息</div>
              <div className="mt-0.5 truncate text-sm font-semibold text-[#1F2430]">
                {overview?.config.invoiceTitle?.companyName || '土溪科技有限公司'}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => openModal('travel_orders')}
            className="flex items-center gap-4 rounded-2xl border border-[#EAEFF6] bg-white p-5 text-left shadow-[0_2px_10px_rgba(15,23,42,0.03)] transition hover:border-[#2B62F6]/40"
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#F5EEFF]">
              <Bookmark className="h-6 w-6 text-[#9333EA]" />
            </div>
            <div>
              <div className="text-xs text-gray-400">商旅订单</div>
              <div className="mt-0.5 text-sm font-semibold text-[#1F2430]">查看免报销行程</div>
            </div>
          </button>
        </div>

        {/* 3 列功能分组卡片 */}
        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {/* 分组 1：单据与账务 */}
          <section className="rounded-2xl border border-[#EAEFF6] bg-white p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
            <h3 className="mb-3 text-sm font-semibold text-gray-400">单据与账务</h3>
            <div className="divide-y divide-[#F3F4F6]">
              <button
                type="button"
                onClick={() => navigate('/documents?scope=completed')}
                className="flex w-full items-center justify-between py-3.5 text-sm text-[#1F2430] hover:text-[#2B62F6]"
              >
                <div className="flex items-center gap-3">
                  <CheckSquare className="h-[18px] w-[18px]" />
                  <span>已完成</span>
                </div>
                <ChevronRight className="h-4 w-4 text-gray-300" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/documents?scope=approved_by_me')}
                className="flex w-full items-center justify-between py-3.5 text-sm text-[#1F2430] hover:text-[#2B62F6]"
              >
                <div className="flex items-center gap-3">
                  <FileCheck2 className="h-[18px] w-[18px]" />
                  <span>已审批</span>
                </div>
                <ChevronRight className="h-4 w-4 text-gray-300" />
              </button>
              <button
                type="button"
                onClick={() => openModal('repayments')}
                className="flex w-full items-center justify-between py-3.5 text-sm text-[#1F2430] hover:text-[#2B62F6]"
              >
                <div className="flex items-center gap-3">
                  <CircleDollarSign className="h-[18px] w-[18px]" />
                  <span>还款记录</span>
                </div>
                <ChevronRight className="h-4 w-4 text-gray-300" />
              </button>
            </div>
          </section>

          {/* 分组 2：企业与管理 */}
          <section className="rounded-2xl border border-[#EAEFF6] bg-white p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
            <h3 className="mb-3 text-sm font-semibold text-gray-400">企业与管理</h3>
            <div className="divide-y divide-[#F3F4F6]">
              <button
                type="button"
                onClick={() => openModal('contacts')}
                className="flex w-full items-center justify-between py-3.5 text-sm text-[#1F2430] hover:text-[#2B62F6]"
              >
                <div className="flex items-center gap-3">
                  <Contact className="h-[18px] w-[18px]" />
                  <span>企业通讯录</span>
                </div>
                <ChevronRight className="h-4 w-4 text-gray-300" />
              </button>
              <button
                type="button"
                onClick={() => openModal('delegation')}
                className="flex w-full items-center justify-between py-3.5 text-sm text-[#1F2430] hover:text-[#2B62F6]"
              >
                <div className="flex items-center gap-3">
                  <KeyRound className="h-[18px] w-[18px]" />
                  <span>委托授权</span>
                </div>
                <ChevronRight className="h-4 w-4 text-gray-300" />
              </button>
              <button
                type="button"
                onClick={() => openModal('export')}
                className="flex w-full items-center justify-between py-3.5 text-sm text-[#1F2430] hover:text-[#2B62F6]"
              >
                <div className="flex items-center gap-3">
                  <Upload className="h-[18px] w-[18px]" />
                  <span>导出管理</span>
                </div>
                <ChevronRight className="h-4 w-4 text-gray-300" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/documents?scope=trash')}
                className="flex w-full items-center justify-between py-3.5 text-sm text-[#1F2430] hover:text-[#2B62F6]"
              >
                <div className="flex items-center gap-3">
                  <Trash2 className="h-[18px] w-[18px]" />
                  <span>回收站</span>
                </div>
                <ChevronRight className="h-4 w-4 text-gray-300" />
              </button>
            </div>
          </section>

          {/* 分组 3：系统设置 */}
          <section className="rounded-2xl border border-[#EAEFF6] bg-white p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
            <h3 className="mb-3 text-sm font-semibold text-gray-400">系统与账号设置</h3>
            <div className="space-y-3 text-xs">
              <button
                type="button"
                onClick={() => openModal('settings')}
                className="flex w-full items-center justify-between rounded-xl border border-gray-200 px-3 py-2.5 text-sm text-[#1F2430] hover:border-[#2B62F6]"
              >
                <span className="flex items-center gap-2 text-xs font-medium">
                  <Settings className="h-4 w-4" />
                  更多账号切换设置
                </span>
                <ChevronRight className="h-4 w-4 text-gray-400" />
              </button>

              <button
                type="button"
                onClick={() => {
                  logout();
                  navigate('/login');
                }}
                className="w-full rounded-xl border border-rose-200 bg-rose-50 py-2.5 font-medium text-rose-600 hover:bg-rose-100"
              >
                退出登录
              </button>
            </div>
          </section>
        </div>
      </div>

      {/* 子功能居中弹窗 */}
      {modal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setModal(null)}
        >
          <div
            className="max-h-[82vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#1F2430]">
                {modal === 'profile_edit' && '个人资料'}
                {modal === 'wallet' && '我的钱包'}
                {modal === 'yishang' && '易商卡'}
                {modal === 'invoice_title' && '企业开票信息'}
                {modal === 'travel_orders' && '商旅订单'}
                {modal === 'repayments' && '还款记录'}
                {modal === 'contacts' && '企业通讯录'}
                {modal === 'delegation' && '委托授权'}
                {modal === 'export' && '导出管理'}
                {modal === 'settings' && '切换演示账号'}
              </h3>
              <button type="button" onClick={() => setModal(null)}>
                <X className="h-4 w-4 text-gray-400" />
              </button>
            </div>

            {modal === 'profile_edit' && (
              <form onSubmit={handleSaveProfile} className="space-y-3 text-xs">
                <div>
                  <label className="mb-1 block text-gray-500">姓名</label>
                  <input
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full rounded-xl border border-gray-200 px-3 py-2 outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-gray-500">手机号</label>
                  <input
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full rounded-xl border border-gray-200 px-3 py-2 outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-gray-500">邮箱</label>
                  <input
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    className="w-full rounded-xl border border-gray-200 px-3 py-2 outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full rounded-xl bg-[#2B62F6] py-2.5 text-sm font-medium text-white"
                >
                  保存资料
                </button>
              </form>
            )}

            {modal === 'wallet' && (
              <div className="space-y-3 text-xs">
                <div className="rounded-2xl bg-gradient-to-r from-[#2B62F6] to-[#4F46E5] p-5 text-white">
                  <div className="opacity-80">钱包可用余额</div>
                  <div className="mt-1 text-3xl font-bold">
                    {formatYuan(displayUser?.walletBalance)}
                  </div>
                </div>
                <div className="rounded-xl bg-[#F7F9FC] p-4">
                  <div className="font-medium text-[#1F2430]">默认收款银行卡</div>
                  <div className="mt-1 text-gray-500">
                    {displayUser?.bankCardJson?.bankName || '招商银行'}（尾号{' '}
                    {displayUser?.bankCardJson?.cardNoTail || '6821'}）
                  </div>
                </div>
              </div>
            )}

            {modal === 'yishang' && (
              <div className="rounded-2xl bg-gradient-to-r from-[#EF4444] to-[#F97316] p-5 text-xs text-white">
                <div className="flex justify-between">
                  <span>合思企业易商卡</span>
                  <span>{overview?.config.yishangCard?.status || '已激活'}</span>
                </div>
                <div className="mt-4 text-xl font-semibold tracking-wider">
                  {overview?.config.yishangCard?.cardNo || '6225 **** **** 8820'}
                </div>
                <div className="mt-4 flex justify-between opacity-90">
                  <span>月额度：{formatYuan(overview?.config.yishangCard?.monthlyLimit || 20000)}</span>
                  <span>可用：{formatYuan(overview?.config.yishangCard?.availableLimit || 18500)}</span>
                </div>
              </div>
            )}

            {modal === 'invoice_title' && (
              <div className="space-y-2.5 text-xs">
                {[
                  { label: '公司抬头', val: overview?.config.invoiceTitle?.companyName || '土溪科技有限公司' },
                  { label: '纳税人识别号', val: overview?.config.invoiceTitle?.taxNo || '91110108MA01TUXI88' },
                  { label: '地址电话', val: `${overview?.config.invoiceTitle?.address || ''} ${overview?.config.invoiceTitle?.phone || ''}` },
                  { label: '开户行及账号', val: `${overview?.config.invoiceTitle?.bankName || ''} ${overview?.config.invoiceTitle?.bankAccount || ''}` },
                ].map((row) => (
                  <div
                    key={row.label}
                    className="flex items-center justify-between rounded-xl bg-[#F7F9FC] p-3"
                  >
                    <div className="pr-2">
                      <div className="text-gray-400">{row.label}</div>
                      <div className="mt-0.5 font-medium text-[#1F2430]">{row.val}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText(row.val)}
                      className="rounded-lg bg-white p-1.5 text-[#2B62F6] shadow-xs"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {modal === 'travel_orders' && (
              <div className="space-y-2.5 text-xs">
                {orders.length === 0 ? (
                  <div className="py-6 text-center text-gray-400">暂无商旅订单或咨询记录</div>
                ) : (
                  orders.map((o) => (
                    <div key={o.id} className="rounded-xl bg-[#F7F9FC] p-3.5">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-[#1F2430]">{o.title}</span>
                        <span className="font-semibold text-[#2B62F6]">{formatYuan(o.amount)}</span>
                      </div>
                      <div className="mt-1 flex justify-between text-[11px] text-gray-400">
                        <span>{o.status}</span>
                        <span>{formatDateShort(o.createdAt)}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {modal === 'repayments' && (
              <div className="space-y-2 text-xs">
                {(overview?.config.repayments || []).length === 0 ? (
                  <div className="py-6 text-center text-gray-400">暂无还款记录</div>
                ) : (
                  overview!.config.repayments.map((r) => (
                    <div key={r.id} className="flex items-center justify-between rounded-xl bg-[#F7F9FC] p-3.5">
                      <div>
                        <div className="font-medium text-[#1F2430]">借款单 {r.loanDocNo}</div>
                        <div className="text-[11px] text-gray-400">
                          {r.repaidAt} · {r.method}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-semibold text-[#1F2430]">{formatYuan(r.amount)}</div>
                        <span className="text-[10px] text-emerald-600">{r.status}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {modal === 'contacts' && (
              <div className="space-y-2 text-xs">
                {contacts.map((c) => (
                  <div key={c.id} className="flex items-center justify-between rounded-xl bg-[#F7F9FC] p-3.5">
                    <div>
                      <div className="font-medium text-[#1F2430]">
                        {c.name} · <span className="text-gray-500">{c.title}</span>
                      </div>
                      <div className="text-[11px] text-gray-400">
                        {c.department} · {c.phone || '-'}
                      </div>
                    </div>
                    <span className="text-[11px] text-[#2B62F6]">{c.username}</span>
                  </div>
                ))}
              </div>
            )}

            {modal === 'delegation' && (
              <div className="space-y-3 text-xs">
                <label className="flex items-center justify-between rounded-xl bg-[#F7F9FC] p-3">
                  <span className="font-medium text-[#1F2430]">启用审批委托授权</span>
                  <input
                    type="checkbox"
                    checked={delegateEnabled}
                    onChange={(e) => setDelegateEnabled(e.target.checked)}
                    className="h-4 w-4 accent-[#2B62F6]"
                  />
                </label>
                <div>
                  <label className="mb-1 block text-gray-500">受托人</label>
                  <select
                    value={delegateName}
                    onChange={(e) => setDelegateName(e.target.value)}
                    className="w-full rounded-xl border border-gray-200 px-3 py-2 outline-none"
                  >
                    {contacts.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}（{c.department}）
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={handleSaveDelegation}
                  className="w-full rounded-xl bg-[#2B62F6] py-2.5 text-sm font-medium text-white"
                >
                  保存委托配置
                </button>
              </div>
            )}

            {modal === 'export' && (
              <div className="space-y-3 text-xs">
                <p className="rounded-xl bg-[#F7F9FC] p-4 text-gray-600">
                  支持一键导出当前账号权限范围内所有非回收站单据明细（含单号、类型、金额、状态、部门及打印标记）。
                </p>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="w-full rounded-xl bg-[#2B62F6] py-2.5 text-sm font-medium text-white"
                >
                  导出报销台账 CSV
                </button>
              </div>
            )}

            {modal === 'settings' && (
              <div className="grid grid-cols-3 gap-2 text-xs">
                {[
                  { u: 'liujinyong', label: '刘金镛(员工)' },
                  { u: 'manager', label: '张明(主管)' },
                  { u: 'finance', label: '王芳(财务)' },
                ].map((item) => (
                  <button
                    key={item.u}
                    type="button"
                    onClick={async () => {
                      await switchDemo(item.u);
                      setModal(null);
                      loadOverview();
                      showToast(`已切换为 ${item.label}`, 'success');
                    }}
                    className="rounded-xl border border-gray-200 bg-[#F7F9FC] py-3 font-medium hover:border-[#2B62F6] hover:text-[#2B62F6]"
                  >
                    {item.label}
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
