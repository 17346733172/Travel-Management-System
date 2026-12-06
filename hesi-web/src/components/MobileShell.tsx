import React, { useState } from 'react';
import {
  Home,
  BarChart3,
  Plus,
  ShoppingBag,
  User,
  FileText,
  Clock,
  CreditCard,
  Trash2,
  Headphones,
  MessageSquareMore,
  Menu,
  X,
} from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../stores/useAuthStore';
import { useToastStore } from './Toast';

interface MobileShellProps {
  children: React.ReactNode;
  hideTabBar?: boolean;
}

const ROLE_LABELS: Record<string, string> = {
  EMPLOYEE: '员工',
  MANAGER: '主管',
  FINANCE: '财务',
};

export const MobileShell: React.FC<MobileShellProps> = ({ children }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, switchDemo } = useAuthStore();
  const showToast = useToastStore((s) => s.show);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [topModal, setTopModal] = useState<'support' | 'messages' | null>(null);

  const mainNav = [
    { path: '/', label: '首页工作台', icon: Home },
    { path: '/reports', label: '费用与预算报表', icon: BarChart3 },
    { path: '/order', label: '订购 · 合思商旅', icon: ShoppingBag },
    { path: '/profile', label: '个人中心', icon: User },
  ];

  const shortcutNav = [
    { path: '/documents?scope=mine', label: '我的单据', icon: FileText },
    { path: '/documents?scope=pending_approval', label: '待我审批', icon: Clock },
    { path: '/documents?scope=to_pay', label: '待我支付', icon: CreditCard },
    { path: '/documents?scope=trash', label: '回收站', icon: Trash2 },
  ];

  const handleQuickRoleSwitch = async (username: string) => {
    try {
      await switchDemo(username);
      showToast('已切换演示身份', 'success');
      window.location.reload();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const isNavActive = (path: string) => {
    if (path.includes('?')) {
      return `${location.pathname}${location.search}` === path;
    }
    if (path === '/') return location.pathname === '/';
    return location.pathname.startsWith(path);
  };

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col justify-between bg-white">
      <div>
        {/* 品牌 Logo */}
        <div
          onClick={() => {
            navigate('/');
            setMobileMenuOpen(false);
          }}
          className="flex cursor-pointer items-center gap-3 border-b border-[#EEF2F7] px-5 py-4"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#2B62F6] text-sm font-bold tracking-wide text-white shadow-sm">
            HS
          </div>
          <div>
            <div className="text-base font-bold tracking-tight text-[#1F2430]">HS</div>
            <div className="text-[11px] text-gray-400">费控报销与业财平台</div>
          </div>
        </div>

        {/* 主按钮：新建单据 */}
        <div className="px-4 pt-4">
          <button
            type="button"
            onClick={() => {
              navigate('/create');
              setMobileMenuOpen(false);
            }}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#2B62F6] py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1E50DB] active:scale-[0.99]"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
            <span>新建单据</span>
          </button>
        </div>

        {/* 主功能导航 */}
        <div className="mt-5 px-3">
          <div className="mb-1.5 px-3 text-[11px] font-medium text-gray-400">核心模块</div>
          <div className="space-y-1">
            {mainNav.map((item) => {
              const Icon = item.icon;
              const active = isNavActive(item.path);
              return (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => {
                    navigate(item.path);
                    setMobileMenuOpen(false);
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition ${
                    active
                      ? 'bg-[#EEF4FF] font-semibold text-[#2B62F6]'
                      : 'text-[#4B5563] hover:bg-[#F5F7FB] hover:text-[#1F2430]'
                  }`}
                >
                  <Icon className="h-[18px] w-[18px]" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 快捷单据视图 */}
        <div className="mt-6 px-3">
          <div className="mb-1.5 px-3 text-[11px] font-medium text-gray-400">单据快捷视图</div>
          <div className="space-y-1">
            {shortcutNav.map((item) => {
              const Icon = item.icon;
              const active = isNavActive(item.path);
              return (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => {
                    navigate(item.path);
                    setMobileMenuOpen(false);
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-[13px] transition ${
                    active
                      ? 'bg-[#EEF4FF] font-semibold text-[#2B62F6]'
                      : 'text-[#6B7280] hover:bg-[#F5F7FB] hover:text-[#1F2430]'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 侧边栏底部用户信息 */}
      {user && (
        <div className="border-t border-[#EEF2F7] p-4">
          <button
            type="button"
            onClick={() => {
              navigate('/profile');
              setMobileMenuOpen(false);
            }}
            className="flex w-full items-center gap-3 rounded-xl bg-[#F7F9FC] p-2.5 text-left transition hover:bg-[#EEF4FF]"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#2E3750] text-sm font-semibold text-white">
              {user.name.slice(0, 1)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold text-[#1F2430]">{user.name}</div>
              <div className="truncate text-[11px] text-gray-500">
                {user.department} · {ROLE_LABELS[user.role] || user.role}
              </div>
            </div>
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex min-h-screen w-full bg-[#F4F6FA]">
      {/* 桌面端固定左侧边栏 */}
      <aside className="sticky top-0 hidden h-screen w-[236px] shrink-0 border-r border-[#EAEFF6] bg-white lg:block">
        {renderSidebarContent()}
      </aside>

      {/* 移动端抽屉侧边栏 */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-black/40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div className="h-full w-[240px] bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
            {renderSidebarContent()}
          </div>
        </div>
      )}

      {/* 右侧主区 */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* 顶部全宽工具栏 */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-[#EAEFF6] bg-white px-4 lg:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-[#2E3750] hover:bg-gray-100 lg:hidden"
              aria-label="打开菜单"
            >
              <Menu className="h-5 w-5" />
            </button>
          </div>

          <div className="flex items-center gap-3">
            {/* 身份切换胶囊 */}
            {user && (
              <div className="hidden items-center gap-1 rounded-xl bg-[#F4F6FA] p-1 md:flex">
                {[
                  { u: 'liujinyong', label: '刘金镛·员工' },
                  { u: 'manager', label: '张明·主管' },
                  { u: 'finance', label: '王芳·财务' },
                ].map((item) => (
                  <button
                    key={item.u}
                    type="button"
                    onClick={() => handleQuickRoleSwitch(item.u)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                      user.username === item.u
                        ? 'bg-white text-[#2B62F6] shadow-xs'
                        : 'text-gray-600 hover:text-[#1F2430]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => setTopModal('support')}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-[#4B5563] hover:bg-gray-100"
              title="在线客服"
            >
              <Headphones className="h-[18px] w-[18px]" />
            </button>
            <button
              type="button"
              onClick={() => setTopModal('messages')}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-[#4B5563] hover:bg-gray-100"
              title="消息通知"
            >
              <MessageSquareMore className="h-[18px] w-[18px]" />
            </button>
          </div>
        </header>

        {/* 主内容区域 */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 lg:p-6">{children}</main>
      </div>

      {/* 客服 / 消息弹窗 */}
      {topModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setTopModal(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#1F2430]">
                {topModal === 'support' ? '合思企业服务支持' : '系统消息通知'}
              </h2>
              <button
                type="button"
                onClick={() => setTopModal(null)}
                className="rounded-full p-1 text-gray-400 hover:bg-gray-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {topModal === 'support' ? (
              <div className="space-y-3 text-sm text-gray-600">
                <div className="rounded-xl bg-[#F4F6FA] p-4">
                  <div className="font-medium text-[#1F2430]">专属实施与财务顾问</div>
                  <p className="mt-1 text-xs text-gray-500">工作时间：周一至周日 08:30 - 20:30</p>
                  <p className="mt-1 text-xs font-medium text-[#2B62F6]">服务热线：400-990-2026</p>
                </div>
                <div className="rounded-xl border border-gray-100 p-4 text-xs leading-relaxed text-gray-500">
                  支持咨询范围：发票查重规则配置、多级审批流设置、部门预算管控及合思商旅开通。
                </div>
              </div>
            ) : (
              <div className="space-y-2.5 text-sm">
                <div className="rounded-xl bg-[#F4F6FA] p-4">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-[#1F2430]">审批流转提醒</span>
                    <span className="text-xs text-gray-400">刚刚</span>
                  </div>
                  <p className="mt-1 text-xs text-gray-500">
                    可在顶部右上角切换「员工 / 主管 / 财务」身份，单人即可体验完整提交、审批与打款闭环。
                  </p>
                </div>
                <div className="rounded-xl bg-[#F4F6FA] p-4">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-[#1F2430]">发票防重校验已启用</span>
                    <span className="text-xs text-gray-400">系统公告</span>
                  </div>
                  <p className="mt-1 text-xs text-gray-500">
                    系统已对发票号码启用唯一查重，防止同一张发票被重复报销。
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
