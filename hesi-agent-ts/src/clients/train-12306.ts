import {
  addDaysIso,
  evaluateDateWindow,
  resolveTodayIso,
} from "../domain/date-window.js";
import type { TrainItem, TrainQueryResult } from "../types/contracts.js";

const API_BASE = "https://kyfw.12306.cn";
const WEB_URL = "https://www.12306.cn/index/";
const TICKETS_INIT_URL = "https://kyfw.12306.cn/otn/leftTicket/init";

const REQUEST_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "application/json, text/javascript, */*; q=0.01",
  "Accept-Language": "zh-CN,zh;q=0.9",
};

/** 主要商旅城市核心高铁枢纽站白名单（避免郊区站挤出主站）。 */
export const MAIN_HUB_STATIONS: Record<string, Set<string>> = {
  上海: new Set(["上海虹桥", "上海", "上海南"]),
  北京: new Set(["北京南", "北京西", "北京", "北京朝阳", "北京丰台"]),
  广州: new Set(["广州南", "广州东", "广州", "广州白云"]),
  深圳: new Set(["深圳北", "福田", "深圳", "深圳东"]),
  杭州: new Set(["杭州东", "杭州西", "杭州", "杭州南"]),
  武汉: new Set(["武汉", "汉口", "武昌"]),
  成都: new Set(["成都东", "成都南", "成都西"]),
  南京: new Set(["南京南", "南京"]),
  苏州: new Set(["苏州", "苏州北", "苏州园区"]),
  重庆: new Set(["重庆北", "重庆西", "沙坪坝"]),
  西安: new Set(["西安北", "西安"]),
  天津: new Set(["天津西", "天津南", "天津"]),
  长沙: new Set(["长沙南", "长沙"]),
  郑州: new Set(["郑州东", "郑州"]),
};

const TICKET_DATA_KEYS = [
  "secret_Sstr",
  "button_text_info",
  "train_no",
  "station_train_code",
  "start_station_telecode",
  "end_station_telecode",
  "from_station_telecode",
  "to_station_telecode",
  "start_time",
  "arrive_time",
  "lishi",
  "canWebBuy",
  "yp_info",
  "start_train_date",
  "train_seat_feature",
  "location_code",
  "from_station_no",
  "to_station_no",
  "is_support_card",
  "controlled_train_flag",
  "gg_num",
  "gr_num",
  "qt_num",
  "rw_num",
  "rz_num",
  "tz_num",
  "wz_num",
  "yb_num",
  "yw_num",
  "yz_num",
  "ze_num",
  "zy_num",
  "swz_num",
  "srrb_num",
  "yp_ex",
  "seat_types",
  "exchange_train_flag",
  "houbu_train_flag",
  "houbu_seat_limit",
  "yp_info_new",
];

interface StationMeta {
  stationName: string;
  stationCode: string;
  city: string;
}

interface CacheState {
  stationsByCode: Record<string, StationMeta>;
  cityToCode: Record<string, string>;
  stationNameToCode: Record<string, string>;
  leftTicketPath: string;
  cookieHeader: string;
  stationLoadedAt: number;
  cookieLoadedAt: number;
}

const cache: CacheState = {
  stationsByCode: {},
  cityToCode: {},
  stationNameToCode: {},
  leftTicketPath: "leftTicket/queryG",
  cookieHeader: "",
  stationLoadedAt: 0,
  cookieLoadedAt: 0,
};

let stationLoadPromise: Promise<void> | null = null;
let cookieLoadPromise: Promise<void> | null = null;

const STATION_TTL_MS = 12 * 3600 * 1000;
const COOKIE_TTL_MS = 10 * 60 * 1000;

export function durationToMinutes(dur: string): number {
  const parts = (dur || "").split(":");
  if (parts.length !== 2) return 9999;
  const hh = Number(parts[0]);
  const mm = Number(parts[1]);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return 9999;
  return hh * 60 + mm;
}

