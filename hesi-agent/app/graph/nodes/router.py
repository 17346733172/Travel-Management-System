"""意图路由与槽位抽取节点：支持 LLM JSON Mode 及无 Key 确定性规则回退。"""

import json
import logging
import re
from datetime import datetime, timedelta
from typing import Any, Optional
from app.config import get_settings
from app.prompts.templates import ROUTER_PROMPT
from app.schemas import IntentType, RouteDecision, TripNeedType, UserContext, VisionExtractResult
from app.tools.llm_client import get_llm_client

logger = logging.getLogger(__name__)

VALID_INTENTS: set[str] = {"policy_qa", "trip_plan", "prefill_form", "finance_query", "chitchat"}
VALID_TRIP_NEEDS: tuple[TripNeedType, ...] = ("weather", "standard", "hotel", "train", "transit")
ALL_TRIP_NEEDS: list[TripNeedType] = list(VALID_TRIP_NEEDS)

KNOWN_CITIES = [
    "上海", "北京", "武汉", "东莞", "深圳", "广州", "杭州", "成都",
    "苏州", "南京", "重庆", "西安", "天津", "合肥", "长沙", "郑州",
    "厦门", "青岛", "宁波", "佛山", "珠海", "大连", "沈阳", "济南",
    "福州", "无锡", "昆明", "贵阳", "南宁", "太原", "石家庄", "哈尔滨",
    "长春", "南昌", "海口", "常州", "温州", "泉州", "徐州", "烟台",
    "兰州", "乌鲁木齐", "呼和浩特", "银川", "西宁", "拉萨",
]


def _extract_date_range(text: str, base_date_str: str, default_days: int = 2) -> tuple[str, str]:
    try:
        base_dt = datetime.strptime(base_date_str[:10], "%Y-%m-%d").date()
    except Exception:
        base_dt = datetime.now().date()

    # 匹配显式 YYYY-MM-DD 或 M月D日
    iso_dates = re.findall(r"(20\d{2}-\d{1,2}-\d{1,2})", text)
    if len(iso_dates) >= 2:
        return iso_dates[0], iso_dates[1]
    if len(iso_dates) == 1:
        days_match = re.search(r"(\d+)\s*天", text)
        days = int(days_match.group(1)) if days_match else default_days
        start = datetime.strptime(iso_dates[0], "%Y-%m-%d").date()
        return start.isoformat(), (start + timedelta(days=max(1, days) - 1)).isoformat()

    cn_dates = re.findall(r"(\d{1,2})月(\d{1,2})[日号]?", text)
    if cn_dates:
        is_historical_ctx = any(k in text for k in ["报销", "昨天", "前天", "上周"])
        parsed_dates = []
        for m_str, d_str in cn_dates[:2]:
            month, day = int(m_str), int(d_str)
            try:
                candidate = base_dt.replace(month=month, day=day)
                if not is_historical_ctx and (base_dt - candidate).days > 30:
                    try:
                        candidate = candidate.replace(year=base_dt.year + 1)
                    except ValueError:
                        pass
                parsed_dates.append(candidate)
            except ValueError:
                pass
        if len(parsed_dates) >= 2:
            return parsed_dates[0].isoformat(), parsed_dates[1].isoformat()
        if len(parsed_dates) == 1:
            days_match = re.search(r"(\d+)\s*天", text)
            days = int(days_match.group(1)) if days_match else default_days
            s = parsed_dates[0]
            return s.isoformat(), (s + timedelta(days=max(1, days) - 1)).isoformat()

    # 匹配“昨天 / 前天 / 今天 / 明天 / 后天 / 下周X”
    start_dt = None
    is_past_relative = False
    if "前天" in text:
        start_dt = base_dt - timedelta(days=2)
        is_past_relative = True
    elif "昨天" in text or "昨日" in text:
        start_dt = base_dt - timedelta(days=1)
        is_past_relative = True
    elif "今天" in text or "今日" in text:
        start_dt = base_dt
    elif "明天" in text:
        start_dt = base_dt + timedelta(days=1)
    elif "后天" in text:
        start_dt = base_dt + timedelta(days=2)
    else:
        week_map = {"一": 0, "二": 1, "三": 2, "四": 3, "五": 4, "六": 5, "日": 6, "天": 6}
        m_week = re.search(r"下周([一二三四五六日天])", text)
        if m_week:
            target_wd = week_map[m_week.group(1)]
            days_ahead = (7 - base_dt.weekday()) + target_wd
            start_dt = base_dt + timedelta(days=days_ahead)

    if start_dt:
        days_match = re.search(r"(\d+)\s*天", text)
        if days_match:
            days = int(days_match.group(1))
        elif is_past_relative:
            days = 1
        else:
            days = default_days
        end_dt = start_dt + timedelta(days=max(1, days) - 1)
        return start_dt.isoformat(), end_dt.isoformat()

    return "", ""


