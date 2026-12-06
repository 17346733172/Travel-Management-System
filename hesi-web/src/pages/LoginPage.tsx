import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, User as UserIcon, CheckCircle2 } from 'lucide-react';
import { useAuthStore } from '../stores/useAuthStore';
import { useToastStore } from '../components/Toast';

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const { login, loading } = useAuthStore();
  const showToast = useToastStore((s) => s.show);

  const [username, setUsername] = useState('liujinyong');
  const [password, setPassword] = useState('123456');
  const [errorText, setErrorText] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText('');
    try {
      await login(username.trim(), password);
      showToast('登录成功', 'success');
      navigate('/');
    } catch (err) {
      setErrorText((err as Error).message);
    }
  };

  return (
    <div className="flex min-h-screen w-full bg-[#F4F6FA]">
      {/* 左侧 PC 品牌展示区 */}
      <div className="hidden flex-1 flex-col justify-between bg-gradient-to-br from-[#1E40AF] via-[#2B62F6] to-[#4F46E5] p-12 text-white lg:flex">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-lg font-bold tracking-wide text-[#2B62F6] shadow">
            HS
          </div>
          <div>
            <div className="text-xl font-bold">企业费控报销平台</div>
            <div className="text-xs text-blue-100">HS Enterprise Expense & Travel Cloud</div>
          </div>
        </div>

        <div className="max-w-lg space-y-6">
          <h2 className="text-4xl font-bold leading-tight">
            无需报销 · 敏捷费控
            <br />
            让业财融合更高效
          </h2>
          <p className="text-sm leading-relaxed text-blue-100">
            覆盖员工消费报销、多级动态审批、发票唯一查重、部门预算实时管控与企业商旅一站式预定。
          </p>
          <div className="grid grid-cols-2 gap-3 pt-2 text-xs">
            {[
              '7 大个人与部门单据模板',
              '发票唯一索引自动防重',
              '多维度趋势与预算报表',
              'React + NestJS + PostgreSQL',
            ].map((item) => (
              <div key={item} className="flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="text-xs text-blue-200">© 2026 费控报销系统 · 严格前后端分离架构</div>
      </div>

      {/* 右侧登录卡片区 */}
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="w-full max-w-[420px] rounded-2xl border border-[#EAEFF6] bg-white p-8 shadow-sm">
          <div>
            <h1 className="text-2xl font-bold text-[#1F2430]">欢迎登录</h1>
            <p className="mt-1 text-xs text-gray-500">输入账号和密码进入工作台</p>
          </div>

          <form onSubmit={handleSubmit} className="mt-7 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-gray-600">账号</label>
              <div className="flex items-center rounded-xl border border-gray-200 bg-[#F7F9FC] px-3 py-2.5 focus-within:border-[#2B62F6]">
                <UserIcon className="mr-2 h-4 w-4 text-gray-400" />
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="请输入用户名"
                  className="w-full bg-transparent text-sm text-[#1F2430] outline-none"
                  required
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-gray-600">密码</label>
              <div className="flex items-center rounded-xl border border-gray-200 bg-[#F7F9FC] px-3 py-2.5 focus-within:border-[#2B62F6]">
                <Lock className="mr-2 h-4 w-4 text-gray-400" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="请输入密码"
                  className="w-full bg-transparent text-sm text-[#1F2430] outline-none"
                  required
                />
              </div>
            </div>

            {errorText && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-600">
                {errorText}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="mt-2 w-full rounded-xl bg-[#2B62F6] py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1E50DB] disabled:opacity-60"
            >
              {loading ? '正在登录...' : '登 录'}
            </button>
          </form>

          <div className="mt-6 rounded-2xl bg-[#F4F6FA] p-4">
            <div className="mb-2 text-xs font-medium text-gray-600">
              快速填入演示账号（密码均为 123456）
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[
                { u: 'liujinyong', label: '刘金镛 · 员工' },
                { u: 'manager', label: '张明 · 主管' },
                { u: 'finance', label: '王芳 · 财务' },
              ].map((acc) => (
                <button
                  key={acc.u}
                  type="button"
                  onClick={() => {
                    setUsername(acc.u);
                    setPassword('123456');
                  }}
                  className="rounded-lg border border-gray-200 bg-white py-2 text-[11px] font-medium text-[#2E3750] hover:border-[#2B62F6] hover:text-[#2B62F6]"
                >
                  {acc.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