export function parseHhmmMinutes(t: string): number | null {
  const cleaned = (t || "").trim();
  const idx = cleaned.indexOf(":");
  if (idx === -1) return null;
  const hh = Number(cleaned.slice(0, idx));
  const mm = Number(cleaned.slice(idx + 1));
  if (Number.isInteger(hh) && Number.isInteger(mm) && hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
    return hh * 60 + mm;
  }
  return null;
}

export function isTicketAvailable(val: unknown): boolean | null {
  if (val === null || val === undefined) return null;
  const s = String(val).trim();
  if (!s) return null;
  if (s === "有" || s === "充足") return true;
  if (/^\d+$/.test(s)) return Number(s) > 0;
  if (s === "无" || s === "--" || s === "0" || s === "候补") return false;
  return null;
}

export function isOvernightTrain(departTime: string, arriveTime: string, duration: string): boolean {
  const durMin = durationToMinutes(duration);
  if (durMin < 9999 && durMin >= 720) return true;
  const depMin = parseHhmmMinutes(departTime);
  const arrMin = parseHhmmMinutes(arriveTime);
  if (depMin !== null && arrMin !== null) {
    if (arrMin < depMin) return true;
    if (durMin < 9999 && depMin + durMin >= 1440) return true;
  }
  return false;
}

function formatPriceValue(rawTenths: number): string {
  if (!Number.isFinite(rawTenths) || rawTenths <= 0) return "";
  const yuan = rawTenths / 10;
  return Number.isInteger(yuan) ? String(yuan) : yuan.toFixed(1);
}

/**
 * 从 12306 `yp_info_new` 编码串解析各席别票价（复用 12306 官方前端及 12306-mcp 协议规则）。
 * 编码段长 10：第 0 位为席别码（9=商务座, M=一等座, O=二等座, P=特等座, S=二等包座, D=优选一等座），
 * 1..6 位为 0.1 元为单位的整数票价，6..10 位 >= 3000 表示无座。
 */
export function extractSeatPricesFromYpInfo(ypInfoNew: string): {
  secondPrice: string;
  firstPrice: string;
  businessPrice: string;
} {
  let secondPrice = "";
  let firstPrice = "";
  let businessPrice = "";

  const clean = (ypInfoNew || "").trim();
  const segLen = 10;
  for (let i = 0; i + segLen <= clean.length; i += segLen) {
    const seg = clean.slice(i, i + segLen);
    const tailNum = parseInt(seg.slice(6, 10), 10);
    if (Number.isFinite(tailNum) && tailNum >= 3000) {
      continue; // 无座
    }
    const code = seg[0];
    const priceTenths = parseInt(seg.slice(1, 6), 10);
    const formatted = formatPriceValue(priceTenths);
    if (!formatted) continue;

    if ((code === "O" || code === "S") && !secondPrice) {
      secondPrice = formatted;
    } else if ((code === "M" || code === "D") && !firstPrice) {
      firstPrice = formatted;
    } else if ((code === "9" || code === "P") && !businessPrice) {
      businessPrice = formatted;
    }
  }

  return { secondPrice, firstPrice, businessPrice };
}

