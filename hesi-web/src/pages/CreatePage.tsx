import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Search,
  Plane,
  BookOpen,
  Mail,
  Briefcase,
  ScanLine,
  FilePlus2,
  SearchCheck,
  ReceiptText,
  X,
  Trash2,
  ArrowRightCircle,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { invoicesApi, quickNotesApi } from '../api/services';
import { MobileShell } from '../components/MobileShell';
import { TopBar } from '../components/TopBar';
import { AiAssistantCard } from '../components/AiAssistantCard';
import { useToastStore } from '../components/Toast';
import type { ExpenseCategory, InvoiceItem, InvoiceType, QuickNoteItem, TemplateType } from '../types';
import { formatDateShort, formatYuan } from '../utils/money';

interface TemplateDef {
  type: TemplateType;
  category: ExpenseCategory;
  label: string;
  desc: string;
  bg: string;
  color: string;
  Icon: React.FC<{ className?: string }>;
}

const PERSONAL_TEMPLATES: TemplateDef[] = [
  { type: 'TRAVEL_EXPENSE', category: 'PERSONAL', label: '差旅报销单', desc: '出差机酒、高铁与补贴核销', bg: 'bg-[#E6F7FB]', color: 'text-[#06B6D4]', Icon: Plane },
  { type: 'TRAVEL_REQUEST', category: 'PERSONAL', label: '差旅申请单', desc: '出差行程与费用事前审批', bg: 'bg-[#EBF2FF]', color: 'text-[#3B82F6]', Icon: Plane },
  { type: 'PERSONAL_LOAN', category: 'PERSONAL', label: '个人借款单', desc: '因公临时借款及后续核销', bg: 'bg-[#FFF3E6]', color: 'text-[#F97316]', Icon: BookOpen },
  { type: 'DAILY_EXPENSE', category: 'PERSONAL', label: '日常报销单', desc: '办公、市内交通、餐饮与招待', bg: 'bg-[#E6FAF8]', color: 'text-[#14B8A6]', Icon: Mail },
];

const DEPARTMENT_TEMPLATES: TemplateDef[] = [
  { type: 'PETTY_CASH', category: 'DEPARTMENT', label: '备用金申请', desc: '部门日常周转备用金领用', bg: 'bg-[#FFF3E6]', color: 'text-[#F97316]', Icon: BookOpen },
  { type: 'TEAM_BUILDING_EXPENSE', category: 'DEPARTMENT', label: '团建报销', desc: '部门团建活动实际支出核销', bg: 'bg-[#E6FAF8]', color: 'text-[#14B8A6]', Icon: Mail },
  { type: 'TEAM_BUILDING_REQUEST', category: 'DEPARTMENT', label: '团建申请', desc: '部门团建方案与预算事前申请', bg: 'bg-[#EBF2FF]', color: 'text-[#2563EB]', Icon: Briefcase },
];

