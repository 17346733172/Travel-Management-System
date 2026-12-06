import type {
  CardItem,
  CitationItem,
  IntentType,
  TripQueryResult,
  UserContext,
  VisionExtractResult,
} from "../types/contracts.js";

export interface DeferredHandle {
  promise: Promise<void>;
  resolve: () => void;
}

/** 单次对话请求上下文：负责收集意图、结构化卡片、知识库引用与跨工具并发协同状态。 */
export class TurnContext {
  readonly userContext: UserContext;
  readonly visionResult: VisionExtractResult;
  readonly rawMessage: string;
  readonly onStatus?: (step: string) => void;

  readonly intents = new Set<IntentType>();
  readonly cards: CardItem[] = [];
  readonly citations: CitationItem[] = [];

  lastTripResult: TripQueryResult | null = null;
  lastTripIsRoundTrip: boolean | null = null;

  private pendingTripDeferred: DeferredHandle | null = null;

  constructor(params: {
    userContext: UserContext;
    visionResult: VisionExtractResult;
    rawMessage: string;
    onStatus?: (step: string) => void;
  }) {
    this.userContext = params.userContext;
    this.visionResult = params.visionResult;
    this.rawMessage = params.rawMessage;
    this.onStatus = params.onStatus;
  }

  emitStatus(step: string): void {
    this.onStatus?.(step);
  }

  addCard(card: CardItem): void {
    // 同类型卡片若重复生成，保留最新一次完整结果
    const idx = this.cards.findIndex((c) => c.card_type === card.card_type);
    if (idx >= 0) {
      this.cards[idx] = card;
    } else {
      this.cards.push(card);
    }
  }

  addCitations(items: CitationItem[]): void {
    for (const item of items) {
      if (!this.citations.some((c) => c.id === item.id)) {
        this.citations.push(item);
      }
    }
  }

  /** 注册本轮存在待完成行程查询的同步屏障（在 beforeToolCall 阶段调用，零竞态）。 */
  registerPendingTrip(): void {
    if (this.pendingTripDeferred) return;
    let resolveFn!: () => void;
    const promise = new Promise<void>((resolve) => {
      resolveFn = resolve;
    });
    this.pendingTripDeferred = { promise, resolve: resolveFn };
  }

  /** 标记本轮行程查询已完成，唤醒等待中的预填工具。 */
  resolvePendingTrip(): void {
    if (this.pendingTripDeferred) {
      this.pendingTripDeferred.resolve();
      this.pendingTripDeferred = null;
    }
  }

  /** 若本轮有并行执行中的行程查询，等待其产出后再做预算协同。 */
  async waitForPendingTrip(): Promise<void> {
    if (this.pendingTripDeferred) {
      await this.pendingTripDeferred.promise;
    }
  }

  /** 按前端展示习惯排好卡片顺序：trip_plan / weather -> prefill_document -> finance_summary。 */
  getOrderedCards(): CardItem[] {
    const order: Record<CardItem["card_type"], number> = {
      trip_plan: 0,
      weather: 1,
      prefill_document: 2,
      finance_summary: 3,
    };
    return [...this.cards].sort((a, b) => order[a.card_type] - order[b.card_type]);
  }
}