async function ensureStationsLoaded(): Promise<void> {
  if (
    Object.keys(cache.cityToCode).length > 0 &&
    Date.now() - cache.stationLoadedAt < STATION_TTL_MS
  ) {
    return;
  }
  if (!stationLoadPromise) {
    stationLoadPromise = (async () => {
      try {
        const indexResp = await fetch(WEB_URL, {
          headers: REQUEST_HEADERS,
          signal: AbortSignal.timeout(8000),
        });
        const html = await indexResp.text();
        const jsMatch = html.match(/\.?\/script\/core\/common\/station_name.+?\.js/);
        const jsUrl = jsMatch
          ? new URL(jsMatch[0], WEB_URL).toString()
          : `${WEB_URL}script/core/common/station_name_new_v10121.js`;
        const jsResp = await fetch(jsUrl, {
          headers: REQUEST_HEADERS,
          signal: AbortSignal.timeout(8000),
        });
        const jsText = await jsResp.text();
        const rawData = jsText
          .replace(/^var\s+station_names\s*=\s*'/, "")
          .replace(/';\s*$/, "");

        const parts = rawData.split("|");
        const byCode: Record<string, StationMeta> = {};
        const cityStations: Record<string, StationMeta[]> = {};
        const nameToCode: Record<string, string> = {};

        for (let i = 0; i + 9 < parts.length; i += 10) {
          const stationName = (parts[i + 1] ?? "").trim();
          const stationCode = (parts[i + 2] ?? "").trim();
          const city = (parts[i + 7] ?? "").trim();
          if (!stationCode || !stationName) continue;
          const meta: StationMeta = { stationName, stationCode, city };
          byCode[stationCode] = meta;
          nameToCode[stationName] = stationCode;
          if (city) {
            if (!cityStations[city]) cityStations[city] = [];
            cityStations[city].push(meta);
          }
        }

        const cityToCode: Record<string, string> = {};
        for (const [city, list] of Object.entries(cityStations)) {
          const exact = list.find((s) => s.stationName === city);
          cityToCode[city] = (exact ?? list[0]).stationCode;
        }

        cache.stationsByCode = byCode;
        cache.cityToCode = cityToCode;
        cache.stationNameToCode = nameToCode;
        cache.stationLoadedAt = Date.now();
      } finally {
        stationLoadPromise = null;
      }
    })();
  }
  await stationLoadPromise;
}

async function ensureCookieAndPath(forceRefresh = false): Promise<void> {
  if (
    !forceRefresh &&
    cache.cookieHeader &&
    cache.leftTicketPath &&
    Date.now() - cache.cookieLoadedAt < COOKIE_TTL_MS
  ) {
    return;
  }
  if (!cookieLoadPromise) {
    cookieLoadPromise = (async () => {
      try {
        const resp = await fetch(TICKETS_INIT_URL, {
          headers: REQUEST_HEADERS,
          signal: AbortSignal.timeout(8000),
        });
        const html = await resp.text();
        const pathMatch = html.match(/var\s+CLeftTicketUrl\s*=\s*'(.+?)'/);
        if (pathMatch?.[1]) {
          cache.leftTicketPath = pathMatch[1];
        }
        const setCookies =
          typeof resp.headers.getSetCookie === "function" ? resp.headers.getSetCookie() : [];
        const pairs: string[] = [];
        for (const c of setCookies) {
          const kv = c.split(";")[0]?.trim();
          if (kv && kv.includes("=")) {
            pairs.push(kv);
          }
        }
        if (pairs.length > 0) {
          cache.cookieHeader = pairs.join("; ");
        }
        cache.cookieLoadedAt = Date.now();
      } finally {
        cookieLoadPromise = null;
      }
    })();
  }
  await cookieLoadPromise;
}

function resolveStationCode(cityOrStation: string): string | null {
  const clean = cityOrStation.trim().replace(/站$/, "");
  if (/^[A-Z]{3}$/.test(clean) && cache.stationsByCode[clean]) {
    return clean;
  }
  if (cache.cityToCode[clean]) {
    return cache.cityToCode[clean];
  }
  if (cache.stationNameToCode[clean]) {
    return cache.stationNameToCode[clean];
  }
  return null;
}

/**
 * 实时查询官方 12306 车次、余票与票价（含统一时间窗口门控）。
 * 1:1 对齐原 Python 版返回数据结构。
 */
export async function queryTrainTickets(
  fromCity: string,
  toCity: string,
  travelDate = "",
  todayStr = "",
): Promise<TrainQueryResult> {
  const cleanFrom = fromCity.trim().replace(/市$/, "");
  const cleanTo = toCity.trim().replace(/市$/, "");
  const todayIso = resolveTodayIso(todayStr);

  const rawDate = travelDate.trim();
  let targetDate: string;
  if (!rawDate) {
    targetDate = addDaysIso(todayIso, 2);
  } else {
    const win = evaluateDateWindow(rawDate, 14, todayIso);
    if (win.status === "past_date" && win.parsedIso) {
      return {
        status: "past_date",
        from_city: cleanFrom,
        to_city: cleanTo,
        travel_date: win.parsedIso,
        reason: `出行日期 ${win.parsedIso} 早于当前日期（${todayIso}），无法查询历史实时余票与票价`,
        fallback_hint:
          "请确认出行日期后重新查询；火车票不支持平台企结，需在 12306 个人购票后凭电子发票报销。",
        items: [],
      };
    }
    if (win.status === "out_of_range" && win.parsedIso) {
      return {
        status: "out_of_range",
        from_city: cleanFrom,
        to_city: cleanTo,
        travel_date: win.parsedIso,
        reason: `出行日期 ${win.parsedIso} 超出 12306 官方 15 天预售期（距今 ${win.diffDays} 天），暂未放票`,
        fallback_hint:
          "可先提交出差申请单，待进入 15 天预售期后通过 12306 APP 个人购票并凭电子发票报销。",
        items: [],
      };
    }
    targetDate = win.status === "unspecified" || !win.parsedIso ? addDaysIso(todayIso, 2) : win.parsedIso;
  }

  try {
    await Promise.all([ensureStationsLoaded(), ensureCookieAndPath(false)]);
    const fromCode = resolveStationCode(cleanFrom);
    const toCode = resolveStationCode(cleanTo);
    if (!fromCode || !toCode) {
      return {
        status: "unavailable",
        travel_date: targetDate,
        reason: `未识别出发或到达城市车站编码（${cleanFrom} → ${cleanTo}）`,
        fallback_hint: "请确认城市名称后重试，或在 12306 APP 实时查询。",
        items: [],
      };
    }

    const fetchTickets = async () => {
      const params = new URLSearchParams({
        "leftTicketDTO.train_date": targetDate,
        "leftTicketDTO.from_station": fromCode,
        "leftTicketDTO.to_station": toCode,
        purpose_codes: "ADULT",
      });
      const url = `${API_BASE}/otn/${cache.leftTicketPath}?${params.toString()}`;
      const resp = await fetch(url, {
        headers: {
          ...REQUEST_HEADERS,
          Referer: TICKETS_INIT_URL,
          ...(cache.cookieHeader ? { Cookie: cache.cookieHeader } : {}),
        },
        signal: AbortSignal.timeout(9000),
      });
      const contentType = resp.headers.get("content-type") ?? "";
      if (!resp.ok || !contentType.includes("json")) {
        throw new Error(`HTTP ${resp.status} (${contentType})`);
      }
      return (await resp.json()) as {
        status?: boolean;
        data?: {
          result?: string[];
          map?: Record<string, string>;
        };
      };
    };

    let qJson: Awaited<ReturnType<typeof fetchTickets>>;
    try {
      qJson = await fetchTickets();
    } catch {
      // Cookie 失效时刷新一次重试
      await ensureCookieAndPath(true);
      qJson = await fetchTickets();
    }

    const rawResult = qJson.data?.result ?? [];
    const stationMap = qJson.data?.map ?? {};
    if (!qJson.status || rawResult.length === 0) {
      return {
        status: "unavailable",
        travel_date: targetDate,
        reason: "12306 暂未查到直达车次",
        fallback_hint: "请确认城市间直达/换乘车次，火车票需在 12306 个人购买后报销。",
        items: [],
      };
    }

    interface ParsedRawTrain {
      train_no: string;
      from_station: string;
      to_station: string;
      start_time: string;
      arrive_time: string;
      duration: string;
      second_class: string;
      first_class: string;
      business_class: string;
      second_price: string;
      first_price: string;
      business_price: string;
    }

    const parsedTrains: ParsedRawTrain[] = [];
    for (const row of rawResult) {
      const cols = row.split("|");
      const mapObj: Record<string, string> = {};
      for (let i = 0; i < TICKET_DATA_KEYS.length; i++) {
        mapObj[TICKET_DATA_KEYS[i]] = cols[i] ?? "";
      }
      const code = (mapObj.station_train_code ?? "").trim();
      if (!code) continue;
      const prices = extractSeatPricesFromYpInfo(mapObj.yp_info_new ?? "");
      const fromTele = mapObj.from_station_telecode ?? "";
      const toTele = mapObj.to_station_telecode ?? "";
      const fromName = stationMap[fromTele] ?? cache.stationsByCode[fromTele]?.stationName ?? fromTele;
      const toName = stationMap[toTele] ?? cache.stationsByCode[toTele]?.stationName ?? toTele;

      parsedTrains.push({
        train_no: code,
        from_station: fromName,
        to_station: toName,
        start_time: mapObj.start_time ?? "",
        arrive_time: mapObj.arrive_time ?? "",
        duration: mapObj.lishi ?? "",
        second_class: (mapObj.ze_num ?? "").trim() || "--",
        first_class: (mapObj.zy_num ?? "").trim() || "--",
        business_class: (mapObj.swz_num ?? "").trim() || "--",
        second_price: prices.secondPrice,
        first_price: prices.firstPrice,
        business_price: prices.businessPrice,
      });
    }

    const gdTrains = parsedTrains.filter(
      (tr) => tr.train_no.startsWith("G") || tr.train_no.startsWith("D") || tr.train_no.startsWith("C"),
    );
    const candidates = gdTrains.length > 0 ? gdTrains : parsedTrains;

    const fromHubs = MAIN_HUB_STATIONS[cleanFrom];
    const toHubs = MAIN_HUB_STATIONS[cleanTo];

    candidates.sort((a, b) => {
      const aAvail = isTicketAvailable(a.second_class) === true ? 0 : 1;
      const bAvail = isTicketAvailable(b.second_class) === true ? 0 : 1;
      if (aAvail !== bAvail) return aAvail - bAvail;

      const aHubPen =
        (fromHubs && !fromHubs.has(a.from_station) ? 1 : 0) +
        (toHubs && !toHubs.has(a.to_station) ? 1 : 0);
      const bHubPen =
        (fromHubs && !fromHubs.has(b.from_station) ? 1 : 0) +
        (toHubs && !toHubs.has(b.to_station) ? 1 : 0);
      if (aHubPen !== bHubPen) return aHubPen - bHubPen;

      const aDur = durationToMinutes(a.duration);
      const bDur = durationToMinutes(b.duration);
      if (aDur !== bDur) return aDur - bDur;

      return a.start_time.localeCompare(b.start_time);
    });

    const seenNos = new Set<string>();
    const deduped: ParsedRawTrain[] = [];
    for (const tr of candidates) {
      if (seenNos.has(tr.train_no)) continue;
      seenNos.add(tr.train_no);
      deduped.push(tr);
    }

    const uniqueTotal =
      new Set(parsedTrains.map((tr) => tr.train_no).filter(Boolean)).size || parsedTrains.length;

    const items: TrainItem[] = deduped.slice(0, 6).map((tr) => ({
      train_no: tr.train_no,
      from_station: tr.from_station,
      to_station: tr.to_station,
      depart_time: tr.start_time,
      arrive_time: tr.arrive_time,
      duration: tr.duration,
      duration_min: durationToMinutes(tr.duration),
      second_class: tr.second_class,
      first_class: tr.first_class,
      business_class: tr.business_class,
      second_price: tr.second_price,
      first_price: tr.first_price,
      business_price: tr.business_price,
      has_second_ticket: Boolean(isTicketAvailable(tr.second_class)),
      is_overnight: isOvernightTrain(tr.start_time, tr.arrive_time, tr.duration),
    }));

    return {
      status: "ok",
      source: "12306 官方实时查询 (TS)",
      from_city: cleanFrom,
      to_city: cleanTo,
      travel_date: targetDate,
      total_count: uniqueTotal,
      items,
      policy_hint:
        "火车票不支持商旅平台直接企结，请先提交《差旅申请单》，再前往 12306 个人购票后凭电子发票报销。",
    };
  } catch (err) {
    return {
      status: "unavailable",
      travel_date: targetDate,
      reason: `12306 查询异常：${err instanceof Error ? err.message : String(err)}`,
      fallback_hint: "请直接通过 12306 官方 APP 实时查询并个人购票报销。",
      items: [],
    };
  }
}
