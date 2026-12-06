import { getConfig } from "../config.js";
import { diffDaysIso, parseIsoDate, resolveTodayIso } from "../domain/date-window.js";
import type { LocalTransitResult, WeatherCast, WeatherResult } from "../types/contracts.js";

const WMO_CODE_MAP: Record<number, string> = {
  0: "晴",
  1: "晴间多云",
  2: "多云",
  3: "阴",
  45: "雾",
  48: "冻雾",
  51: "小毛毛雨",
  53: "毛毛雨",
  55: "浓毛毛雨",
  61: "小雨",
  63: "中雨",
  65: "大雨",
  71: "小雪",
  73: "中雪",
  75: "大雪",
  80: "阵雨",
  81: "强阵雨",
  82: "暴雨",
  95: "雷阵雨",
  96: "雷雨伴冰雹",
  99: "强雷雨",
};

const HIGH_PRECISION_GEO_LEVELS = new Set([
  "门址",
  "门牌号",
  "兴趣点",
  "热点商圈",
  "住宅区",
  "道路交叉路口",
  "道路",
  "村庄",
  "公交地铁站点",
]);

async function queryOpenMeteoWeather(
  cleanCity: string,
  startDate = "",
  endDate = "",
): Promise<WeatherResult> {
  try {
    const geoParams = new URLSearchParams({ name: cleanCity, count: "1", language: "zh" });
    const geoResp = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${geoParams.toString()}`, {
      signal: AbortSignal.timeout(8000),
    });
    const geoJson = (await geoResp.json()) as {
      results?: Array<{ latitude: number; longitude: number }>;
    };
    const results = geoJson.results ?? [];
    if (results.length === 0) {
      return { status: "unavailable", reason: `未定位到城市 ${cleanCity} 坐标` };
    }
    const { latitude: lat, longitude: lon } = results[0];

    const wParams = new URLSearchParams({
      latitude: String(lat),
      longitude: String(lon),
      daily: "temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code",
      timezone: "Asia/Shanghai",
      forecast_days: "16",
    });
    const wResp = await fetch(`https://api.open-meteo.com/v1/forecast?${wParams.toString()}`, {
      signal: AbortSignal.timeout(8000),
    });
    const wJson = (await wResp.json()) as {
      daily?: {
        time?: string[];
        temperature_2m_max?: Array<number | null>;
        temperature_2m_min?: Array<number | null>;
        precipitation_probability_max?: Array<number | null>;
        weather_code?: Array<number | null>;
      };
    };
    const daily = wJson.daily ?? {};
    const times = daily.time ?? [];
    const tmax = daily.temperature_2m_max ?? [];
    const tmin = daily.temperature_2m_min ?? [];
    const probs = daily.precipitation_probability_max ?? [];
    const codes = daily.weather_code ?? [];

    const casts: WeatherCast[] = [];
    for (let i = 0; i < times.length; i++) {
      const dtStr = times[i];
      if (startDate && dtStr < startDate) continue;
      if (endDate && dtStr > endDate) continue;
      const code = codes[i] ?? 0;
      const desc = WMO_CODE_MAP[code] ?? "多云";
      casts.push({
        date: dtStr,
        dayweather: desc,
        nightweather: desc,
        daytemp: tmax[i] != null ? String(Math.round(tmax[i]!)) : "--",
        nighttemp: tmin[i] != null ? String(Math.round(tmin[i]!)) : "--",
        rain_prob: probs[i] ?? 0,
      });
    }

    if (casts.length === 0 && times.length > 0) {
      if (startDate) {
        return {
          status: "out_of_range",
          city: cleanCity,
          reason: `出行日期 ${startDate} 超出未来 16 天气象预报窗口（最远至 ${times[times.length - 1]}）`,
          fallback_hint: "建议临近出发前 1 周再核查实时天气。",
          casts: [],
        };
      }
      for (let i = 0; i < Math.min(4, times.length); i++) {
        const code = codes[i] ?? 0;
        const desc = WMO_CODE_MAP[code] ?? "多云";
        casts.push({
          date: times[i],
          dayweather: desc,
          nightweather: desc,
          daytemp: tmax[i] != null ? String(Math.round(tmax[i]!)) : "--",
          nighttemp: tmin[i] != null ? String(Math.round(tmin[i]!)) : "--",
          rain_prob: probs[i] ?? 0,
        });
      }
    }

    return {
      status: "ok",
      source: "Open-Meteo 实时气象",
      city: cleanCity,
      casts: casts.slice(0, 5),
    };
  } catch (err) {
    return {
      status: "unavailable",
      reason: `天气接口请求异常：${err instanceof Error ? err.message : String(err)}`,
      fallback_hint: "出行前请通过手机天气确认温差与降雨。",
    };
  }
}

