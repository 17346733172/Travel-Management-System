import React, { useEffect, useState } from 'react';
import { Search, Download, Plus } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { documentsApi } from '../api/services';
import { EmptyDocumentSvg } from '../components/EmptyDocumentSvg';
import { MobileShell } from '../components/MobileShell';
import { TopBar } from '../components/TopBar';
import { useToastStore } from '../components/Toast';
import type { DocumentItem, DocumentListScope } from '../types';
import { formatDateShort, formatYuan } from '../utils/money';

const SCOPE_TITLE: Record<DocumentListScope, string> = {
  mine: '我的单据',
  pending_approval: '待我审批',
  requests: '申请事项',
  to_print: '待我打印',
  cc_me: '抄送我的',
  to_pay: '待我支付',
  completed: '已完成',
  approved_by_me: '已审批',
  trash: '回收站',
};

const STATUS_BADGE: Record<string, string> = {
  DRAFT: 'bg-gray-100 text-gray-600',
  PENDING_APPROVAL: 'bg-amber-50 text-amber-600 border border-amber-200',
  PENDING_PAYMENT: 'bg-purple-50 text-purple-600 border border-purple-200',
  COMPLETED: 'bg-emerald-50 text-emerald-600 border border-emerald-200',
  REJECTED: 'bg-rose-50 text-rose-600 border border-rose-200',
};

export const DocumentListPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const showToast = useToastStore((s) => s.show);

  const scope = (searchParams.get('scope') as DocumentListScope) || 'mine';
  const [keyword, setKeyword] = useState('');
  const [docs, setDocs] = useState<DocumentItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadDocs = async (kw?: string) => {
    setLoading(true);
    try {
      const list = await documentsApi.list(scope, kw);
      setDocs(list);
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDocs();
  }, [scope]);

  const handleExport = async () => {
    try {
      const blob = await documentsApi.exportCsvBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `合思单据台账_${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('CSV 导出成功', 'success');
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  return (
    <MobileShell>
      <TopBar
        title={SCOPE_TITLE[scope] || '单据列表'}
        showBack
        rightSlot={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-xs font-medium text-[#1F2430] hover:border-[#2B62F6] hover:text-[#2B62F6]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>导出 CSV</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/create')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2B62F6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E50DB]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>新建单据</span>
            </button>
          </div>
        }
      />

      <div className="mb-4 rounded-2xl border border-[#EAEFF6] bg-white p-4 shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadDocs(keyword);
          }}
          className="flex max-w-md items-center gap-2"
        >
          <div className="flex flex-1 items-center rounded-xl bg-[#F4F5F7] px-3 py-2">
            <Search className="mr-2 h-4 w-4 text-gray-400" />
            <input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索单号或标题..."
              className="w-full bg-transparent text-xs outline-none"
            />
          </div>
          <button
            type="submit"
            className="rounded-xl bg-[#2B62F6] px-4 py-2 text-xs font-medium text-white"
          >
            查询
          </button>
        </form>
      </div>

      <section className="overflow-hidden rounded-2xl border border-[#EAEFF6] bg-white shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
        {loading ? (
          <div className="py-12 text-center text-xs text-gray-400">加载中...</div>
        ) : docs.length === 0 ? (
          <div className="py-10">
            <EmptyDocumentSvg text={`暂无${SCOPE_TITLE[scope] || '单据'}`} />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-gray-100 bg-[#F8FAFC] text-gray-500">
                <tr>
                  <th className="px-5 py-3 font-medium">单据编号</th>
                  <th className="px-5 py-3 font-medium">单据类型</th>
                  <th className="px-5 py-3 font-medium">标题</th>
                  <th className="px-5 py-3 font-medium">申请人 / 部门</th>
                  <th className="px-5 py-3 font-medium">金额</th>
                  <th className="px-5 py-3 font-medium">状态</th>
                  <th className="px-5 py-3 font-medium">创建时间</th>
                  <th className="px-5 py-3 text-right font-medium">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {docs.map((doc) => (
                  <tr
                    key={doc.id}
                    onClick={() => navigate(`/documents/${doc.id}`)}
                    className="cursor-pointer transition hover:bg-[#F5F8FF]"
                  >
                    <td className="px-5 py-3.5 font-mono text-gray-600">{doc.docNo}</td>
                    <td className="px-5 py-3.5">
                      <span className="rounded bg-blue-50 px-2 py-0.5 text-[#2B62F6]">
                        {doc.templateLabel}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 font-medium text-[#1F2430]">{doc.title}</td>
                    <td className="px-5 py-3.5 text-gray-500">
                      {doc.applicant?.name || '-'} · {doc.applicant?.department || '-'}
                    </td>
                    <td className="px-5 py-3.5 font-semibold text-[#1F2430]">
                      {formatYuan(doc.amount)}
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                          STATUS_BADGE[doc.status] || 'bg-gray-100 text-gray-600'
                        }`}
                      >
                        {doc.statusLabel}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-gray-400">{formatDateShort(doc.createdAt)}</td>
                    <td className="px-5 py-3.5 text-right font-medium text-[#2B62F6]">查看详情</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </MobileShell>
  );
};