def _normalize_trip_needs(raw_needs: list[Any], has_trip_intent: bool) -> list[TripNeedType]:
    if not has_trip_intent:
        return []
    valid_set = set(VALID_TRIP_NEEDS)
    seen: set[TripNeedType] = set()
    ordered: list[TripNeedType] = []
    for item in raw_needs:
        if isinstance(item, str) and item in valid_set and item not in seen:
            typed_item: TripNeedType = item  # type: ignore[assignment]
            seen.add(typed_item)
            ordered.append(typed_item)
    if not ordered:
        return list(ALL_TRIP_NEEDS)
    if "hotel" in seen and "standard" not in seen:
        ordered.insert(0, "standard")
    return ordered


def _rule_based_route(
    text: str, user_ctx: UserContext, vision: VisionExtractResult
) -> RouteDecision:
    intents: list[IntentType] = []
    lower = text.lower()

    # 1. 按需细分行程子能力
    trip_needs: list[TripNeedType] = []
    need_full_trip = any(
        k in lower
        for k in ["出差方案", "出行方案", "行程规划", "行程方案", "出差规划", "怎么去", "行程"]
    )
    if need_full_trip:
        trip_needs = list(ALL_TRIP_NEEDS)
    else:
        if any(k in lower for k in ["天气", "下雨", "气温", "温度", "带伞", "冷不冷", "热不热"]):
            trip_needs.append("weather")
        if any(k in lower for k in ["差标", "住宿标准", "住宿上限", "餐补", "差旅标准", "舱位", "座位等级"]):
            trip_needs.append("standard")
        if any(k in lower for k in ["协议酒店", "酒店", "住哪"]) or (
            "住宿" in lower and not any(k in lower for k in ["住宿标准", "住宿上限"])
        ):
            if "standard" not in trip_needs:
                trip_needs.append("standard")
            trip_needs.append("hotel")
        is_train_policy_only = any(
            k in lower for k in ["报销", "开票", "电子客票", "企业支付"]
        ) and not any(k in lower for k in ["去", "到", "查", "余票", "车次"])
        if not is_train_policy_only and any(
            k in lower for k in ["高铁", "动车", "车次", "火车", "余票", "票价", "铁路"]
        ):
            trip_needs.append("train")
        if any(k in lower for k in ["接驳", "路线", "多远", "打车费"]) or (
            "打车" in lower and "报销" not in lower
        ):
            trip_needs.append("transit")

    has_trip_kw = bool(trip_needs)

    # 2. 精准匹配制度/报错咨询，避免宽泛“怎么”误伤“天气怎么样”
    qa_keywords = [
        "怎么报销", "怎么填", "怎么申请", "怎么操作", "怎么办", "怎么同步", "怎么开", "怎么选",
        "如何报销", "如何申请", "如何填", "如何操作",
        "为什么", "啥情况", "报错", "不能填", "不可为空", "标题",
        "北森", "考勤", "支付宝", "企业支付", "火车票报销", "规范", "制度",
        "流程", "合思", "协议价", "可以报销", "需要审批", "什么意思",
    ]
    is_pure_train_query = "train" in trip_needs and not any(
        k in lower for k in ["报销", "制度", "规范", "报错", "怎么", "如何", "为什么", "企业支付"]
    )
    has_qa_kw = (
        any(k in lower for k in qa_keywords)
        or ("12306" in lower and not is_pure_train_query)
        or vision.has_image
    )

    explicit_create = any(k in lower for k in ["帮我填", "帮我生成", "帮我建", "我要发起", "发起一个", "新建一个", "生成出差"])
    is_troubleshoot = any(k in lower for k in ["怎么办", "啥情况", "为什么", "报错", "不可为空", "不能填"])

    has_prefill_kw = explicit_create or (
        not is_troubleshoot
        and any(k in lower for k in ["填单", "帮我填", "发起", "新建", "生成"])
        and any(k in lower for k in ["申请单", "报销单", "借款单", "备用金", "团建", "预算", "元"])
    )
    # 典型一句话智能填单句式（如“下周三去上海调研2天预算2000”）
    if not is_troubleshoot and re.search(r"(去|前往).{1,8}(\d+\s*天|预算|\d+元)", text):
        has_prefill_kw = True

    has_finance_kw = any(
        k in lower
        for k in ["预算", "发票", "票夹", "报销进度", "待审批", "待支付", "我的单据"]
    ) and not any(k in lower for k in ["差旅报销单怎么", "发票规范", "开票要求"])

    if has_qa_kw:
        intents.append("policy_qa")
    if has_trip_kw:
        intents.append("trip_plan")
    if has_prefill_kw:
        intents.append("prefill_form")
    if has_finance_kw:
        intents.append("finance_query")

    if not intents:
        is_chitchat = any(
            k in lower
            for k in [
                "你好", "您好", "hi", "hello", "在吗", "谢谢", "感谢", "多谢",
                "拜拜", "再见", "你是谁", "你能做什么", "有什么功能", "帮助",
            ]
        )
        intents = ["chitchat"] if is_chitchat else ["policy_qa"]

    # 3. 提取出发地与目的地城市（仅涉及跨城车次时默认回退常驻地）
    explicit_from = ""
    dest_city = ""
    m_from_to = re.search(r"从?([\u4e00-\u9fa5]{2,4})(?:出发)?(?:去|到|前往)([\u4e00-\u9fa5]{2,4})", text)
    if m_from_to:
        cand_from, cand_to = m_from_to.group(1), m_from_to.group(2)
        for c in KNOWN_CITIES:
            if c in cand_from:
                explicit_from = c
            if c in cand_to:
                dest_city = c

    need_train = "train" in trip_needs
    from_city = explicit_from or ((user_ctx.base_city or "上海") if need_train else "")

    if not dest_city:
        for c in KNOWN_CITIES:
            if c in text and c != from_city:
                dest_city = c
                break
        if not dest_city:
            for c in KNOWN_CITIES:
                if c in text:
                    dest_city = c
                    break

    is_round_trip: Optional[bool] = None
    if any(k in lower for k in ["当天往返", "往返", "来回"]):
        is_round_trip = True
    elif "单程" in lower:
        is_round_trip = False

    # 纯查天气/单查车次（且未提“出差”）或报销/昨天/前天单日，默认只取 1 天
    is_single_day_lookup = (
        (bool(trip_needs) and set(trip_needs) <= {"weather", "train"} and "出差" not in lower)
        or any(k in lower for k in ["昨天", "昨日", "前天"])
        or ("报销" in lower and not re.search(r"\d+\s*天", text))
    )
    default_days = 1 if is_single_day_lookup else 2
    start_date, end_date = _extract_date_range(text, user_ctx.current_time, default_days=default_days)

    # 提取金额（必须具备明确前缀或金额单位，避免把“2天”误识为金额）
    amount = ""
    m_amt = re.search(r"(?:预算|金额|大约|约|¥)\s*(\d+(?:\.\d{1,2})?)|(\d+(?:\.\d{1,2})?)\s*(?:元|块)", text)
    if m_amt:
        val = m_amt.group(1) or m_amt.group(2)
        if val and not (val.startswith("202") and len(val) == 4):
            amount = f"{float(val):.2f}"

    # 识别单据模板类型
    template_type = "TRAVEL_REQUEST"
    if "差旅报销" in text:
        template_type = "TRAVEL_EXPENSE"
    elif "日常报销" in text or "打车" in text or "餐饮" in text:
        template_type = "DAILY_EXPENSE"
    elif "借款" in text:
        template_type = "PERSONAL_LOAN"
    elif "备用金" in text:
        template_type = "PETTY_CASH"
    elif "团建报销" in text:
        template_type = "TEAM_BUILDING_EXPENSE"
    elif "团建" in text:
        template_type = "TEAM_BUILDING_REQUEST"

    # 系统标签
    system_tag = None
    if vision.system and vision.system != "未知":
        system_tag = vision.system
    elif "北森" in text or "考勤" in text:
        system_tag = "北森"
    elif "12306" in text or "火车票" in text:
        system_tag = "12306"
    elif "合思" in text or "标题" in text:
        system_tag = "合思"

    reason = ""
    m_reason = re.search(r"(?:去|到|前往)[^\s，,。]{2,8}([^\d，,。]{2,15})", text)
    if m_reason:
        cand = m_reason.group(1).strip("的了去")
        if cand and cand not in ["出差", "预算", "行程"]:
            reason = cand
    if not reason and "调研" in text:
        reason = "客户现场调研"
    elif not reason and "拜访" in text:
        reason = "客户拜访"
    elif not reason and ("驻厂" in text or "工厂" in text):
        reason = "工厂现场支持"

    transit_origin = ""
    dest_address = ""
    if "transit" in trip_needs:
        m_transit = re.search(
            r"从?([\u4e00-\u9fa5A-Za-z0-9]{2,18}?)(?:出发)?(?:到|去|前往)([\u4e00-\u9fa5A-Za-z0-9]{2,18}?)(?:打车|接驳|怎么|路线|多远|多久|多少钱|，|,|。|$)",
            text,
        )
        if m_transit:
            raw_ori = m_transit.group(1).strip()
            raw_dst = m_transit.group(2).strip()
            if raw_ori and raw_ori != dest_city:
                transit_origin = raw_ori
            if raw_dst and raw_dst != dest_city:
                dest_address = raw_dst

    if not dest_address and dest_city:
        m_addr = re.search(rf"({re.escape(dest_city)}[^\s，,。出差]{{1,10}})", text)
        if m_addr:
            cand_addr = m_addr.group(1)
            if cand_addr != dest_city and not any(x in cand_addr for x in ["出差", "协议", "差标", "的", "天气"]):
                dest_address = cand_addr

    return RouteDecision(
        intents=intents,
        trip_needs=trip_needs if "trip_plan" in intents else [],
        rewritten_query=text,
        system_tag=system_tag,
        from_city=from_city,
        dest_city=dest_city,
        transit_origin=transit_origin,
        dest_address=dest_address,
        start_date=start_date,
        end_date=end_date,
        is_round_trip=is_round_trip,
        reason=reason,
        amount=amount,
        template_type=template_type,
    )