/** 优先使用高德未来 4 日官方预报，超出 4 天窗口自动切换 Open-Meteo 16 天实况预报。 */
export async function queryAmapGeoAndWeather(
  city: string,
  startDate = "",
  endDate = "",
  todayStr = "",
): Promise<WeatherResult> {
  const cfg = getConfig();
  const cleanCity = city.trim().replace(/市$/, "");
  if (!cleanCity) {
    return { status: "unavailable", reason: "未指定目标城市" };
  }

  const todayIso = resolveTodayIso(todayStr);
  const parsedStart = parseIsoDate(startDate);
  const parsedEnd = parseIsoDate(endDate);

  let needLongWindow = false;
  if (parsedStart) {
    const effEnd = parsedEnd ?? parsedStart;
    if (effEnd < todayIso) {
      const dateLabel =
        endDate && endDate !== startDate ? `${startDate} ~ ${endDate}` : startDate;
      return {
        status: "past_date",
        city: cleanCity,
        reason: `行程日期（${dateLabel}）早于当前日期（${todayIso}），无实时天气预报`,
        fallback_hint: "请确认出行日期后再查询实时天气。",
        casts: [],
      };
    }
    const diffDays = diffDaysIso(parsedStart, todayIso);
    if (diffDays > 15) {
      return {
        status: "out_of_range",
        city: cleanCity,
        reason: `出行日期 ${startDate} 超出未来 16 天气象预报窗口`,
        fallback_hint: "建议临近出发前 1 周再核查实时天气。",
        casts: [],
      };
    }
    if (diffDays > 3) {
      needLongWindow = true;
    }
  }

  if (cfg.amapApiKey.trim() && !needLongWindow) {
    try {
      const geoParams = new URLSearchParams({ address: cleanCity, key: cfg.amapApiKey });
      const geoResp = await fetch(
        `https://restapi.amap.com/v3/geocode/geo?${geoParams.toString()}`,
        { signal: AbortSignal.timeout(6000) },
      );
      const geoData = (await geoResp.json()) as {
        status?: string;
        geocodes?: Array<{ adcode?: string; location?: string }>;
      };
      const geocodes = geoData.geocodes ?? [];
      if (geoData.status === "1" && geocodes.length > 0) {
        const adcode = geocodes[0].adcode ?? "";
        const location = geocodes[0].location ?? "";
        const weatherParams = new URLSearchParams({
          city: adcode,
          key: cfg.amapApiKey,
          extensions: "all",
        });
        const weatherResp = await fetch(
          `https://restapi.amap.com/v3/weather/weatherInfo?${weatherParams.toString()}`,
          { signal: AbortSignal.timeout(6000) },
        );
        const weatherData = (await weatherResp.json()) as {
          forecasts?: Array<{
            casts?: Array<{
              date?: string;
              dayweather?: string;
              nightweather?: string;
              daytemp?: string | number;
              nighttemp?: string | number;
            }>;
          }>;
        };
        const forecasts = weatherData.forecasts?.[0]?.casts ?? [];
        if (forecasts.length > 0) {
          const filtered: WeatherCast[] = forecasts
            .filter(
              (c) =>
                (!startDate || (c.date ?? "") >= startDate) &&
                (!endDate || (c.date ?? "") <= endDate),
            )
            .map((c) => ({
              date: c.date ?? "",
              dayweather: c.dayweather ?? "",
              nightweather: c.nightweather ?? "",
              daytemp: String(c.daytemp ?? ""),
              nighttemp: String(c.nighttemp ?? ""),
            }));
          const hasDateFilter = Boolean(startDate || endDate);
          const selectedCasts: WeatherCast[] = hasDateFilter
            ? filtered
            : forecasts.map((c) => ({
                date: c.date ?? "",
                dayweather: c.dayweather ?? "",
                nightweather: c.nightweather ?? "",
                daytemp: String(c.daytemp ?? ""),
                nighttemp: String(c.nighttemp ?? ""),
              }));
          if (selectedCasts.length > 0) {
            return {
              status: "ok",
              source: "高德气象实况预报",
              city: cleanCity,
              adcode,
              location,
              casts: selectedCasts.slice(0, 4),
            };
          }
        }
      }
    } catch {
      // 高德异常自动回退 Open-Meteo
    }
  }

  return queryOpenMeteoWeather(cleanCity, startDate, endDate);
}

interface ResolvedLocation {
  name: string;
  location: string;
  level: string;
}

