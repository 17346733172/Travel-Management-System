import React, { useEffect, useRef, useState } from 'react';
import {
  Sparkles,
  Send,
  ImagePlus,
  History,
  Trash2,
  X,
  MapPin,
  Hotel,
  CloudSun,
  Train,
  FileCheck2,
  Wallet,
  BookOpenCheck,
  Edit3,
  Loader2,
  ArrowRight,
  PlusCircle,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { aiAssistantApi } from '../api/services';
import { useAuthStore } from '../stores/useAuthStore';
import { useToastStore } from './Toast';
import type {
  AiCardItem,
  AiCitationItem,
  AiConversationItem,
  AiMessageItem,
  AiPrefillPayload,
} from '../types';

const QUICK_PROMPTS = [
  { label: '🗺️ 规划出差行程', prompt: '我后天从上海前往武汉工厂出差3天，请按差标推荐出行和协议酒店方案，并看看天气' },
  { label: '✨ 一句话智能填单', prompt: '下周三去上海调研2天，预计预算2000元，帮我生成出差申请单' },
  { label: '📋 制度与报错答疑', prompt: '合思出差申请单的标题不能填写，提示标题不可为空怎么办？' },
  { label: '💰 查我的预算与发票', prompt: '帮我查一下我目前的部门/个人预算余量和未报销发票' },
];

export const AiAssistantCard: React.FC = () => {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const showToast = useToastStore((s) => s.show);

  const [input, setInput] = useState('');
  const [pendingImages, setPendingImages] = useState<string[]>([]);
  const [messages, setMessages] = useState<AiMessageItem[]>([]);
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [sending, setSending] = useState(false);
  const [statusStep, setStatusStep] = useState<string>('');

  const [showHistory, setShowHistory] = useState(false);
  const [conversations, setConversations] = useState<AiConversationItem[]>([]);

  // 管理员纠错入库弹窗
  const [faqModalOpen, setFaqModalOpen] = useState(false);
  const [faqQuestion, setFaqQuestion] = useState('');
  const [faqAnswer, setFaqAnswer] = useState('');
  const [faqSystemTag, setFaqSystemTag] = useState('合思');
  const [savingFaq, setSavingFaq] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const isAdmin = user?.role === 'MANAGER' || user?.role === 'FINANCE';

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, statusStep]);

  const loadHistoryList = async () => {
    try {
      const list = await aiAssistantApi.listConversations();
      setConversations(list);
    } catch {
      // ignore
    }
  };

  const handleToggleHistory = () => {
    const next = !showHistory;
    setShowHistory(next);
    if (next) {
      loadHistoryList();
    }
  };

  const handleSelectConversation = async (id: string) => {
    try {
      const conv = await aiAssistantApi.getConversation(id);
      setConversationId(conv.id);
      setMessages(
        conv.messages.map((m) => ({
          id: m.id,
          role: m.role,
          content: m.content,
          images: Array.isArray(m.imagesJson) ? m.imagesJson : [],
          cards: Array.isArray(m.cardsJson) ? m.cardsJson : [],
          citations: Array.isArray(m.citationsJson) ? m.citationsJson : [],
          createdAt: m.createdAt,
        })),
      );
      setShowHistory(false);
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const handleDeleteConversation = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    try {
      await aiAssistantApi.deleteConversation(id);
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (conversationId === id) {
        setConversationId(undefined);
        setMessages([]);
      }
      showToast('已删除对话记录', 'success');
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const handleImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    Array.from(files)
      .slice(0, 2)
      .forEach((file) => {
        if (file.size > 4 * 1024 * 1024) {
          showToast('单张截图请控制在 4MB 以内', 'error');
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            setPendingImages((prev) => [...prev.slice(0, 1), reader.result as string]);
          }
        };
        reader.readAsDataURL(file);
      });
    e.target.value = '';
  };

  const handleSend = async (customText?: string) => {
    const text = (customText ?? input).trim();
    if ((!text && pendingImages.length === 0) || sending) return;

    const finalMsg = text || '请帮我分析这张截图中的问题';
    const imagesToSend = [...pendingImages];

    setShowHistory(false);
    if (!customText) setInput('');
    setPendingImages([]);
    setSending(true);
    setStatusStep('正在连接精智商旅管家...');

    const userMsgId = `u_${Date.now()}`;
    const assistantMsgId = `a_${Date.now()}`;

    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: 'user', content: finalMsg, images: imagesToSend },
      { id: assistantMsgId, role: 'assistant', content: '', cards: [], citations: [] },
    ]);

    try {
      await aiAssistantApi.streamChat(
        {
          message: finalMsg,
          conversationId,
          images: imagesToSend,
        },
        {
          onMeta: (meta) => {
            if (meta.conversationId) setConversationId(meta.conversationId);
          },
          onStatus: (st) => {
            if (st.step) setStatusStep(st.step);
          },
          onToken: (tk) => {
            setStatusStep('');
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId ? { ...m, content: m.content + (tk.delta || '') } : m,
              ),
            );
          },
          onCard: (card) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? { ...m, cards: [...(m.cards || []), card] }
                  : m,
              ),
            );
          },
          onCitation: (cit) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId ? { ...m, citations: cit.items || [] } : m,
              ),
            );
          },
          onDone: () => {
            setStatusStep('');
          },
          onError: (err) => {
            setStatusStep('');
            showToast(err.message, 'error');
          },
        },
      );
    } catch (err) {
      setStatusStep('');
      const msg = (err as Error).message || 'AI 响应失败';
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantMsgId ? { ...m, content: m.content || `请求失败：${msg}` } : m,
        ),
      );
      showToast(msg, 'error');
    } finally {
      setSending(false);
      setStatusStep('');
    }
  };

  const handleOpenPrefill = (prefill: AiPrefillPayload) => {
    navigate(
      `/create/${prefill.templateType}?category=${prefill.category}&label=${encodeURIComponent(prefill.label)}`,
      { state: { aiPrefill: prefill } },
    );
  };

  const handleOpenFaqModal = (assistantIndex: number) => {
    // 找紧邻的上一条用户提问作为默认问题
    let defaultQ = '';
    for (let i = assistantIndex - 1; i >= 0; i--) {
      if (messages[i]?.role === 'user') {
        defaultQ = messages[i].content;
        break;
      }
    }
    setFaqQuestion(defaultQ);
    setFaqAnswer(messages[assistantIndex]?.content || '');
    setFaqSystemTag('合思');
    setFaqModalOpen(true);
  };

  const handleSaveFaq = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!faqQuestion.trim() || !faqAnswer.trim()) return;
    setSavingFaq(true);
    try {
      await aiAssistantApi.createFaq({
        question: faqQuestion.trim(),
        answer: faqAnswer.trim(),
        systemTag: faqSystemTag,
        priority: 140,
      });
      showToast('已写入 L2 权威纠错库，下次提问将优先命中', 'success');
      setFaqModalOpen(false);
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setSavingFaq(false);
    }
  };

  const handleNewChat = () => {
    setConversationId(undefined);
    setMessages([]);
    setShowHistory(false);
    setStatusStep('');
  };

  const renderCard = (card: AiCardItem, idx: number) => {
    if (card.card_type === 'trip_plan') {
      const d = card.data;
      return (
        <div
          key={idx}
          className="mt-2.5 rounded-xl border border-[#DCE6FF] bg-[#F8FAFF] p-3.5 text-xs text-[#1F2430]"
        >
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-1.5 font-semibold text-[#2B62F6]">
              <MapPin className="h-3.5 w-3.5" />
              <span>{card.title}</span>
            </div>
            <span className="rounded-md bg-white px-2 py-0.5 text-[11px] text-gray-500">
              {d.start_date} ~ {d.end_date}
            </span>
          </div>

          {d.standard && (
            <div className="mb-2 rounded-lg bg-white px-2.5 py-2 text-[11px] text-gray-600">
              <span className="font-medium text-[#1F2430]">差标基准（{d.standard.cityTier}）：</span>
              高铁{d.standard.trainSeat} · 航班{d.standard.flightClass} · 住宿上限 ¥{d.standard.hotelLimit}/晚 · 餐补 ¥{d.standard.mealAllowance}/天
            </div>
          )}

          {d.hotels && d.hotels.length > 0 && (
            <div className="mb-2 space-y-1.5">
              <div className="flex items-center gap-1 text-[11px] font-medium text-gray-600">
                <Hotel className="h-3 w-3 text-[#2B62F6]" />
                <span>真实协议酒店库推荐</span>
              </div>
              {d.hotels.slice(0, 2).map((h) => (
                <div
                  key={h.id}
                  className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 text-[11px]"
                >
                  <div>
                    <div className="font-medium text-[#1F2430]">{h.hotelName}</div>
                    <div className="text-gray-400">
                      {h.roomType} · {h.distanceNote} · {h.breakfastIncluded ? '含早' : '不含早'}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-semibold text-[#2B62F6]">¥{h.corpPrice}/晚</div>
                    <div className="text-[10px] text-emerald-600">{h.bookingChannel}</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-2">
            {/* 12306 官方实时车次 */}
            <div className="rounded-lg bg-white p-2.5 text-[11px] text-gray-600">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="flex items-center gap-1 font-medium text-[#1F2430]">
                  <Train className="h-3.5 w-3.5 text-blue-500" />
                  <span>{d.train?.source || '12306 实时车次'}</span>
                </span>
                {d.train?.travel_date && (
                  <span className="text-[10px] text-gray-400">
                    {d.train.travel_date} {d.train.total_count ? `共${d.train.total_count}趟` : ''}
                  </span>
                )}
              </div>
              {d.train?.status === 'ok' && d.train.items && d.train.items.length > 0 ? (
                <div className="space-y-1">
                  {d.train.items.slice(0, 4).map((tr, ti) => (
                    <div
                      key={ti}
                      className="flex items-center justify-between rounded-md bg-[#F7F9FC] px-2 py-1"
                    >
                      <div>
                        <span className="font-semibold text-[#2B62F6]">{tr.train_no}</span>
                        <span className="ml-1.5 text-[#1F2430]">
                          {tr.depart_time} {tr.from_station} → {tr.arrive_time} {tr.to_station}
                        </span>
                        <span className="ml-1.5 text-gray-400">({tr.duration})</span>
                      </div>
                      <div className="text-right font-medium">
                        <span className="text-emerald-600">二等:{tr.second_class}</span>
                        {tr.second_price && (
                          <span className="ml-1 text-[#1F2430]">¥{tr.second_price}</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div>{d.train?.fallback_hint || d.train?.reason || '请按12306实时车次购票报销'}</div>
              )}
            </div>

            {/* 高德市内接驳与实时天气 */}
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              <div className="flex items-start gap-1.5 rounded-lg bg-white px-2.5 py-2 text-[11px] text-gray-600">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                <div>
                  {d.local_transit?.status === 'ok' ? (
                    <>
                      <div className="font-medium text-[#1F2430]">
                        接驳：{d.local_transit.from_place} → {d.local_transit.to_place}
                      </div>
                      <div>
                        约 {d.local_transit.distance_km}km · 驾车 {d.local_transit.duration_min} 分钟
                        {d.local_transit.taxi_cost ? ` · 打车约 ¥${d.local_transit.taxi_cost}` : ''}
                      </div>
                    </>
                  ) : (
                    <span>{d.local_transit?.reason || '市内接驳待定位'}</span>
                  )}
                </div>
              </div>

              <div className="flex items-start gap-1.5 rounded-lg bg-white px-2.5 py-2 text-[11px] text-gray-600">
                <CloudSun className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                <div className="w-full">
                  {d.weather?.status === 'ok' && d.weather.casts && d.weather.casts.length > 0 ? (
                    <div className="space-y-0.5">
                      <div className="font-medium text-[#1F2430]">
                        {d.weather.source || '实时天气'}
                      </div>
                      {d.weather.casts.slice(0, 3).map((c, ci) => {
                        const needUmbrella =
                          c.dayweather.includes('雨') || (typeof c.rain_prob === 'number' && c.rain_prob >= 40);
                        return (
                          <div key={ci} className="flex items-center justify-between gap-1">
                            <span>
                              {c.date.slice(5)} {c.dayweather} {c.nighttemp}~{c.daytemp}℃
                            </span>
                            {needUmbrella && (
                              <span className="rounded bg-amber-100 px-1 text-[10px] text-amber-700">
                                建议带伞
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <span>{d.weather?.reason || '实时天气暂未接入'}</span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      );
    }

    if (card.card_type === 'prefill_document') {
      const p = card.data;
      return (
        <div
          key={idx}
          className="mt-2.5 rounded-xl border border-[#C7D7FE] bg-[#F5F8FF] p-3.5 text-xs text-[#1F2430]"
        >
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-1.5 font-semibold text-[#2B62F6]">
              <FileCheck2 className="h-4 w-4" />
              <span>{card.title}</span>
            </div>
            <span className="rounded-full bg-[#2B62F6]/10 px-2 py-0.5 text-[10px] font-medium text-[#2B62F6]">
              {p.label}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-white p-2.5 text-[11px] text-gray-600">
            <div className="col-span-2 truncate">
              <span className="text-gray-400">单据标题：</span>
              <span className="font-medium text-[#1F2430]">{p.title}</span>
            </div>
            <div>
              <span className="text-gray-400">出差城市：</span>
              <span>{p.city || '待补充'}</span>
            </div>
            <div>
              <span className="text-gray-400">预估金额：</span>
              <span className="font-semibold text-[#2B62F6]">{p.amount ? `¥${p.amount}` : '待填'}</span>
            </div>
            <div className="col-span-2">
              <span className="text-gray-400">起止日期：</span>
              <span>{p.startDate} 至 {p.endDate}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleOpenPrefill(p)}
            className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#2B62F6] py-2 text-xs font-semibold text-white transition hover:bg-[#1E50DB]"
          >
            <span>一键带入单据并去提交</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      );
    }

    if (card.card_type === 'finance_summary') {
      const f = card.data;
      return (
        <div
          key={idx}
          className="mt-2.5 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 text-xs text-[#1F2430]"
        >
          <div className="mb-2 flex items-center gap-1.5 font-semibold text-emerald-700">
            <Wallet className="h-4 w-4" />
            <span>{card.title}</span>
          </div>
          <div className="space-y-1.5">
            {f.budgets.map((b, i) => (
              <div key={i} className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 text-[11px]">
                <span className="text-gray-600">{b.scopeLabel}（{b.scopeName}）</span>
                <span className="font-semibold text-emerald-700">剩余 ¥{b.remainingAmount} / 总额 ¥{b.totalAmount}</span>
              </div>
            ))}
            <div className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 text-[11px]">
              <span className="text-gray-600">未使用发票夹</span>
              <span className="font-semibold text-[#2B62F6]">
                {f.unusedInvoices.count} 张 · 合计 ¥{f.unusedInvoices.totalAmount}
              </span>
            </div>
            {f.pendingDocuments.length > 0 && (
              <div className="rounded-lg bg-white px-2.5 py-1.5 text-[11px] text-gray-600">
                在途单据：{f.pendingDocuments.map((d) => `${d.title}(${d.statusLabel})`).join('；')}
              </div>
            )}
          </div>
        </div>
      );
    }

    return null;
  };

  const renderCitations = (citations?: AiCitationItem[]) => {
    if (!citations || citations.length === 0) return null;
    return (
      <div className="mt-2 flex flex-wrap gap-1.5">
        {citations.map((c) => (
          <span
            key={c.id}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] ${
              c.source === 'L2_FAQ'
                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                : 'bg-blue-50 text-[#2B62F6] border border-blue-100'
            }`}
          >
            <BookOpenCheck className="h-3 w-3" />
            <span>{c.source === 'L2_FAQ' ? '权威纠错' : '制度文档'} · {c.title}</span>
          </span>
        ))}
      </div>
    );
  };

  return (
    <section
      aria-label="AI 助手"
      className="mb-5 rounded-2xl border border-[#DCE6FF] bg-gradient-to-r from-[#F4F8FF] via-white to-[#F7F9FF] p-4 shadow-[0_2px_10px_rgba(15,23,42,0.03)] sm:p-5"
    >
      {/* 头部标题与操作条 */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#2B62F6] text-white shadow-xs">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-[#1F2430]">商旅 AI 助手</h2>
            </div>
            <p className="text-[11px] text-gray-400">
              自动关联 {user?.name || '当前员工'}（{user?.department || '部门'} · {user?.title || '员工'}）差标与预算
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleNewChat}
            title="新建对话"
            className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-[11px] text-gray-600 hover:border-[#2B62F6] hover:text-[#2B62F6]"
          >
            <PlusCircle className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">新对话</span>
          </button>
          <button
            type="button"
            onClick={handleToggleHistory}
            title="历史对话"
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] ${
              showHistory
                ? 'border-[#2B62F6] bg-[#EFF5FF] text-[#2B62F6]'
                : 'border-gray-200 bg-white text-gray-600 hover:border-[#2B62F6]'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">历史</span>
          </button>
        </div>
      </div>

      {/* 历史会话面板 */}
      {showHistory && (
        <div className="mt-3 rounded-xl border border-[#DCE6FF] bg-white p-3">
          <div className="mb-2 text-xs font-semibold text-gray-700">近期对话记录</div>
          {conversations.length === 0 ? (
            <div className="py-2 text-xs text-gray-400">暂无历史对话记录</div>
          ) : (
            <div className="max-h-40 space-y-1.5 overflow-y-auto">
              {conversations.map((c) => (
                <div
                  key={c.id}
                  onClick={() => handleSelectConversation(c.id)}
                  className="flex cursor-pointer items-center justify-between rounded-lg bg-[#F8FAFF] px-3 py-2 text-xs hover:bg-[#EFF5FF]"
                >
                  <span className="truncate font-medium text-[#1F2430]">{c.title}</span>
                  <button
                    type="button"
                    onClick={(e) => handleDeleteConversation(e, c.id)}
                    className="ml-2 text-gray-400 hover:text-rose-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 对话展开内容区 */}
      {(messages.length > 0 || Boolean(statusStep)) && (
        <div className="mt-3 rounded-xl border border-[#E4ECFF] bg-white/90 p-3">
          {messages.length > 0 && (
            <div
              ref={scrollRef}
              className="max-h-80 space-y-3 overflow-y-auto pr-1"
            >
              {messages.map((m, idx) => (
                <div
                  key={m.id}
                  className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                      m.role === 'user'
                        ? 'bg-[#2B62F6] text-white'
                        : 'border border-gray-100 bg-[#F7F9FC] text-[#1F2430]'
                    }`}
                  >
                    {m.images && m.images.length > 0 && (
                      <div className="mb-2 flex flex-wrap gap-2">
                        {m.images.map((img, i) => (
                          <img
                            key={i}
                            src={img}
                            alt="上传截图"
                            className="max-h-28 rounded-lg border border-white/30 object-contain"
                          />
                        ))}
                      </div>
                    )}
                    <div className="whitespace-pre-wrap">{m.content || (sending ? '思考整理中...' : '')}</div>

                    {m.role === 'assistant' && m.cards?.map((c, ci) => renderCard(c, ci))}
                    {m.role === 'assistant' && renderCitations(m.citations)}

                    {m.role === 'assistant' && isAdmin && m.content && !sending && (
                      <div className="mt-2 flex justify-end border-t border-gray-200/70 pt-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenFaqModal(idx)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2B62F6] hover:underline"
                        >
                          <Edit3 className="h-3 w-3" />
                          <span>纠正并入库（管理员）</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 静默工具执行进度条 */}
          {statusStep && (
            <div
              className={`${messages.length > 0 ? 'mt-2 ' : ''}flex items-center gap-1.5 rounded-lg bg-[#F4F6FA] px-3 py-1.5 text-[11px] text-gray-500`}
            >
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#2B62F6]" />
              <span>{statusStep}</span>
            </div>
          )}
        </div>
      )}

      {/* 快捷提问胶囊 */}
      <div className="mt-3 flex flex-wrap gap-2">
        {QUICK_PROMPTS.map((q) => (
          <button
            key={q.label}
            type="button"
            disabled={sending}
            onClick={() => handleSend(q.prompt)}
            className="rounded-full border border-[#DCE6FF] bg-white px-3 py-1 text-[11px] font-medium text-[#2B62F6] transition hover:border-[#2B62F6] hover:bg-[#EFF5FF] disabled:opacity-50"
          >
            {q.label}
          </button>
        ))}
      </div>

      {/* 待上传图片预览 */}
      {pendingImages.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-2">
          {pendingImages.map((img, i) => (
            <div key={i} className="relative">
              <img
                src={img}
                alt="待发送截图"
                className="h-14 w-14 rounded-lg border border-[#DCE6FF] object-cover"
              />
              <button
                type="button"
                onClick={() => setPendingImages((prev) => prev.filter((_, idx) => idx !== i))}
                className="absolute -right-1.5 -top-1.5 rounded-full bg-gray-800 p-0.5 text-white"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* 一行式输入框 */}
      <div className="mt-3 flex items-center gap-2 rounded-xl border border-[#D6E2FF] bg-white px-3 py-2 focus-within:border-[#2B62F6]">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleImagePick}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title="上传报错截图或票据"
          className="rounded-lg p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-[#2B62F6]"
        >
          <ImagePlus className="h-4 w-4" />
        </button>
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSend();
            }
          }}
          placeholder="问制度规范、传报错截图，或说“下周三去上海出差2天预算2000”..."
          className="flex-1 bg-transparent text-xs text-[#1F2430] placeholder:text-gray-400 outline-none sm:text-sm"
        />
        <button
          type="button"
          disabled={sending || (!input.trim() && pendingImages.length === 0)}
          onClick={() => handleSend()}
          className="inline-flex items-center gap-1 rounded-lg bg-[#2B62F6] px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-[#1E50DB] disabled:opacity-50"
        >
          {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
          <span>发送</span>
        </button>
      </div>

      {/* 管理员纠错入库弹窗 */}
      {faqModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setFaqModalOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#1F2430]">纠正并写入 L2 权威知识库</h3>
              <button type="button" onClick={() => setFaqModalOpen(false)}>
                <X className="h-4 w-4 text-gray-400" />
              </button>
            </div>
            <form onSubmit={handleSaveFaq} className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-medium text-gray-600">标准问题</label>
                <input
                  value={faqQuestion}
                  onChange={(e) => setFaqQuestion(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 outline-none focus:border-[#2B62F6]"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-gray-600">所属系统标签</label>
                <select
                  value={faqSystemTag}
                  onChange={(e) => setFaqSystemTag(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 outline-none"
                >
                  <option value="合思">合思</option>
                  <option value="北森">北森</option>
                  <option value="12306">12306</option>
                  <option value="通用">通用</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-gray-600">标准权威答复（下次提问优先命中）</label>
                <textarea
                  value={faqAnswer}
                  onChange={(e) => setFaqAnswer(e.target.value)}
                  rows={4}
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 outline-none focus:border-[#2B62F6]"
                  required
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setFaqModalOpen(false)}
                  className="rounded-lg border border-gray-200 px-4 py-2 text-gray-600"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={savingFaq}
                  className="rounded-lg bg-[#2B62F6] px-4 py-2 font-medium text-white hover:bg-[#1E50DB] disabled:opacity-60"
                >
                  {savingFaq ? '保存中...' : '确认入库'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
