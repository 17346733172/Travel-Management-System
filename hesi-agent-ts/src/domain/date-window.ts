const MS_PER_DAY = 86_400_000;

/** 安全解析 YYYY-MM-DD（或 ISO 前缀）为标准 YYYY-MM-DD；非法日期返回 null。 */
export function parseIsoDate(dateStr?: string | null): string | null {
  const cleaned = (dateStr ?? "").trim().slice(0, 10);
  const match = cleaned.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() + 1 !== month ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return formatUtcDate(dt);
}

export function formatUtcDate(dt: Date): string {
  const y = String(dt.getUTCFullYear()).padStart(4, "0");
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function toUtcDate(isoDate: string): Date {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function addDaysIso(isoDate: string, days: number): string {
  const dt = toUtcDate(isoDate);
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatUtcDate(dt);
}

export function diffDaysIso(targetIso: string, baseIso: string): number {
  const t = toUtcDate(targetIso).getTime();
  const b = toUtcDate(baseIso).getTime();
  return Math.round((t - b) / MS_PER_DAY);
}

/** 获取 Asia/Shanghai 时区下的当前 YYYY-MM-DD。 */
export function getShanghaiTodayIso(now: Date = new Date()): string {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return fmt.format(now);
}

/** 统一时间基准：优先使用上下文传入日期，否则取上海时区当前日期。 */
export function resolveTodayIso(todayStr?: string | null): string {
  return parseIsoDate(todayStr) ?? getShanghaiTodayIso();
}

export type DateWindowStatus = "unspecified" | "past_date" | "out_of_range" | "in_window";

export interface DateWindowEvaluation {
  status: DateWindowStatus;
  parsedIso: string | null;
  diffDays: number | null;
}

/** 统一评估目标日期相对当前基准日的时间窗口状态。 */
export function evaluateDateWindow(
  targetDate: string | null | undefined,
  maxAheadDays: number,
  todayIso?: string,
): DateWindowEvaluation {
  const parsedIso = parseIsoDate(targetDate);
  if (!parsedIso) {
    return { status: "unspecified", parsedIso: null, diffDays: null };
  }
  const baseIso = resolveTodayIso(todayIso);
  const diff = diffDaysIso(parsedIso, baseIso);
  if (diff < 0) {
    return { status: "past_date", parsedIso, diffDays: diff };
  }
  if (diff > maxAheadDays) {
    return { status: "out_of_range", parsedIso, diffDays: diff };
  }
  return { status: "in_window", parsedIso, diffDays: diff };
}

/** 返回中文星期名称，如 "星期日"。 */
export function formatWeekdayCn(isoDate: string): string {
  const parsed = parseIsoDate(isoDate);
  if (!parsed) return "";
  const dt = toUtcDate(parsed);
  const names = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
  return names[dt.getUTCDay()] ?? "";
}

/** 根据起止日期计算行程天数（含首尾，最小 1）与住宿晚数。 */
export function calcTripDaysAndNights(startDate?: string, endDate?: string): { days: number; nights: number } {
  const s = parseIsoDate(startDate);
  const e = parseIsoDate(endDate || startDate);
  if (!s || !e) return { days: 1, nights: 0 };
  const days = Math.max(1, diffDaysIso(e, s) + 1);
  const nights = Math.max(0, days - 1);
  return { days, nights };
}

/**
 * 确定性提取文本中的起止日期（YYYY-MM-DD），支持：
 * - 显式 YYYY-MM-DD
 * - 中文 M月D日（含跨年判定：非历史语境且早于基准日 >30 天自动顺延次年）
 * - 相对日期（前天/昨天/今天/明天/后天/下周X）
 */
export function extractDateRange(
  text: string,
  baseDateStr?: string | null,
  defaultDays = 2,
): [string, string] {
  const baseIso = resolveTodayIso(baseDateStr);
  const baseDt = toUtcDate(baseIso);

  const isoMatches: string[] = text.match(/20\d{2}-\d{1,2}-\d{1,2}/g) ?? [];
  if (isoMatches.length >= 2) {
    const s = parseIsoDate(isoMatches[0]) ?? isoMatches[0] ?? "";
    const e = parseIsoDate(isoMatches[1]) ?? isoMatches[1] ?? "";
    return [s, e];
  }
  if (isoMatches.length === 1) {
    const startIso = parseIsoDate(isoMatches[0]);
    if (startIso) {
      const daysMatch = text.match(/(\d+)\s*天/);
      const days = daysMatch ? Number(daysMatch[1]) : defaultDays;
      return [startIso, addDaysIso(startIso, Math.max(1, days) - 1)];
    }
  }

  const cnMatches = [...text.matchAll(/(\d{1,2})月(\d{1,2})[日号]?/g)];
  if (cnMatches.length > 0) {
    const isHistoricalCtx = ["报销", "昨天", "前天", "上周"].some((k) => text.includes(k));
    const parsedList: string[] = [];
    const baseYear = baseDt.getUTCFullYear();
    for (const m of cnMatches.slice(0, 2)) {
      const month = Number(m[1]);
      const day = Number(m[2]);
      let candidate = parseIsoDate(`${baseYear}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`);
      if (candidate && !isHistoricalCtx && diffDaysIso(baseIso, candidate) > 30) {
        const nextYearCand = parseIsoDate(
          `${baseYear + 1}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
        );
        if (nextYearCand) {
          candidate = nextYearCand;
        }
      }
      if (candidate) {
        parsedList.push(candidate);
      }
    }
    if (parsedList.length >= 2) {
      return [parsedList[0], parsedList[1]];
    }
    if (parsedList.length === 1) {
      const daysMatch = text.match(/(\d+)\s*天/);
      const days = daysMatch ? Number(daysMatch[1]) : defaultDays;
      const s = parsedList[0];
      return [s, addDaysIso(s, Math.max(1, days) - 1)];
    }
  }

  let startIso: string | null = null;
  let isPastRelative = false;

  if (text.includes("前天")) {
    startIso = addDaysIso(baseIso, -2);
    isPastRelative = true;
  } else if (text.includes("昨天") || text.includes("昨日")) {
    startIso = addDaysIso(baseIso, -1);
    isPastRelative = true;
  } else if (text.includes("今天") || text.includes("今日")) {
    startIso = baseIso;
  } else if (text.includes("明天")) {
    startIso = addDaysIso(baseIso, 1);
  } else if (text.includes("后天")) {
    startIso = addDaysIso(baseIso, 2);
  } else {
    // 匹配“下周X”：JS getUTCDay() 中 周日=0, 周一=1...周六=6；转为 Python weekday（周一=0..周日=6）
    const weekMap: Record<string, number> = {
      一: 0,
      二: 1,
      三: 2,
      四: 3,
      五: 4,
      六: 5,
      日: 6,
      天: 6,
    };
    const mWeek = text.match(/下周([一二三四五六日天])/);
    if (mWeek) {
      const targetWd = weekMap[mWeek[1]];
      const pyWeekday = (baseDt.getUTCDay() + 6) % 7;
      const daysAhead = 7 - pyWeekday + targetWd;
      startIso = addDaysIso(baseIso, daysAhead);
    }
  }

  if (startIso) {
    const daysMatch = text.match(/(\d+)\s*天/);
    let days: number;
    if (daysMatch) {
      days = Number(daysMatch[1]);
    } else if (isPastRelative) {
      days = 1;
    } else {
      days = defaultDays;
    }
    return [startIso, addDaysIso(startIso, Math.max(1, days) - 1)];
  }

  return ["", ""];
}

/**
 * 跨年日期防呆纠偏：当用户输入中包含 M月D日 且非历史报销语境，
 * 但模型错误给出了早于基准日 30 天以上的当年日期时，自动修正为次年。
 */
export function fixCrossYearIfNeeded(
  isoDate: string,
  userText: string,
  todayIso?: string,
): string {
  const parsed = parseIsoDate(isoDate);
  if (!parsed) return isoDate;
  const baseIso = resolveTodayIso(todayIso);
  const hasExplicitYear = /20\d{2}/.test(userText);
  const hasMonthDay = /\d{1,2}月\d{1,2}[日号]?/.test(userText);
  const isHistoricalCtx = ["报销", "昨天", "前天", "上周", "去年"].some((k) => userText.includes(k));
  if (!hasExplicitYear && hasMonthDay && !isHistoricalCtx && diffDaysIso(baseIso, parsed) > 30) {
    const [y, m, d] = parsed.split("-");
    const nextYear = parseIsoDate(`${Number(y) + 1}-${m}-${d}`);
    if (nextYear) return nextYear;
  }
  return parsed;
}
