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
  ChevronDown,
  ChevronUp,
  MessageSquarePlus,
  PanelLeftClose,
  PanelLeftOpen,
  Compass,
  FileText,
  ShieldCheck,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { aiAssistantApi } from '../api/services';
import { useAuthStore } from '../stores/useAuthStore';
import { useToastStore } from './Toast';
import { AiMarkdown } from './AiMarkdown';
import { formatDateShort } from '../utils/money';
import type {
  AiCardItem,
  AiCitationItem,
  AiConversationItem,
  AiHotelItem,
  AiItineraryLeg,
  AiLocalTransitData,
  AiMessageItem,
  AiPrefillPayload,
  AiTrainItem,
  AiTrainQueryResult,
  AiWeatherData,
} from '../types';

interface QuickPromptItem {
  key: string;
  title: string;
  desc: string;
  prompt: string;
  badge: string;
  iconBg: string;
  iconColor: string;
  Icon: React.FC<{ className?: string }>;
}

const QUICK_PROMPTS: QuickPromptItem[] = [
  {
    key: 'itinerary',
    title: '智能行程规划',
    desc: '串联 12306 实时高铁、企业协议酒店与目的地天气',
    prompt: '下周三从北京去上海出差2天，帮我规划高铁车次、协议酒店和天气',
    badge: '车次 · 酒店 · 天气',
    iconBg: 'bg-blue-50',
    iconColor: 'text-[#2B62F6]',
    Icon: Compass,
  },
  {
    key: 'prefill',
    title: '一键预填单据',
    desc: '一句话起草差旅申请或报销单，自动估算预算并带入表单',
    prompt: '帮我起草一份下周三去上海出差2天的差旅申请单，预计预算2000元，事由为拜访华东客户',
    badge: '自动填表 · 预估预算',
    iconBg: 'bg-indigo-50',
    iconColor: 'text-indigo-600',
    Icon: FileText,
  },
  {
    key: 'finance',
    title: '预算与票夹查询',
    desc: '实时汇总部门可用预算、未使用发票夹及在途审批单据',
    prompt: '帮我查一下当前部门剩余预算、未使用发票夹和在途单据',
    badge: '实时业财数据',
    iconBg: 'bg-emerald-50',
    iconColor: 'text-emerald-600',
    Icon: Wallet,
  },
  {
    key: 'policy',
    title: '差标制度与截图排错',
    desc: '查询企业差标报销规范，或上传报错/发票截图智能诊断',
    prompt: '请问我目前的差旅住宿标准是多少？超标或发票重复报销怎么处理？',
    badge: '制度库 · 截图诊断',
    iconBg: 'bg-amber-50',
    iconColor: 'text-amber-600',
    Icon: ShieldCheck,
  },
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

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [conversations, setConversations] = useState<AiConversationItem[]>([]);

  // 管理员纠错入库弹窗
  const [faqModalOpen, setFaqModalOpen] = useState(false);
  const [faqQuestion, setFaqQuestion] = useState('');
  const [faqAnswer, setFaqAnswer] = useState('');
  const [faqSystemTag, setFaqSystemTag] = useState('费控');
  const [savingFaq, setSavingFaq] = useState(false);
  const [expandedAltKeys, setExpandedAltKeys] = useState<Record<string, boolean>>({});

  const toggleAltTrains = (key: string) => {
    setExpandedAltKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const isAdmin = user?.role === 'MANAGER' || user?.role === 'FINANCE';

  const loadHistoryList = async () => {
    setLoadingHistory(true);
    try {
      const list = await aiAssistantApi.listConversations();
      setConversations(list);
    } catch {
      // ignore
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    loadHistoryList();
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, statusStep]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    if (!input) {
      el.style.height = 'auto';
      return;
    }
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [input]);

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
      setMobileHistoryOpen(false);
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

  const appendImageFiles = (files: File[]) => {
    if (files.length === 0) return;
    files.slice(0, 2).forEach((file) => {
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
  };

  const handleImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    appendImageFiles(Array.from(files));
    e.target.value = '';
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const imageFiles: File[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) imageFiles.push(file);
      }
    }
    if (imageFiles.length > 0) {
      e.preventDefault();
      appendImageFiles(imageFiles);
    }
  };

  const handleSend = async (customText?: string) => {
    const text = (customText ?? input).trim();
    if ((!text && pendingImages.length === 0) || sending) return;

    const finalMsg = text || '请帮我分析这张截图中的问题';
    const imagesToSend = [...pendingImages];

    setMobileHistoryOpen(false);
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
      loadHistoryList();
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
    setFaqSystemTag('费控');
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
    setStatusStep('');
    setMobileHistoryOpen(false);
    textareaRef.current?.focus();
  };

  const formatDateBadge = (startDate?: string, endDate?: string) => {
    const s = startDate && startDate !== '待定' ? startDate : '';
    const e = endDate && endDate !== '待定' ? endDate : '';
    if (!s) return '';
    if (e && e !== s) return `${s} ~ ${e}`;
    return s;
  };

  const renderWeatherContent = (weather?: AiWeatherData | null) => {
    if (weather?.status === 'ok' && weather.casts && weather.casts.length > 0) {
      return (
        <div className="space-y-1">
          <div className="font-semibold text-[#1F2430]">{weather.source || '实时天气'}</div>
          {weather.casts.slice(0, 4).map((c, ci) => {
            const needUmbrella =
              c.dayweather.includes('雨') ||
              (typeof c.rain_prob === 'number' && c.rain_prob >= 40);
            return (
              <div key={ci} className="flex flex-wrap items-center justify-between gap-1.5">
                <span>
                  {c.date.slice(5)} 白天{c.dayweather} / 夜间{c.nightweather} {c.nighttemp}~{c.daytemp}℃
                </span>
                {needUmbrella && (
                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-700">
                    建议带伞
                  </span>
                )}
              </div>
            );
          })}
        </div>
      );
    }
    return (
      <div className="space-y-0.5">
        <div className="font-medium text-[#1F2430]">
          {weather?.reason || '实时天气暂未接入'}
        </div>
        {weather?.fallback_hint && (
          <div className="text-[12px] text-[#64748B]">{weather.fallback_hint}</div>
        )}
      </div>
    );
  };

  const renderTrainItemRow = (tr: AiTrainItem, key: React.Key, highlight = false) => (
    <div
      key={key}
      className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg px-3 py-2 text-[12.5px] tabular-nums ${
        highlight ? 'border border-[#DCE6FF] bg-[#F4F8FF]' : 'bg-[#F7F9FC]'
      }`}
    >
      <div className="min-w-0">
        {highlight && (
          <span className="mr-1.5 inline-block rounded bg-[#2B62F6] px-1.5 py-0.5 text-[10.5px] font-semibold text-white">
            推荐
          </span>
        )}
        <span className="font-semibold text-[#2B62F6]">{tr.train_no}</span>
        <span className="ml-2 text-[#1F2430]">
          {tr.depart_time} {tr.from_station} → {tr.arrive_time} {tr.to_station}
        </span>
        <span className="ml-1.5 text-[12px] text-[#64748B]">({tr.duration})</span>
      </div>
      <div className="shrink-0 text-right font-medium">
        <span className={tr.second_class === '无' ? 'text-amber-600' : 'text-emerald-600'}>
          二等:{tr.second_class}
        </span>
        {tr.second_price && (
          <span className="ml-1.5 font-semibold text-[#111827]">¥{tr.second_price}</span>
        )}
      </div>
    </div>
  );

  const renderItineraryLegBox = (
    directionLabel: string,
    leg: AiItineraryLeg | null | undefined,
    toggleKey: string,
  ) => {
    if (!leg) return null;
    const isWindowLimited =
      leg.status === 'past_date' ||
      leg.status === 'out_of_range' ||
      leg.status === 'same_city';
    const alts = leg.alternatives || [];
    const isExpanded = Boolean(expandedAltKeys[toggleKey]);

    return (
      <div className="rounded-lg border border-[#EEF2FA] bg-white p-3 text-[12.5px] text-[#475569]">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
          <span className="flex items-center gap-1.5 font-semibold text-[#1F2430]">
            <Train className="h-4 w-4 shrink-0 text-blue-500" />
            <span>
              {directionLabel}推荐 · {leg.source || '12306 实时车次'}
            </span>
          </span>
          {leg.travel_date && (
            <span className="text-[12px] text-[#64748B] tabular-nums">{leg.travel_date}</span>
          )}
        </div>

        {leg.status === 'ok' && leg.primary ? (
          <div className="space-y-2">
            {renderTrainItemRow(leg.primary, 'primary', !leg.all_sold_out)}
            {((leg.reason_tags && leg.reason_tags.length > 0) || leg.all_sold_out) && (
              <div className="flex flex-wrap items-center gap-1.5">
                {leg.all_sold_out && (
                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-700">
                    候补参考
                  </span>
                )}
                {leg.reason_tags?.map((tag, ti) => (
                  <span
                    key={ti}
                    className="rounded bg-[#EFF5FF] px-2 py-0.5 text-[11px] font-medium text-[#2B62F6]"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}
            {leg.note && <div className="text-[12px] text-amber-700">{leg.note}</div>}

            {alts.length > 0 && (
              <div className="pt-0.5">
                <button
                  type="button"
                  onClick={() => toggleAltTrains(toggleKey)}
                  className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-[11.5px] font-medium text-[#475569] transition hover:border-[#2B62F6] hover:text-[#2B62F6]"
                >
                  {isExpanded ? (
                    <>
                      <ChevronUp className="h-3.5 w-3.5" />
                      <span>收起备选</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="h-3.5 w-3.5" />
                      <span>展开备选（其他 {alts.length} 趟）</span>
                    </>
                  )}
                </button>
                {isExpanded && (
                  <div className="mt-2 space-y-1.5">
                    {alts.map((tr, ti) => renderTrainItemRow(tr, `${toggleKey}_${ti}`, false))}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : isWindowLimited ? (
          <div className="space-y-1 rounded-lg bg-[#F7F9FC] px-3 py-2 text-[12.5px] leading-relaxed">
            <div className="font-medium text-amber-700">
              {leg.note || '当前日期暂不支持查询实时车次'}
            </div>
          </div>
        ) : (
          <div className="leading-relaxed">{leg.note || '请按12306实时车次购票报销'}</div>
        )}
      </div>
    );
  };

  const renderTransitWeatherRow = (
    localTransit?: AiLocalTransitData | null,
    weather?: AiWeatherData | null,
  ) => {
    const showTransit = Boolean(localTransit);
    const showWeather = Boolean(weather);
    if (!showTransit && !showWeather) return null;
    return (
      <div
        className={`grid grid-cols-1 gap-2 ${
          showTransit && showWeather ? 'sm:grid-cols-2' : ''
        }`}
      >
        {showTransit && localTransit && (
          <div className="flex items-start gap-2 rounded-lg border border-[#EEF2FA] bg-white px-3 py-2.5 text-[12.5px] leading-relaxed text-[#475569] tabular-nums">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
            <div className="min-w-0">
              {localTransit.status === 'ok' ? (
                <>
                  <div className="font-semibold text-[#1F2430]">
                    接驳：{localTransit.from_place} → {localTransit.to_place}
                  </div>
                  <div className="mt-0.5">
                    约 {localTransit.distance_km}km · 驾车 {localTransit.duration_min} 分钟
                    {localTransit.taxi_cost ? ` · 打车约 ¥${localTransit.taxi_cost}` : ''}
                  </div>
                </>
              ) : (
                <span>{localTransit.reason || '市内接驳待定位'}</span>
              )}
            </div>
          </div>
        )}

        {showWeather && (
          <div className="flex items-start gap-2 rounded-lg border border-[#EEF2FA] bg-white px-3 py-2.5 text-[12.5px] leading-relaxed text-[#475569] tabular-nums">
            <CloudSun className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
            <div className="min-w-0 w-full">{renderWeatherContent(weather)}</div>
          </div>
        )}
      </div>
    );
  };

  const renderHotelItemCard = (h: AiHotelItem, isRecommended = false) => (
    <div
      key={h.id}
      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#EEF2FA] bg-white px-3 py-2.5 text-[12.5px]"
    >
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 font-semibold text-[#111827]">
          {isRecommended && (
            <span className="rounded bg-[#EFF5FF] px-1.5 py-0.5 text-[10.5px] font-semibold text-[#2B62F6]">
              推荐
            </span>
          )}
          <span>{h.hotelName}</span>
        </div>
        <div className="mt-0.5 text-[12px] text-[#64748B]">
          {h.roomType} · {h.distanceNote} · {h.breakfastIncluded ? '含早' : '不含早'}
        </div>
      </div>
      <div className="shrink-0 text-right">
        <div className="text-[13.5px] font-semibold text-[#2B62F6] tabular-nums">
          ¥{h.corpPrice}/晚
        </div>
        <div className="text-[11.5px] text-emerald-600">{h.bookingChannel}</div>
      </div>
    </div>
  );

  const renderTrainBox = (directionLabel: string, trainData?: AiTrainQueryResult | null) => {
    if (!trainData) return null;
    const isWindowLimited =
      trainData.status === 'past_date' ||
      trainData.status === 'out_of_range' ||
      trainData.status === 'same_city';
    return (
      <div className="rounded-lg border border-[#EEF2FA] bg-white p-3 text-[12.5px] text-[#475569]">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
          <span className="flex items-center gap-1.5 font-semibold text-[#1F2430]">
            <Train className="h-4 w-4 shrink-0 text-blue-500" />
            <span>
              {directionLabel} · {trainData.source || '12306 实时车次'}
            </span>
          </span>
          {trainData.travel_date && (
            <span className="text-[12px] text-[#64748B] tabular-nums">
              {trainData.travel_date}{' '}
              {trainData.total_count ? `共${trainData.total_count}趟` : ''}
            </span>
          )}
        </div>
        {trainData.status === 'ok' && trainData.items && trainData.items.length > 0 ? (
          <div className="space-y-1.5">
            {trainData.items.slice(0, 4).map((tr, ti) => renderTrainItemRow(tr, ti, false))}
          </div>
        ) : isWindowLimited ? (
          <div className="space-y-1 rounded-lg bg-[#F7F9FC] px-3 py-2 text-[12.5px] leading-relaxed">
            <div className="font-medium text-amber-700">
              {trainData.reason || '当前日期暂不支持查询实时车次'}
            </div>
            {trainData.fallback_hint && (
              <div className="text-[12px] text-[#64748B]">{trainData.fallback_hint}</div>
            )}
          </div>
        ) : (
          <div className="leading-relaxed">
            {trainData.fallback_hint || trainData.reason || '请按12306实时车次购票报销'}
          </div>
        )}
      </div>
    );
  };

  const renderCard = (card: AiCardItem, idx: number, msgKey: string) => {
    if (card.card_type === 'weather') {
      const w = card.data;
      const dateBadge = formatDateBadge(w.start_date, w.end_date);
      return (
        <div
          key={idx}
          className="mt-3.5 rounded-xl border border-amber-200/80 bg-[#FFFDF7] p-3.5 text-[13px] text-[#1F2430] sm:p-4"
        >
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5 text-[14px] font-semibold text-amber-700">
              <CloudSun className="h-4 w-4 shrink-0 text-amber-500" />
              <span className="break-words">{card.title}</span>
            </div>
            {dateBadge && (
              <span className="shrink-0 rounded-lg border border-amber-200 bg-white px-2.5 py-1 text-[12px] font-medium text-[#475569] tabular-nums">
                {dateBadge}
              </span>
            )}
          </div>
          <div className="rounded-lg border border-amber-100 bg-white px-3 py-2.5 text-[12.5px] leading-relaxed text-[#475569] tabular-nums">
            {renderWeatherContent(w.weather)}
          </div>
        </div>
      );
    }

    if (card.card_type === 'trip_plan') {
      const d = card.data;
      const dateBadge = formatDateBadge(d.start_date, d.end_date);
      const isItineraryMode =
        d.view_mode === 'itinerary' && Boolean(d.recommended_itinerary);
      const rec = d.recommended_itinerary;

      if (isItineraryMode && rec) {
        const recHotel = rec.accommodation?.recommended || null;
        const transitData = rec.local_transit ?? d.local_transit;
        const weatherData = rec.weather ?? d.weather;
        const showHotelSection =
          Boolean(d.included_sections?.includes('hotel')) || Boolean(rec.accommodation);

        return (
          <div
            key={idx}
            className="mt-3.5 rounded-xl border border-[#DCE6FF] bg-[#F7FAFF] p-3.5 text-[13px] text-[#1F2430] sm:p-4"
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5 text-[14px] font-semibold text-[#2B62F6]">
                <MapPin className="h-4 w-4 shrink-0" />
                <span className="break-words">{card.title}</span>
              </div>
              {dateBadge && (
                <span className="shrink-0 rounded-lg border border-[#E3ECFF] bg-white px-2.5 py-1 text-[12px] font-medium text-[#475569] tabular-nums">
                  {dateBadge}
                </span>
              )}
            </div>

            {d.standard && (
              <div className="mb-2.5 rounded-lg border border-[#EEF2FA] bg-white px-3 py-2.5 text-[12.5px] leading-relaxed text-[#475569] tabular-nums">
                <span className="font-semibold text-[#1F2430]">差标基准（{d.standard.cityTier}）：</span>
                铁路：{d.standard.trainSeat} · 航班：{d.standard.flightClass} · 住宿上限 ¥{d.standard.hotelLimit}/晚 · 餐补 ¥{d.standard.mealAllowance}/天
              </div>
            )}

            <div className="space-y-2.5">
              {/* 1. 去程首推车次（备选默认折叠） */}
              {rec.outbound && renderItineraryLegBox('去程', rec.outbound, `${msgKey}_out`)}

              {/* 2. 市内接驳 */}
              {transitData && renderTransitWeatherRow(transitData, null)}

              {/* 3. 推荐协议酒店 */}
              {showHotelSection && (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#334155]">
                    <Hotel className="h-3.5 w-3.5 text-[#2B62F6]" />
                    <span>推荐协议酒店</span>
                  </div>
                  {recHotel ? (
                    renderHotelItemCard(recHotel, true)
                  ) : (
                    <div className="rounded-lg border border-[#EEF2FA] bg-white px-3 py-2 text-[12.5px] text-[#64748B]">
                      {rec.accommodation?.note ||
                        '协议酒店库暂未查到该城市直连协议酒店，请按差标在「订购·企业商旅」选择。'}
                    </div>
                  )}
                </div>
              )}

              {/* 4. 返程安排 */}
              {rec.return_trip &&
                renderItineraryLegBox('返程', rec.return_trip, `${msgKey}_ret`)}

              {/* 5. 天气提示 */}
              {weatherData && renderTransitWeatherRow(null, weatherData)}
            </div>
          </div>
        );
      }

      const showEmptyHotelHint =
        Boolean(d.included_sections?.includes('hotel')) &&
        (!d.hotels || d.hotels.length === 0);
      const showTransit = Boolean(d.local_transit);
      const showWeather = Boolean(d.weather);
      const hasBodyBoxes =
        Boolean(d.train) || Boolean(d.return_train) || showTransit || showWeather;

      return (
        <div
          key={idx}
          className="mt-3.5 rounded-xl border border-[#DCE6FF] bg-[#F7FAFF] p-3.5 text-[13px] text-[#1F2430] sm:p-4"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5 text-[14px] font-semibold text-[#2B62F6]">
              <MapPin className="h-4 w-4 shrink-0" />
              <span className="break-words">{card.title}</span>
            </div>
            {dateBadge && (
              <span className="shrink-0 rounded-lg border border-[#E3ECFF] bg-white px-2.5 py-1 text-[12px] font-medium text-[#475569] tabular-nums">
                {dateBadge}
              </span>
            )}
          </div>

          {d.standard && (
            <div className="mb-2.5 rounded-lg border border-[#EEF2FA] bg-white px-3 py-2.5 text-[12.5px] leading-relaxed text-[#475569] tabular-nums">
              <span className="font-semibold text-[#1F2430]">差标基准（{d.standard.cityTier}）：</span>
              铁路：{d.standard.trainSeat} · 航班：{d.standard.flightClass} · 住宿上限 ¥{d.standard.hotelLimit}/晚 · 餐补 ¥{d.standard.mealAllowance}/天
            </div>
          )}

          {d.hotels && d.hotels.length > 0 && (
            <div className="mb-2.5 space-y-1.5">
              <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#334155]">
                <Hotel className="h-3.5 w-3.5 text-[#2B62F6]" />
                <span>真实协议酒店库推荐</span>
              </div>
              {d.hotels.slice(0, 2).map((h) => renderHotelItemCard(h, false))}
            </div>
          )}

          {showEmptyHotelHint && (
            <div className="mb-2.5 rounded-lg border border-[#EEF2FA] bg-white px-3 py-2 text-[12.5px] text-[#64748B]">
              协议酒店库暂未查到该城市直连协议酒店，请按差标在「订购·企业商旅」选择。
            </div>
          )}

          {hasBodyBoxes && (
            <div className="space-y-2.5">
              {/* 12306 官方实时车次（去程 + 返程） */}
              {d.train && renderTrainBox('去程', d.train)}
              {d.return_train && renderTrainBox('返程', d.return_train)}

              {/* 高德市内接驳与实时天气 */}
              {renderTransitWeatherRow(d.local_transit, d.weather)}
            </div>
          )}
        </div>
      );
    }

    if (card.card_type === 'prefill_document') {
      const p = card.data;
      return (
        <div
          key={idx}
          className="mt-3.5 rounded-xl border border-[#C7D7FE] bg-[#F5F8FF] p-3.5 text-[13px] text-[#1F2430] sm:p-4"
        >
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5 text-[14px] font-semibold text-[#2B62F6]">
              <FileCheck2 className="h-4 w-4 shrink-0" />
              <span className="break-words">{card.title}</span>
            </div>
            <span className="shrink-0 rounded-full bg-[#2B62F6]/10 px-2.5 py-0.5 text-[11.5px] font-medium text-[#2B62F6]">
              {p.label}
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2 rounded-lg border border-[#E8EEF8] bg-white p-3 text-[12.5px] leading-relaxed text-[#475569] tabular-nums sm:grid-cols-2">
            <div className="sm:col-span-2 break-words">
              <span className="text-[#64748B]">单据标题：</span>
              <span className="font-semibold text-[#111827]">{p.title}</span>
            </div>
            <div>
              <span className="text-[#64748B]">出差城市：</span>
              <span className="text-[#1F2430]">{p.city || '待补充'}</span>
            </div>
            <div>
              <span className="text-[#64748B]">预估金额：</span>
              <span className="font-semibold text-[#2B62F6]">{p.amount ? `¥${p.amount}` : '待填'}</span>
            </div>
            {p.amountBreakdown && (
              <div className="sm:col-span-2 text-[12px] text-[#64748B]">
                预算构成：{p.amountBreakdown}
              </div>
            )}
            <div className="sm:col-span-2">
              <span className="text-[#64748B]">起止日期：</span>
              <span className="text-[#1F2430]">{p.startDate} 至 {p.endDate}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleOpenPrefill(p)}
            className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#2B62F6] py-2.5 text-[13px] font-semibold text-white transition hover:bg-[#1E50DB]"
          >
            <span>一键带入单据并去提交</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      );
    }

    if (card.card_type === 'finance_summary') {
      const f = card.data;
      return (
        <div
          key={idx}
          className="mt-3.5 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 text-[13px] text-[#1F2430] sm:p-4"
        >
          <div className="mb-2.5 flex items-center gap-1.5 text-[14px] font-semibold text-emerald-700">
            <Wallet className="h-4 w-4 shrink-0" />
            <span>{card.title}</span>
          </div>
          <div className="space-y-2">
            {f.budgets.map((b, i) => (
              <div
                key={i}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-100/80 bg-white px-3 py-2 text-[12.5px] tabular-nums"
              >
                <span className="text-[#475569]">{b.scopeLabel}（{b.scopeName}）</span>
                <span className="font-semibold text-emerald-700">剩余 ¥{b.remainingAmount} / 总额 ¥{b.totalAmount}</span>
              </div>
            ))}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-100/80 bg-white px-3 py-2 text-[12.5px] tabular-nums">
              <span className="text-[#475569]">未使用发票夹</span>
              <span className="font-semibold text-[#2B62F6]">
                {f.unusedInvoices.count} 张 · 合计 ¥{f.unusedInvoices.totalAmount}
              </span>
            </div>
            {f.pendingDocuments.length > 0 && (
              <div className="rounded-lg border border-emerald-100/80 bg-white px-3 py-2 text-[12.5px] leading-relaxed text-[#475569]">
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
      <div className="mt-3 flex flex-wrap gap-1.5">
        {citations.map((c) => (
          <span
            key={c.id}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11.5px] font-medium ${
              c.source === 'L2_FAQ'
                ? 'border border-amber-200 bg-amber-50 text-amber-700'
                : 'border border-blue-100 bg-blue-50 text-[#2B62F6]'
            }`}
          >
            <BookOpenCheck className="h-3.5 w-3.5" />
            <span>{c.source === 'L2_FAQ' ? '权威纠错' : '制度文档'} · {c.title}</span>
          </span>
        ))}
      </div>
    );
  };

  const renderHistorySidebar = () => (
    <div className="flex h-full flex-col justify-between">
      {/* 顶部新建对话按钮 */}
      <div className="border-b border-[#EEF2F7] p-3.5">
        <button
          type="button"
          onClick={handleNewChat}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#DCE6FF] bg-white px-3.5 py-2.5 text-[13px] font-semibold text-[#2B62F6] shadow-xs transition hover:border-[#2B62F6] hover:bg-[#EFF5FF]"
        >
          <MessageSquarePlus className="h-4 w-4" />
          <span>开启新对话</span>
        </button>
      </div>

      {/* 历史会话列表 */}
      <div className="ai-scrollbar flex-1 overflow-y-auto px-3 py-3">
        <div className="mb-2 flex items-center justify-between px-2 text-[11px] font-medium text-[#94A3B8]">
          <span>近期对话（{conversations.length}）</span>
          {loadingHistory && <Loader2 className="h-3 w-3 animate-spin text-[#2B62F6]" />}
        </div>

        {!loadingHistory && conversations.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#E2E8F0] bg-white/60 px-3 py-6 text-center text-xs text-[#94A3B8]">
            暂无历史会话
            <div className="mt-1 text-[11px] text-[#CBD5E1]">发送问题后将自动保存</div>
          </div>
        ) : (
          <div className="space-y-1">
            {conversations.map((c) => {
              const active = conversationId === c.id;
              return (
                <div
                  key={c.id}
                  onClick={() => handleSelectConversation(c.id)}
                  className={`group flex cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-[12.5px] transition ${
                    active
                      ? 'bg-[#EEF4FF] font-semibold text-[#2B62F6]'
                      : 'text-[#475569] hover:bg-white hover:text-[#1F2430]'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate">{c.title || '未命名对话'}</div>
                    <div className="mt-0.5 text-[10.5px] font-normal text-[#94A3B8] tabular-nums">
                      {formatDateShort(c.updatedAt || c.createdAt).slice(5)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => handleDeleteConversation(e, c.id)}
                    title="删除对话"
                    className="shrink-0 rounded-md p-1 text-[#94A3B8] opacity-0 transition hover:bg-rose-50 hover:text-rose-500 group-hover:opacity-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 底部员工上下文卡与快捷跳转 */}
      <div className="space-y-2.5 border-t border-[#EEF2F7] bg-white/70 p-3.5">
        <div className="rounded-xl border border-[#EAEFF6] bg-white p-3 text-xs">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
            <span className="truncate font-semibold text-[#1F2430]">
              {user?.name || '当前员工'}
            </span>
            {isAdmin && (
              <span className="shrink-0 rounded bg-[#EFF5FF] px-1.5 py-0.5 text-[10px] font-medium text-[#2B62F6]">
                管理员
              </span>
            )}
          </div>
          <div className="mt-1 truncate text-[11px] text-[#64748B]">
            {user?.department || '部门'} · {user?.title || '员工'}
          </div>
          <div className="mt-1 text-[10.5px] text-[#94A3B8]">
            {isAdmin ? '已关联差标预算 · 支持纠错入库' : '已自动关联个人差标与部门预算'}
          </div>
        </div>

        <button
          type="button"
          onClick={() => navigate('/order')}
          className="flex w-full items-center justify-between rounded-xl border border-[#EAEFF6] bg-white px-3 py-2 text-xs font-medium text-[#475569] transition hover:border-[#2B62F6] hover:text-[#2B62F6]"
        >
          <span>前往新建单据</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );

  return (
    <section
      aria-label="商旅 AI 助手"
      className="flex h-full w-full overflow-hidden rounded-2xl border border-[#E4EAF5] bg-white shadow-[0_4px_24px_rgba(15,23,42,0.05)]"
    >
      {/* 桌面端常驻历史会话侧栏 */}
      {sidebarOpen && (
        <aside className="hidden h-full w-[260px] shrink-0 flex-col border-r border-[#EEF2F7] bg-[#F8FAFD] lg:flex">
          {renderHistorySidebar()}
        </aside>
      )}

      {/* 移动端历史会话抽屉 */}
      {mobileHistoryOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-black/40 lg:hidden"
          onClick={() => setMobileHistoryOpen(false)}
        >
          <aside
            className="flex h-full w-[272px] flex-col bg-[#F8FAFD] shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#EEF2F7] px-4 py-3">
              <span className="text-sm font-semibold text-[#1F2430]">历史对话</span>
              <button
                type="button"
                onClick={() => setMobileHistoryOpen(false)}
                className="rounded-lg p-1 text-gray-400 hover:bg-gray-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-hidden">{renderHistorySidebar()}</div>
          </aside>
        </div>
      )}

      {/* 右侧主对话工作区 */}
      <div className="flex min-w-0 flex-1 flex-col bg-gradient-to-b from-[#FAFBFD] via-white to-[#FAFBFD]">
        {/* 精简顶栏 */}
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-[#EEF2F7] bg-white/90 px-4 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              title={sidebarOpen ? '收起历史栏' : '展开历史栏'}
              className="hidden h-8 w-8 items-center justify-center rounded-lg text-[#64748B] transition hover:bg-[#F1F5F9] hover:text-[#1F2430] lg:flex"
            >
              {sidebarOpen ? (
                <PanelLeftClose className="h-4 w-4" />
              ) : (
                <PanelLeftOpen className="h-4 w-4" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setMobileHistoryOpen(true)}
              title="历史对话"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#64748B] transition hover:bg-[#F1F5F9] hover:text-[#1F2430] lg:hidden"
            >
              <History className="h-4 w-4" />
            </button>

            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#2B62F6] to-[#4F7FFF] text-white shadow-xs">
              <Sparkles className="h-4 w-4" />
            </div>

            <div className="flex min-w-0 items-center gap-2">
              <h1 className="truncate text-[15px] font-semibold text-[#111827]">商旅 AI 助手</h1>
              <span className="hidden rounded-full border border-[#DCE6FF] bg-[#F4F8FF] px-2.5 py-0.5 text-[11px] font-medium text-[#2B62F6] sm:inline-block">
                已关联差标 · 12306 · 协议酒店
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleNewChat}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#475569] transition hover:border-[#2B62F6] hover:text-[#2B62F6]"
              >
                <PlusCircle className="h-3.5 w-3.5" />
                <span>新对话</span>
              </button>
            )}
          </div>
        </header>

        {/* 中间内容区：空态欢迎页 / 对话流 */}
        <div
          ref={scrollRef}
          className="ai-scrollbar flex-1 overflow-y-auto px-4 py-6 sm:px-6"
        >
          {messages.length === 0 && !statusStep ? (
            <div className="mx-auto flex min-h-full max-w-3xl flex-col justify-center py-4">
              {/* 欢迎头 */}
              <div className="mb-8 text-center">
                <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#2B62F6] to-[#5B86FF] text-white shadow-[0_8px_24px_rgba(43,98,246,0.28)]">
                  <Sparkles className="h-7 w-7" />
                </div>
                <h2 className="text-xl font-bold tracking-tight text-[#111827] sm:text-2xl">
                  你好，{user?.name || '同事'}！我是商旅 AI 助手
                </h2>
                <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-[#64748B]">
                  已自动关联你在 <span className="font-medium text-[#334155]">{user?.department || '部门'} · {user?.title || '员工'}</span> 的差标与预算体系，可随时为你规划行程、预填单据、查询业财数据或诊断问题。
                </p>

                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  {['12306 实时车次', '企业协议酒店', '预算与票夹查询', '截图报错诊断'].map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full border border-[#E6ECF8] bg-white px-3 py-1 text-[11.5px] font-medium text-[#475569] shadow-[0_1px_4px_rgba(15,23,42,0.03)]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>

              {/* 2×2 场景快捷指令卡片 */}
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                {QUICK_PROMPTS.map((item) => {
                  const Icon = item.Icon;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => handleSend(item.prompt)}
                      className="group flex flex-col justify-between rounded-2xl border border-[#E6ECF8] bg-white p-4 text-left shadow-[0_2px_10px_rgba(15,23,42,0.03)] transition hover:-translate-y-0.5 hover:border-[#2B62F6]/60 hover:shadow-[0_6px_20px_rgba(43,98,246,0.08)]"
                    >
                      <div>
                        <div className="mb-2.5 flex items-center justify-between">
                          <div className="flex items-center gap-2.5">
                            <div
                              className={`flex h-9 w-9 items-center justify-center rounded-xl ${item.iconBg} ${item.iconColor}`}
                            >
                              <Icon className="h-[18px] w-[18px]" />
                            </div>
                            <span className="text-sm font-semibold text-[#111827]">
                              {item.title}
                            </span>
                          </div>
                          <span className="rounded-md bg-[#F4F7FC] px-2 py-0.5 text-[10.5px] font-medium text-[#64748B]">
                            {item.badge}
                          </span>
                        </div>
                        <p className="text-xs leading-relaxed text-[#64748B]">{item.desc}</p>
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#F1F5F9] pt-2.5 text-[11.5px] text-[#2B62F6]">
                        <span className="truncate font-medium">“{item.prompt}”</span>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-5">
              {messages.map((m, idx) => {
                const isLastAssistant = idx === messages.length - 1 && m.role === 'assistant';
                return (
                  <div
                    key={m.id}
                    className={`flex ${m.role === 'user' ? 'justify-end' : 'items-start gap-3'}`}
                  >
                    {m.role === 'assistant' && (
                      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#2B62F6] to-[#4F7FFF] text-white shadow-xs">
                        <Sparkles className="h-4 w-4" />
                      </div>
                    )}

                    <div
                      className={`min-w-0 break-words ${
                        m.role === 'user'
                          ? 'max-w-[85%] rounded-2xl rounded-tr-md bg-gradient-to-r from-[#2B62F6] to-[#3B71FF] px-4 py-2.5 text-[13.5px] leading-[1.65] text-white shadow-[0_2px_10px_rgba(43,98,246,0.2)] sm:text-[14px]'
                          : 'flex-1 rounded-2xl rounded-tl-md border border-[#E6ECF8] bg-white px-4 py-3.5 text-[13.5px] leading-[1.75] text-[#263042] shadow-[0_2px_10px_rgba(15,23,42,0.03)] sm:px-5 sm:py-4 sm:text-[14px]'
                      }`}
                    >
                      {m.images && m.images.length > 0 && (
                        <div className="mb-2.5 flex flex-wrap gap-2">
                          {m.images.map((img, i) => (
                            <img
                              key={i}
                              src={img}
                              alt="上传截图"
                              className="max-h-32 rounded-lg border border-white/30 object-contain"
                            />
                          ))}
                        </div>
                      )}

                      {m.role === 'assistant' ? (
                        m.content ? (
                          <AiMarkdown content={m.content} />
                        ) : sending ? (
                          <div className="flex items-center gap-2 text-[13px] text-[#64748B]">
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#2B62F6]" />
                            <span>{statusStep || '思考整理中...'}</span>
                          </div>
                        ) : null
                      ) : (
                        <div className="whitespace-pre-wrap break-words">{m.content}</div>
                      )}

                      {m.role === 'assistant' &&
                        m.cards?.map((c, ci) => renderCard(c, ci, `${m.id}_${ci}`))}
                      {m.role === 'assistant' && renderCitations(m.citations)}

                      {m.role === 'assistant' && isLastAssistant && Boolean(m.content) && Boolean(statusStep) && (
                        <div className="mt-3 flex items-center gap-2 rounded-lg bg-[#F1F5FA] px-3 py-1.5 text-[12px] text-[#64748B]">
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#2B62F6]" />
                          <span>{statusStep}</span>
                        </div>
                      )}

                      {m.role === 'assistant' && isAdmin && m.content && !sending && (
                        <div className="mt-3 flex justify-end border-t border-gray-200/70 pt-2">
                          <button
                            type="button"
                            onClick={() => handleOpenFaqModal(idx)}
                            className="inline-flex items-center gap-1 text-[12px] font-medium text-[#2B62F6] hover:underline"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            <span>纠正并入库（管理员）</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 底部固定多行输入台 */}
        <div className="shrink-0 border-t border-[#EEF2F7] bg-white/95 px-4 py-3.5 sm:px-6">
          <div className="mx-auto max-w-3xl">
            {pendingImages.length > 0 && (
              <div className="mb-2.5 flex flex-wrap gap-2">
                {pendingImages.map((img, i) => (
                  <div key={i} className="relative">
                    <img
                      src={img}
                      alt="待发送截图"
                      className="h-14 w-14 rounded-xl border border-[#DCE6FF] object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setPendingImages((prev) => prev.filter((_, idx) => idx !== i))}
                      className="absolute -right-1.5 -top-1.5 rounded-full bg-gray-800 p-0.5 text-white shadow"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="rounded-2xl border border-[#D6E2FF] bg-[#FAFBFD] px-3.5 pb-2.5 pt-3 transition focus-within:border-[#2B62F6] focus-within:bg-white focus-within:shadow-[0_0_0_3px_rgba(43,98,246,0.08)]">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleImagePick}
              />

              <textarea
                ref={textareaRef}
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onPaste={handlePaste}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder="问制度规范、查询车次酒店与预算，或粘贴报错/发票截图..."
                className="max-h-[140px] w-full resize-none bg-transparent text-[13.5px] leading-relaxed text-[#1F2430] placeholder:text-[#94A3B8] outline-none sm:text-sm"
              />

              <div className="mt-2 flex items-center justify-between gap-2 border-t border-[#EEF2F7] pt-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    title="上传报错截图或票据"
                    className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-[#64748B] transition hover:bg-[#EEF4FF] hover:text-[#2B62F6]"
                  >
                    <ImagePlus className="h-4 w-4" />
                    <span>上传截图/票据</span>
                  </button>
                  <span className="hidden text-[11px] text-[#94A3B8] sm:inline">
                    支持 Ctrl+V 粘贴截图 · Enter 发送
                  </span>
                </div>

                <button
                  type="button"
                  disabled={sending || (!input.trim() && pendingImages.length === 0)}
                  onClick={() => handleSend()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#2B62F6] px-4 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#1E50DB] disabled:opacity-45"
                >
                  {sending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  <span>发送</span>
                </button>
              </div>
            </div>
          </div>
        </div>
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
                  <option value="费控">费控</option>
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