async def router_node(state: dict[str, Any]) -> dict[str, Any]:
    queue = state.get("status_queue")
    if queue is not None:
        await queue.put({"step": "正在分析问题意图与关键参数..."})

    text = state.get("normalized_query") or state.get("raw_message") or ""
    user_ctx: UserContext = state["user_context"]
    vision: VisionExtractResult = state.get("vision_result") or VisionExtractResult()

    llm = get_llm_client()
    if llm is None:
        return {"route": _rule_based_route(text, user_ctx, vision)}

    settings = get_settings()
    history_snippet = "\n".join(
        f"{m['role']}: {m['content']}" for m in (state.get("history") or [])[-4:]
    )
    user_prompt = (
        f"当前时间：{user_ctx.current_time}\n"
        f"当前用户：{user_ctx.name}（部门：{user_ctx.department}，岗位：{user_ctx.title}，角色：{user_ctx.role}，常驻地：{user_ctx.base_city}）\n"
        f"近期历史对话：\n{history_snippet or '无'}\n"
        f"截图识别结果：{vision.model_dump_json()}\n"
        f"本次输入：{text}"
    )

    try:
        resp = await llm.chat.completions.create(
            model=settings.llm_model,
            messages=[
                {"role": "system", "content": ROUTER_PROMPT},
                {"role": "user", "content": user_prompt},
            ],
            temperature=0.0,
            response_format={"type": "json_object"},
        )
        raw_json = resp.choices[0].message.content or "{}"
        parsed = json.loads(raw_json)
        valid_intents: list[IntentType] = [
            i for i in (parsed.get("intents") or []) if i in VALID_INTENTS  # type: ignore[misc]
        ]
        if not valid_intents:
            valid_intents = ["policy_qa"]

        has_trip = "trip_plan" in valid_intents
        valid_needs = _normalize_trip_needs(parsed.get("trip_needs") or [], has_trip)

        # 防护：未查车次时若 LLM 惯性补全了未在用户原话出现的出发地，强制清空
        raw_from = str(parsed.get("from_city") or "").strip()
        if "train" in valid_needs:
            from_city = raw_from or user_ctx.base_city or "上海"
        elif raw_from and raw_from.rstrip("市") in text:
            from_city = raw_from
        else:
            from_city = ""

        raw_rt = parsed.get("is_round_trip")
        is_round_trip = raw_rt if isinstance(raw_rt, bool) else None

        decision = RouteDecision(
            intents=valid_intents,
            trip_needs=valid_needs,
            rewritten_query=parsed.get("rewritten_query") or text,
            system_tag=parsed.get("system_tag"),
            from_city=from_city,
            dest_city=parsed.get("dest_city") or "",
            transit_origin=str(parsed.get("transit_origin") or "").strip(),
            dest_address=parsed.get("dest_address") or "",
            start_date=parsed.get("start_date") or "",
            end_date=parsed.get("end_date") or "",
            is_round_trip=is_round_trip,
            reason=parsed.get("reason") or "",
            amount=str(parsed.get("amount") or ""),
            template_type=parsed.get("template_type") or "TRAVEL_REQUEST",
        )
        return {"route": decision}
    except Exception as exc:
        logger.warning("router_node LLM 路由失败，回退规则路由: %s", exc)
        return {"route": _rule_based_route(text, user_ctx, vision)}