export const CreatePage: React.FC = () => {
  const navigate = useNavigate();
  const showToast = useToastStore((s) => s.show);

  const [keyword, setKeyword] = useState('');
  const [personalOpen, setPersonalOpen] = useState(true);
  const [deptOpen, setDeptOpen] = useState(true);

  const [toolModal, setToolModal] = useState<
    null | 'scan' | 'manual_invoice' | 'verify_tax' | 'quick_note'
  >(null);

  const [invNo, setInvNo] = useState('');
  const [invType, setInvType] = useState<InvoiceType>('E_VAT_NORMAL');
  const [sellerName, setSellerName] = useState('');
  const [sellerTaxNo, setSellerTaxNo] = useState('');
  const [invAmount, setInvAmount] = useState('');
  const [invDate, setInvDate] = useState(new Date().toISOString().slice(0, 10));
  const [myInvoices, setMyInvoices] = useState<InvoiceItem[]>([]);

  const [taxQuery, setTaxQuery] = useState('91110108MA01TUXI88');
  const [taxResult, setTaxResult] = useState<any>(null);

  const [notes, setNotes] = useState<QuickNoteItem[]>([]);
  const [noteType, setNoteType] = useState('市内交通');
  const [noteAmount, setNoteAmount] = useState('');
  const [noteDate, setNoteDate] = useState(new Date().toISOString().slice(0, 10));
  const [noteRemark, setNoteRemark] = useState('');

  const filterFn = (t: TemplateDef) =>
    !keyword.trim() ||
    t.label.toLowerCase().includes(keyword.trim().toLowerCase()) ||
    t.desc.toLowerCase().includes(keyword.trim().toLowerCase());

  const personalList = PERSONAL_TEMPLATES.filter(filterFn);
  const deptList = DEPARTMENT_TEMPLATES.filter(filterFn);

  useEffect(() => {
    if (toolModal === 'manual_invoice') {
      invoicesApi.list().then(setMyInvoices).catch(() => {});
    } else if (toolModal === 'quick_note') {
      quickNotesApi.list().then(setNotes).catch(() => {});
    }
  }, [toolModal]);

  const handleScanMock = async () => {
    try {
      const inv = await invoicesApi.scanMock();
      showToast(`扫码识别成功：${inv.sellerName} ${formatYuan(inv.amount)}`, 'success');
      setToolModal('manual_invoice');
      const list = await invoicesApi.list();
      setMyInvoices(list);
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await invoicesApi.create({
        invoiceNo: invNo,
        invoiceType: invType,
        sellerName,
        sellerTaxNo,
        amount: invAmount,
        invoiceDate: invDate,
      });
      showToast('发票已录入票夹', 'success');
      setInvNo('');
      setSellerName('');
      setSellerTaxNo('');
      setInvAmount('');
      const list = await invoicesApi.list();
      setMyInvoices(list);
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const handleVerifyTax = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await invoicesApi.verifyTaxNo(taxQuery);
      setTaxResult(res);
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await quickNotesApi.create({
        expenseType: noteType,
        amount: noteAmount,
        occurredAt: noteDate,
        remark: noteRemark,
      });
      setNoteAmount('');
      setNoteRemark('');
      const list = await quickNotesApi.list();
      setNotes(list);
      showToast('已记一笔', 'success');
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const handleConvertNote = async (id: string) => {
    try {
      const doc = await quickNotesApi.convert(id);
      showToast('已转为日常报销单并提交审批', 'success');
      setToolModal(null);
      navigate(`/documents/${doc.id}`);
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const handleDeleteNote = async (id: string) => {
    try {
      await quickNotesApi.remove(id);
      setNotes((prev) => prev.filter((n) => n.id !== id));
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  return (
    <MobileShell>
      <TopBar title="新建单据" showBack />

      {/* 顶端 AI 助手占位区 */}
      <AiAssistantCard />

      {/* 搜索单据模板 */}
      <div className="mb-5 rounded-2xl border border-[#EAEFF6] bg-white p-4 shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
        <div className="flex max-w-lg items-center rounded-xl bg-[#F4F5F7] px-3.5 py-2.5">
          <Search className="mr-2 h-4 w-4 text-gray-400" />
          <input
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="搜索单据模板名称或用途..."
            className="w-full bg-transparent text-sm text-[#1F2430] placeholder:text-gray-400 outline-none"
          />
        </div>
      </div>

      {/* 左右两栏：左 8 列单据模板 + 右 4 列票据快捷工具 */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-8">
          {/* 个人费用 */}
          <section className="rounded-2xl border border-[#EAEFF6] bg-white p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
            <button
              type="button"
              onClick={() => setPersonalOpen((v) => !v)}
              className="mb-4 flex w-full items-center justify-between text-base font-semibold text-[#1F2430]"
            >
              <span>个人费用（{personalList.length}）</span>
              {personalOpen ? (
                <ChevronUp className="h-4 w-4 text-gray-400" />
              ) : (
                <ChevronDown className="h-4 w-4 text-gray-400" />
              )}
            </button>

            {personalOpen && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {personalList.map((t) => {
                  const Icon = t.Icon;
                  return (
                    <button
                      key={t.type}
                      type="button"
                      onClick={() =>
                        navigate(`/create/${t.type}?category=${t.category}&label=${encodeURIComponent(t.label)}`)
                      }
                      className="flex items-center gap-4 rounded-xl border border-[#F0F2F7] bg-[#FAFBFE] p-4 text-left transition hover:border-[#2B62F6] hover:bg-[#F5F8FF]"
                    >
                      <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${t.bg}`}>
                        <Icon className={`h-5 w-5 ${t.color}`} />
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-[#1F2430]">{t.label}</div>
                        <div className="mt-0.5 text-xs text-gray-400">{t.desc}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* 部门费用 */}
          <section className="rounded-2xl border border-[#EAEFF6] bg-white p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
            <button
              type="button"
              onClick={() => setDeptOpen((v) => !v)}
              className="mb-4 flex w-full items-center justify-between text-base font-semibold text-[#1F2430]"
            >
              <span>部门费用（{deptList.length}）</span>
              {deptOpen ? (
                <ChevronUp className="h-4 w-4 text-gray-400" />
              ) : (
                <ChevronDown className="h-4 w-4 text-gray-400" />
              )}
            </button>

            {deptOpen && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {deptList.map((t) => {
                  const Icon = t.Icon;
                  return (
                    <button
                      key={t.type}
                      type="button"
                      onClick={() =>
                        navigate(`/create/${t.type}?category=${t.category}&label=${encodeURIComponent(t.label)}`)
                      }
                      className="flex flex-col items-start gap-3 rounded-xl border border-[#F0F2F7] bg-[#FAFBFE] p-4 text-left transition hover:border-[#2B62F6] hover:bg-[#F5F8FF]"
                    >
                      <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${t.bg}`}>
                        <Icon className={`h-5 w-5 ${t.color}`} />
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-[#1F2430]">{t.label}</div>
                        <div className="mt-0.5 text-xs text-gray-400">{t.desc}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* 右侧票据与快捷工具 */}
        <aside className="lg:col-span-4">
          <section className="rounded-2xl border border-[#EAEFF6] bg-white p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
            <h2 className="mb-4 text-base font-semibold text-[#1F2430]">票据采集与快捷工具</h2>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setToolModal('scan')}
                className="flex flex-col items-center gap-2 rounded-xl border border-[#F0F2F7] bg-[#FAFBFE] p-4 text-center transition hover:border-[#2B62F6] hover:bg-[#F5F8FF]"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-[#2B62F6]">
                  <ScanLine className="h-5 w-5" />
                </div>
                <span className="text-sm font-semibold text-[#1F2430]">扫一扫</span>
                <span className="text-[11px] text-gray-400">快速识别电子发票</span>
              </button>

              <button
                type="button"
                onClick={() => setToolModal('manual_invoice')}
                className="flex flex-col items-center gap-2 rounded-xl border border-[#F0F2F7] bg-[#FAFBFE] p-4 text-center transition hover:border-[#2B62F6] hover:bg-[#F5F8FF]"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                  <FilePlus2 className="h-5 w-5" />
                </div>
                <span className="text-sm font-semibold text-[#1F2430]">手录发票</span>
                <span className="text-[11px] text-gray-400">票夹录入与唯一防重</span>
              </button>

              <button
                type="button"
                onClick={() => setToolModal('verify_tax')}
                className="flex flex-col items-center gap-2 rounded-xl border border-[#F0F2F7] bg-[#FAFBFE] p-4 text-center transition hover:border-[#2B62F6] hover:bg-[#F5F8FF]"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                  <SearchCheck className="h-5 w-5" />
                </div>
                <span className="text-sm font-semibold text-[#1F2430]">校验税号</span>
                <span className="text-[11px] text-gray-400">核验企业纳税人资质</span>
              </button>

              <button
                type="button"
                onClick={() => setToolModal('quick_note')}
                className="flex flex-col items-center gap-2 rounded-xl border border-[#F0F2F7] bg-[#FAFBFE] p-4 text-center transition hover:border-[#2B62F6] hover:bg-[#F5F8FF]"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-purple-50 text-purple-600">
                  <ReceiptText className="h-5 w-5" />
                </div>
                <span className="text-sm font-semibold text-[#1F2430]">随手记</span>
                <span className="text-[11px] text-gray-400">日常记账一键转报销</span>
              </button>
            </div>
          </section>
        </aside>
      </div>

      {/* 工具居中弹窗 */}
      {toolModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setToolModal(null)}
        >
          <div
            className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#1F2430]">
                {toolModal === 'scan' && '扫一扫识别发票'}
                {toolModal === 'manual_invoice' && '手录发票与我的票夹'}
                {toolModal === 'verify_tax' && '企业税号校验'}
                {toolModal === 'quick_note' && '随手记'}
              </h3>
              <button type="button" onClick={() => setToolModal(null)}>
                <X className="h-4 w-4 text-gray-400" />
              </button>
            </div>

            {toolModal === 'scan' && (
              <div className="space-y-4 text-center">
                <div className="mx-auto flex h-44 w-44 flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#2B62F6]/50 bg-[#F4F8FF]">
                  <ScanLine className="h-12 w-12 text-[#2B62F6]" />
                  <p className="mt-2 text-xs text-gray-500">对准电子发票二维码或火车票</p>
                </div>
                <button
                  type="button"
                  onClick={handleScanMock}
                  className="w-full rounded-xl bg-[#2B62F6] py-2.5 text-sm font-medium text-white hover:bg-[#1E50DB]"
                >
                  模拟扫码识别并存入票夹
                </button>
              </div>
            )}

            {toolModal === 'manual_invoice' && (
              <div className="space-y-4">
                <form onSubmit={handleCreateInvoice} className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      value={invNo}
                      onChange={(e) => setInvNo(e.target.value)}
                      placeholder="发票号码（唯一查重）"
                      className="rounded-lg border border-gray-200 px-3 py-2 outline-none focus:border-[#2B62F6]"
                      required
                    />
                    <select
                      value={invType}
                      onChange={(e) => setInvType(e.target.value as InvoiceType)}
                      className="rounded-lg border border-gray-200 px-2.5 py-2 outline-none"
                    >
                      <option value="E_VAT_NORMAL">电子普通发票</option>
                      <option value="E_VAT_SPECIAL">电子专用发票</option>
                      <option value="TRAIN_TICKET">铁路电子客票</option>
                      <option value="RIDE_ITINERARY">网约车行程单</option>
                    </select>
                  </div>
                  <input
                    value={sellerName}
                    onChange={(e) => setSellerName(e.target.value)}
                    placeholder="销方名称（例如：北京滴滴出行科技有限公司）"
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 outline-none focus:border-[#2B62F6]"
                    required
                  />
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      value={invAmount}
                      onChange={(e) => setInvAmount(e.target.value)}
                      placeholder="金额（如 128.50）"
                      className="rounded-lg border border-gray-200 px-3 py-2 outline-none focus:border-[#2B62F6]"
                      required
                    />
                    <input
                      type="date"
                      value={invDate}
                      onChange={(e) => setInvDate(e.target.value)}
                      className="rounded-lg border border-gray-200 px-3 py-2 outline-none"
                      required
                    />
                  </div>
                  <input
                    value={sellerTaxNo}
                    onChange={(e) => setSellerTaxNo(e.target.value)}
                    placeholder="销方税号（选填）"
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 outline-none focus:border-[#2B62F6]"
                  />
                  <button
                    type="submit"
                    className="w-full rounded-xl bg-[#2B62F6] py-2.5 text-sm font-medium text-white hover:bg-[#1E50DB]"
                  >
                    保存至我的票夹
                  </button>
                </form>

                <div className="border-t border-gray-100 pt-3">
                  <div className="mb-2 text-xs font-semibold text-gray-600">
                    我的发票夹（{myInvoices.length}）
                  </div>
                  <div className="space-y-2">
                    {myInvoices.map((inv) => (
                      <div
                        key={inv.id}
                        className="flex items-center justify-between rounded-xl bg-[#F7F9FC] p-3 text-xs"
                      >
                        <div>
                          <div className="font-medium text-[#1F2430]">{inv.sellerName}</div>
                          <div className="text-[11px] text-gray-400">
                            {inv.invoiceTypeLabel} · {inv.invoiceNo}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-semibold text-[#1F2430]">{formatYuan(inv.amount)}</div>
                          <span className="text-[10px] text-[#2B62F6]">{inv.statusLabel}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {toolModal === 'verify_tax' && (
              <div className="space-y-3 text-xs">
                <form onSubmit={handleVerifyTax} className="flex gap-2">
                  <input
                    value={taxQuery}
                    onChange={(e) => setTaxQuery(e.target.value)}
                    placeholder="输入15/18/20位纳税人识别号"
                    className="flex-1 rounded-xl border border-gray-200 px-3 py-2 outline-none focus:border-[#2B62F6]"
                    required
                  />
                  <button
                    type="submit"
                    className="rounded-xl bg-[#2B62F6] px-5 py-2 font-medium text-white"
                  >
                    校验
                  </button>
                </form>
                {taxResult && (
                  <div
                    className={`rounded-xl p-4 ${
                      taxResult.valid ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-700'
                    }`}
                  >
                    <div className="font-semibold">{taxResult.message}</div>
                    {taxResult.valid && (
                      <div className="mt-2 space-y-1 text-xs">
                        <div>企业名称：{taxResult.companyName}</div>
                        <div>纳税人资质：{taxResult.taxpayerType}</div>
                        <div>登记状态：{taxResult.registrationStatus}</div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {toolModal === 'quick_note' && (
              <div className="space-y-4 text-xs">
                <form onSubmit={handleAddNote} className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-3">
                    <select
                      value={noteType}
                      onChange={(e) => setNoteType(e.target.value)}
                      className="rounded-lg border border-gray-200 px-2.5 py-2 outline-none"
                    >
                      <option value="市内交通">市内交通</option>
                      <option value="工作餐饮">工作餐饮</option>
                      <option value="差旅住宿">差旅住宿</option>
                      <option value="办公采购">办公采购</option>
                    </select>
                    <input
                      value={noteAmount}
                      onChange={(e) => setNoteAmount(e.target.value)}
                      placeholder="金额（如 48.00）"
                      className="rounded-lg border border-gray-200 px-3 py-2 outline-none focus:border-[#2B62F6]"
                      required
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      type="date"
                      value={noteDate}
                      onChange={(e) => setNoteDate(e.target.value)}
                      className="rounded-lg border border-gray-200 px-2.5 py-2 outline-none"
                      required
                    />
                    <input
                      value={noteRemark}
                      onChange={(e) => setNoteRemark(e.target.value)}
                      placeholder="备注说明"
                      className="rounded-lg border border-gray-200 px-3 py-2 outline-none focus:border-[#2B62F6]"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full rounded-xl bg-[#2B62F6] py-2.5 text-sm font-medium text-white"
                  >
                    记一笔
                  </button>
                </form>

                <div className="space-y-2 border-t border-gray-100 pt-3">
                  {notes.map((n) => (
                    <div
                      key={n.id}
                      className="flex items-center justify-between rounded-xl bg-[#F7F9FC] p-3"
                    >
                      <div>
                        <div className="font-medium text-[#1F2430]">
                          {n.expenseType} · {formatYuan(n.amount)}
                        </div>
                        <div className="text-[11px] text-gray-400">
                          {formatDateShort(n.occurredAt)} {n.remark ? `· ${n.remark}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {n.convertedDocId ? (
                          <button
                            type="button"
                            onClick={() => navigate(`/documents/${n.convertedDocId}`)}
                            className="text-xs font-medium text-emerald-600"
                          >
                            已转报销
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleConvertNote(n.id)}
                            className="flex items-center gap-1 rounded-lg bg-[#2B62F6]/10 px-2.5 py-1 text-xs font-medium text-[#2B62F6]"
                          >
                            <ArrowRightCircle className="h-3.5 w-3.5" />
                            转报销
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteNote(n.id)}
                          className="text-gray-400 hover:text-rose-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </MobileShell>
  );
};
