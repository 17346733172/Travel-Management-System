import React, { useEffect, useState } from 'react';
import { Check, Sparkles } from 'lucide-react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { documentsApi, invoicesApi, profileApi } from '../api/services';
import { MobileShell } from '../components/MobileShell';
import { TopBar } from '../components/TopBar';
import { useToastStore } from '../components/Toast';
import type { AiPrefillPayload, ExpenseCategory, InvoiceItem, TemplateType } from '../types';
import { formatYuan, sumMoney } from '../utils/money';

export const DocumentFormPage: React.FC = () => {
  const { templateType } = useParams<{ templateType: TemplateType }>();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const showToast = useToastStore((s) => s.show);

  const aiPrefill = (location.state as { aiPrefill?: AiPrefillPayload } | null)?.aiPrefill;
  const category = (searchParams.get('category') as ExpenseCategory) || aiPrefill?.category || 'PERSONAL';
  const label = searchParams.get('label') || aiPrefill?.label || '费用单据';

  const [title, setTitle] = useState(
    aiPrefill?.title || `${label} - ${new Date().toISOString().slice(5, 10)}`,
  );
  const [amount, setAmount] = useState(aiPrefill?.amount || '');
  const [reason, setReason] = useState(aiPrefill?.reason || '');
  const [city, setCity] = useState(aiPrefill?.city || '');
  const [startDate, setStartDate] = useState(
    aiPrefill?.startDate || new Date().toISOString().slice(0, 10),
  );
  const [endDate, setEndDate] = useState(
    aiPrefill?.endDate || new Date().toISOString().slice(0, 10),
  );

  const [unusedInvoices, setUnusedInvoices] = useState<InvoiceItem[]>([]);
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<string[]>([]);
  const [contacts, setContacts] = useState<Array<{ id: string; name: string; department: string }>>([]);
  const [ccUserIds, setCcUserIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const isTravel = templateType === 'TRAVEL_EXPENSE' || templateType === 'TRAVEL_REQUEST';
  const isExpenseWithInvoice =
    templateType === 'TRAVEL_EXPENSE' ||
    templateType === 'DAILY_EXPENSE' ||
    templateType === 'TEAM_BUILDING_EXPENSE';

  useEffect(() => {
    if (isExpenseWithInvoice) {
      invoicesApi.list('UNUSED').then(setUnusedInvoices).catch(() => {});
    }
    profileApi.contacts().then(setContacts).catch(() => {});
  }, [isExpenseWithInvoice]);

  const toggleInvoice = (inv: InvoiceItem) => {
    setSelectedInvoiceIds((prev) => {
      const next = prev.includes(inv.id) ? prev.filter((id) => id !== inv.id) : [...prev, inv.id];
      const pickedAmounts = unusedInvoices
        .filter((item) => next.includes(item.id))
        .map((item) => item.amount);
      if (pickedAmounts.length > 0) {
        setAmount(sumMoney(pickedAmounts));
      }
      return next;
    });
  };

  const toggleCc = (id: string) => {
    setCcUserIds((prev) => (prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!templateType) return;
    setSubmitting(true);
    try {
      const doc = await documentsApi.create({
        templateType,
        category,
        title,
        amount,
        invoiceIds: selectedInvoiceIds,
        ccUserIds,
        formData: {
          reason,
          ...(isTravel ? { city, startDate, endDate } : {}),
        },
      });
      showToast('单据提交成功，已进入审批流程', 'success');
      navigate(`/documents/${doc.id}`);
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <MobileShell>
      <TopBar title={`填写${label}`} showBack />

      {aiPrefill && (
        <div className="mx-auto mb-4 flex max-w-3xl items-center gap-2 rounded-xl border border-[#DCE6FF] bg-[#F4F8FF] px-4 py-2.5 text-xs text-[#2B62F6]">
          <Sparkles className="h-4 w-4 shrink-0" />
          <span>已由「精智商旅 AI 助手」为您自动预填以下字段，请核对后提交审批。</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="mx-auto max-w-3xl space-y-5">
        <section className="rounded-2xl border border-[#EAEFF6] bg-white p-6 shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
          <h2 className="mb-4 text-sm font-semibold text-[#1F2430]">单据基本信息</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-gray-600">单据标题 *</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm outline-none focus:border-[#2B62F6]"
                required
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-gray-600">单据金额（元）*</label>
              <input
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="例如 580.00"
                className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm font-semibold text-[#2B62F6] outline-none focus:border-[#2B62F6]"
                required
              />
            </div>

            {isTravel && (
              <>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-gray-600">出差城市</label>
                  <input
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="如：上海、深圳"
                    className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm outline-none focus:border-[#2B62F6]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-gray-600">开始日期</label>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-xs outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-gray-600">结束日期</label>
                    <input
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-xs outline-none"
                    />
                  </div>
                </div>
              </>
            )}

            <div className="md:col-span-2">
              <label className="mb-1.5 block text-xs font-medium text-gray-600">费用事由说明</label>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={3}
                placeholder="填写出差背景、采购用途或团建说明"
                className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm outline-none focus:border-[#2B62F6]"
              />
            </div>
          </div>
        </section>

        {/* 关联发票夹 */}
        {isExpenseWithInvoice && (
          <section className="rounded-2xl border border-[#EAEFF6] bg-white p-6 shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm font-semibold text-[#1F2430]">关联未使用发票</span>
              <span className="text-xs text-gray-400">勾选后自动汇总金额</span>
            </div>
            {unusedInvoices.length === 0 ? (
              <div className="py-3 text-xs text-gray-400">暂无未使用发票，可直接填写金额提交</div>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {unusedInvoices.map((inv) => {
                  const checked = selectedInvoiceIds.includes(inv.id);
                  return (
                    <button
                      key={inv.id}
                      type="button"
                      onClick={() => toggleInvoice(inv)}
                      className={`flex w-full items-center justify-between rounded-xl border p-3 text-left text-xs ${
                        checked
                          ? 'border-[#2B62F6] bg-[#EFF5FF]'
                          : 'border-gray-100 bg-[#F9FAFB] hover:border-gray-300'
                      }`}
                    >
                      <div>
                        <div className="font-medium text-[#1F2430]">{inv.sellerName}</div>
                        <div className="text-[11px] text-gray-400">
                          {inv.invoiceTypeLabel} · {inv.invoiceNo}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[#1F2430]">{formatYuan(inv.amount)}</span>
                        <span
                          className={`flex h-4 w-4 items-center justify-center rounded-full ${
                            checked ? 'bg-[#2B62F6] text-white' : 'border border-gray-300 bg-white'
                          }`}
                        >
                          {checked && <Check className="h-3 w-3" />}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* 抄送人 */}
        <section className="rounded-2xl border border-[#EAEFF6] bg-white p-6 shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
          <div className="mb-3 text-sm font-semibold text-[#1F2430]">抄送给（可选）</div>
          <div className="flex flex-wrap gap-2">
            {contacts.map((c) => {
              const selected = ccUserIds.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => toggleCc(c.id)}
                  className={`rounded-full px-3.5 py-1.5 text-xs transition ${
                    selected ? 'bg-[#2B62F6] text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  {c.name}（{c.department}）
                </button>
              );
            })}
          </div>
        </section>

        <div className="flex justify-end gap-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="rounded-xl border border-gray-200 bg-white px-6 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-50"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-xl bg-[#2B62F6] px-8 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#1E50DB] disabled:opacity-60"
          >
            {submitting ? '提交中...' : '提交审批'}
          </button>
        </div>
      </form>
    </MobileShell>
  );
};