async function resolveAmapLocation(
  apiKey: string,
  cleanCity: string,
  query: string,
  preferPoi = false,
): Promise<ResolvedLocation | null> {
  const geoParams = new URLSearchParams({ address: query, city: cleanCity, key: apiKey });
  const poiParams = new URLSearchParams({
    keywords: query,
    city: cleanCity,
    citylimit: "true",
    key: apiKey,
  });

  const [geoResult, poiResult] = await Promise.allSettled([
    fetch(`https://restapi.amap.com/v3/geocode/geo?${geoParams.toString()}`, {
      signal: AbortSignal.timeout(7000),
    }).then((r) => r.json()),
    fetch(`https://restapi.amap.com/v3/place/text?${poiParams.toString()}`, {
      signal: AbortSignal.timeout(7000),
    }).then((r) => r.json()),
  ]);

  let geoBest: ResolvedLocation | null = null;
  if (geoResult.status === "fulfilled") {
    try {
      const geoJson = geoResult.value as {
        status?: string;
        geocodes?: Array<{
          location?: string;
          province?: string;
          formatted_address?: string;
          level?: string;
        }>;
      };
      const g0 = geoJson.geocodes?.[0];
      if (geoJson.status === "1" && g0?.location) {
        const prov = g0.province ?? "";
        let fmt = g0.formatted_address ?? query;
        if (prov && fmt.startsWith(prov)) {
          fmt = fmt.slice(prov.length) || fmt;
        }
        geoBest = { name: fmt, location: g0.location, level: g0.level ?? "" };
      }
    } catch {
      geoBest = null;
    }
  }

  let poiBest: ResolvedLocation | null = null;
  if (poiResult.status === "fulfilled") {
    try {
      const poiJson = poiResult.value as {
        status?: string;
        pois?: Array<{ name?: string; location?: string }>;
      };
      const p0 = poiJson.pois?.[0];
      if (poiJson.status === "1" && p0?.location) {
        poiBest = { name: p0.name ?? query, location: p0.location, level: "POI" };
      }
    } catch {
      poiBest = null;
    }
  }

  if (preferPoi) {
    return poiBest ?? geoBest;
  }
  if (geoBest && HIGH_PRECISION_GEO_LEVELS.has(geoBest.level)) {
    return geoBest;
  }
  return poiBest ?? geoBest;
}

/** 调用高德双路定位 + 驾车路径规划，获取真实接驳里程、预计耗时与预估打车费。 */
export async function queryAmapLocalTransit(
  city: string,
  originName: string,
  destName: string,
): Promise<LocalTransitResult> {
  const cfg = getConfig();
  const cleanCity = city.trim().replace(/市$/, "");
  if (!cfg.amapApiKey.trim()) {
    return { status: "unavailable", reason: "未配置 AMAP_API_KEY" };
  }
  if (!cleanCity || !originName || !destName) {
    return { status: "unavailable", reason: "缺少起终点信息" };
  }

  try {
    const [originResolved, destResolved] = await Promise.all([
      resolveAmapLocation(cfg.amapApiKey, cleanCity, originName, true),
      resolveAmapLocation(cfg.amapApiKey, cleanCity, destName, false),
    ]);

    if (!originResolved || !destResolved) {
      return {
        status: "unavailable",
        reason: `高德未能精确匹配地点：${originName} 或 ${destName}`,
      };
    }

    const driveParams = new URLSearchParams({
      origin: originResolved.location,
      destination: destResolved.location,
      extensions: "all",
      key: cfg.amapApiKey,
    });
    const driveResp = await fetch(
      `https://restapi.amap.com/v3/direction/driving?${driveParams.toString()}`,
      { signal: AbortSignal.timeout(7000) },
    );
    const driveJson = (await driveResp.json()) as {
      status?: string;
      info?: string;
      route?: {
        taxi_cost?: string | number;
        paths?: Array<{ distance?: string | number; duration?: string | number }>;
      };
    };

    if (driveJson.status !== "1") {
      return {
        status: "unavailable",
        reason: `高德路径规划失败：${driveJson.info ?? ""}`,
      };
    }

    const route = driveJson.route ?? {};
    const path0 = route.paths?.[0] ?? {};
    const distM = Number(path0.distance ?? 0);
    const durS = Number(path0.duration ?? 0);
    const taxiCost = route.taxi_cost != null ? String(route.taxi_cost) : "";

    return {
      status: "ok",
      source: "高德地图路径规划",
      from_place: originResolved.name || originName,
      to_place: destResolved.name || destName,
      distance_km: Math.round((distM / 1000) * 10) / 10,
      duration_min: Math.max(1, Math.round(durS / 60)),
      taxi_cost: taxiCost,
    };
  } catch (err) {
    return {
      status: "unavailable",
      reason: `高德接驳查询异常：${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
