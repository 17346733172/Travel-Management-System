import React, { useEffect, useState } from 'react';
import { Printer, RotateCcw, Trash2, CheckCircle2, XCircle, CreditCard } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { approvalsApi, documentsApi } from '../api/services';
import { MobileShell } from '../components/MobileShell';
import { TopBar } from '../components/TopBar';
import { useToastStore } from '../components/Toast';
import { useAuthStore } from '../stores/useAuthStore';
import type { DocumentItem } from '../types';
import { formatDateShort, formatYuan } from '../utils/money';

export const DocumentDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const showToast = useToastStore((s) => s.show);

  const [doc, setDoc] = useState<DocumentItem | null>(null);
  const [comment, setComment] = useState('');
  const [loading, setLoading] = useState(true);

  const loadDetail = async () => {
    if (!id) return;
    setLoading(true);
    try {
      const data = await documentsApi.getOne(id);
      setDoc(data);
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDetail();
  }, [id]);

  const handleAction = async (action: 'APPROVE' | 'REJECT' | 'PAY') => {
    if (!doc) return;
    try {
      await approvalsApi.action(doc.id, action, comment);
      const label = action === 'APPROVE' ? '已同意' : action === 'REJECT' ? '已驳回' : '已确认打款';
      showToast(label, 'success');
      setComment('');
      loadDetail();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const handlePrint = async () => {
    if (!doc) return;
    try {
      await documentsApi.markPrinted(doc.id);
      showToast('已标记打印完成', 'success');
      loadDetail();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const handleTrash = async () => {
    if (!doc) return;
    try {
      await documentsApi.softDelete(doc.id);
      showToast('已移入回收站', 'success');
      navigate(-1);
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const handleRestore = async () => {
    if (!doc) return;
    try {
      await documentsApi.restore(doc.id);
      showToast('已从回收站恢复', 'success');
      loadDetail();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const handlePermanentDelete = async () => {
    if (!doc) return;
    try {
      await documentsApi.permanentDelete(doc.id);
      showToast('单据已彻底删除', 'success');
      navigate(-1);
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const canApprove =
    doc &&
    !doc.deletedAt &&
    doc.status === 'PENDING_APPROVAL' &&
    (doc.currentApproverId === user?.id || user?.role !== 'EMPLOYEE');

  const canPay =
    doc &&
    !doc.deletedAt &&
    doc.status === 'PENDING_PAYMENT' &&
    (user?.role === 'FINANCE' || doc.currentApproverId === user?.id);

  return (
    <MobileShell>
      <TopBar title="单据详情与审批" showBack />

      {loading ? (
        <div className="py-12 text-center text-xs text-gray-400">加载中...</div>
      ) : !doc ? (
        <div className="py-12 text-center text-xs text-gray-400">未找到单据</div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* 左 8 列：单据信息 + 关联发票 */}
          <div className="space-y-5 lg:col-span-8">
            <section className="rounded-2xl border border-[#EAEFF6] bg-white p-6 shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
              <div className="flex items-start justify-between">
                <div>
                  <span className="rounded bg-blue-50 px-2.5 py-1 text-xs font-medium text-[#2B62F6]">
                    {doc.templateLabel}
                  </span>
                  <h2 className="mt-3 text-xl font-bold text-[#1F2430]">{doc.title}</h2>
                  <p className="mt-1 text-xs text-gray-400">单据编号：{doc.docNo}</p>
                </div>
                <div className="text-right">
                  <div className="text-2xl font-bold text-[#2B62F6]">{formatYuan(doc.amount)}</div>
                  <span className="mt-1.5 inline-block rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-[#2E3750]">
                    {doc.statusLabel}
                  </span>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-4 border-t border-gray-100 pt-4 text-xs text-gray-600 sm:grid-cols-4">
                <div>
                  <div className="text-gray-400">申请人</div>
                  <div className="mt-1 font-medium text-[#1F2430]">{doc.applicant?.name}</div>
                </div>
                <div>
                  <div className="text-gray-400">所属部门</div>
                  <div className="mt-1 font-medium text-[#1F2430]">{doc.applicant?.department}</div>
                </div>
                <div>
                  <div className="text-gray-400">申请日期</div>
                  <div className="mt-1 font-medium text-[#1F2430]">{formatDateShort(doc.createdAt)}</div>
                </div>
                <div>
                  <div className="text-gray-400">打印状态</div>
                  <div className="mt-1 font-medium text-[#1F2430]">
                    {doc.isPrinted ? '已打印归档' : '未打印'}
                  </div>
                </div>
              </div>

              {doc.formData && Object.keys(doc.formData).length > 0 && (
                <div className="mt-4 space-y-1.5 rounded-xl bg-[#F7F9FC] p-4 text-xs text-gray-600">
                  {doc.formData.city && <div>出差城市：{String(doc.formData.city)}</div>}
                  {doc.formData.startDate && (
                    <div>
                      起止日期：{String(doc.formData.startDate)} 至 {String(doc.formData.endDate || '')}
                    </div>
                  )}
                  {doc.formData.reason && <div>费用事由：{String(doc.formData.reason)}</div>}
                </div>
              )}
            </section>

            {/* 关联发票 */}
            <section className="rounded-2xl border border-[#EAEFF6] bg-white p-6 shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
              <h3 className="mb-3 text-sm font-semibold text-[#1F2430]">关联发票明细</h3>
              {!doc.invoices || doc.invoices.length === 0 ? (
                <div className="py-4 text-xs text-gray-400">该单据未关联电子发票</div>
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {doc.invoices.map((inv) => (
                    <div
                      key={inv.id}
                      className="flex items-center justify-between rounded-xl bg-[#F7F9FC] p-3.5 text-xs"
                    >
                      <div>
                        <div className="font-medium text-[#1F2430]">{inv.sellerName}</div>
                        <div className="mt-0.5 text-[11px] text-gray-400">
                          {inv.invoiceTypeLabel} · {inv.invoiceNo}
                        </div>
                      </div>
                      <span className="font-semibold text-[#1F2430]">{formatYuan(inv.amount)}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* 右 4 列：审批流转时间轴与操作台 */}
          <div className="space-y-5 lg:col-span-4">
            <section className="rounded-2xl border border-[#EAEFF6] bg-white p-6 shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
              <h3 className="mb-4 text-sm font-semibold text-[#1F2430]">审批流转记录</h3>
              <div className="space-y-4 border-l-2 border-[#E5E7EB] pl-3.5">
                {(doc.approvalLogs || []).map((log) => (
                  <div key={log.id} className="relative text-xs">
                    <span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full bg-[#2B62F6]" />
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#1F2430]">
                        {log.approver?.name} · {log.actionLabel}
                      </span>
                      <span className="text-[10px] text-gray-400">
                        {log.createdAt.slice(0, 16).replace('T', ' ')}
                      </span>
                    </div>
                    {log.comment && <p className="mt-1 text-gray-500">{log.comment}</p>}
                  </div>
                ))}
              </div>
            </section>

            {(canApprove || canPay) && (
              <section className="space-y-3 rounded-2xl border border-[#EAEFF6] bg-white p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
                <div className="text-sm font-semibold text-[#1F2430]">审批与支付处理</div>
                <input
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="填写审批或打款备注（选填）"
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs outline-none focus:border-[#2B62F6]"
                />
                <div className="flex gap-2">
                  {canApprove && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleAction('REJECT')}
                        className="flex flex-1 items-center justify-center gap-1 rounded-xl border border-rose-200 bg-rose-50 py-2.5 text-xs font-semibold text-rose-600 hover:bg-rose-100"
                      >
                        <XCircle className="h-4 w-4" />
                        驳回
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAction('APPROVE')}
                        className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-[#2B62F6] py-2.5 text-xs font-semibold text-white hover:bg-[#1E50DB]"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        同意审批
                      </button>
                    </>
                  )}
                  {canPay && (
                    <button
                      type="button"
                      onClick={() => handleAction('PAY')}
                      className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-emerald-600 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <CreditCard className="h-4 w-4" />
                      确认打款完成
                    </button>
                  )}
                </div>
              </section>
            )}

            <section className="flex gap-2">
              {!doc.deletedAt ? (
                <>
                  {!doc.isPrinted && (
                    <button
                      type="button"
                      onClick={handlePrint}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-gray-200 bg-white py-2.5 text-xs font-medium text-[#2E3750] hover:border-amber-400"
                    >
                      <Printer className="h-4 w-4 text-amber-500" />
                      标记已打印
                    </button>
                  )}
                  {doc.applicantId === user?.id && (
                    <button
                      type="button"
                      onClick={handleTrash}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-white py-2.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="h-4 w-4" />
                      移入回收站
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleRestore}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#2B62F6] py-2.5 text-xs font-medium text-white"
                  >
                    <RotateCcw className="h-4 w-4" />
                    恢复单据
                  </button>
                  <button
                    type="button"
                    onClick={handlePermanentDelete}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-rose-600 py-2.5 text-xs font-medium text-white"
                  >
                    <Trash2 className="h-4 w-4" />
                    彻底删除
                  </button>
                </>
              )}
            </section>
          </div>
        </div>
      )}
    </MobileShell>
  );
};
