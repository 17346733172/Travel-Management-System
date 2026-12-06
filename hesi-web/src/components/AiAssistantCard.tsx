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
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { aiAssistantApi } from '../api/services';
import { useAuthStore } from '../stores/useAuthStore';
import { useToastStore } from './Toast';
import { AiMarkdown } from './AiMarkdown';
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
  const [expandedAltKeys, setExpandedAltKeys] = useState<Record<string, boolean>>({});

  const toggleAltTrains = (key: string) => {
    setExpandedAltKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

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
                        '协议酒店库暂未查到该城市直连协议酒店，请按差标在「订购·合思商旅」选择。'}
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
              协议酒店库暂未查到该城市直连协议酒店，请按差标在「订购·合思商旅」选择。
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
                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                : 'bg-blue-50 text-[#2B62F6] border border-blue-100'
            }`}
          >
            <BookOpenCheck className="h-3.5 w-3.5" />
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
              <h2 className="text-[15px] font-semibold text-[#111827]">商旅 AI 助手</h2>
            </div>
            <p className="text-[12px] text-[#64748B]">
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
        <div className="mt-3.5 rounded-2xl border border-[#E2EBFF] bg-[#FAFBFD] p-3.5 sm:p-4">
          {messages.length > 0 && (
            <div
              ref={scrollRef}
              className="ai-scrollbar max-h-[540px] space-y-4 overflow-y-auto pr-1.5"
            >
              {messages.map((m, idx) => (
                <div
                  key={m.id}
                  className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`min-w-0 break-words ${
                      m.role === 'user'
                        ? 'max-w-[88%] rounded-2xl rounded-tr-md bg-[#2B62F6] px-4 py-2.5 text-[13.5px] leading-[1.65] text-white shadow-[0_2px_8px_rgba(43,98,246,0.18)] sm:text-[14px]'
                        : 'w-full rounded-2xl rounded-tl-md border border-[#E6ECF8] bg-white px-4 py-3.5 text-[13.5px] leading-[1.75] text-[#263042] shadow-[0_2px_10px_rgba(15,23,42,0.03)] sm:max-w-[96%] sm:px-5 sm:py-4 sm:text-[14px]'
                    }`}
                  >
                    {m.images && m.images.length > 0 && (
                      <div className="mb-2.5 flex flex-wrap gap-2">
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
                    {m.role === 'assistant' ? (
                      m.content ? (
                        <AiMarkdown content={m.content} />
                      ) : sending ? (
                        <div className="text-[13px] text-[#64748B]">思考整理中...</div>
                      ) : null
                    ) : (
                      <div className="whitespace-pre-wrap break-words">{m.content}</div>
                    )}

                    {m.role === 'assistant' &&
                      m.cards?.map((c, ci) => renderCard(c, ci, `${m.id}_${ci}`))}
                    {m.role === 'assistant' && renderCitations(m.citations)}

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
              ))}
            </div>
          )}

          {/* 静默工具执行进度条 */}
          {statusStep && (
            <div
              className={`${messages.length > 0 ? 'mt-2.5 ' : ''}flex items-center gap-2 rounded-lg bg-[#F1F5FA] px-3.5 py-2 text-[12.5px] text-[#64748B]`}
            >
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#2B62F6]" />
              <span>{statusStep}</span>
            </div>
          )}
        </div>
      )}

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
