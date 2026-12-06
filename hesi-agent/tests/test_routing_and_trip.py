"""AI Agent 路由细分、按需行程规划、协同校验与合成精简单元测试。"""

import json
import sys
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.graph.nodes.enricher import enrich_prefill_node
from app.graph.nodes.form_and_finance_node import form_and_finance_node
from app.graph.nodes.rag_node import rag_qa_node
from app.graph.nodes.router import _rule_based_route, router_node
from app.graph.nodes.synthesizer import synthesizer_node
from app.graph.nodes.trip_node import trip_plan_node
from app.schemas import RouteDecision, UserContext, VisionExtractResult
from app.tools.external_tools import query_train_tickets


def _make_user(base_city: str = "上海", current_time: str = "2026-12-04 18:00:00") -> UserContext:
    return UserContext(
        user_id="u-1",
        username="zhangsan",
        name="张三",
        department="研发部",
        title="高级工程师",
        role="EMPLOYEE",
        base_city=base_city,
        current_time=current_time,
    )


class TestRoutingAndTrip(unittest.IsolatedAsyncioTestCase):
    async def test_weather_only_rule_and_trip_node(self):
        """纯问天气时仅走 weather，不带 policy_qa、不补出发地、仅产出轻量 weather 卡。"""
        ctx = _make_user()
        route = _rule_based_route("明天深圳天气怎么样", ctx, VisionExtractResult())
        self.assertEqual(route.intents, ["trip_plan"])
        self.assertEqual(route.trip_needs, ["weather"])
        self.assertEqual(route.from_city, "")
        self.assertEqual(route.dest_city, "深圳")
        self.assertEqual(route.start_date, "2026-12-05")
        self.assertEqual(route.end_date, "2026-12-05")

        mock_weather = AsyncMock(
            return_value={
                "status": "ok",
                "source": "高德气象实况预报",
                "city": "深圳",
                "casts": [
                    {
                        "date": "2026-12-05",
                        "dayweather": "小雨",
                        "nightweather": "多云",
                        "daytemp": "29",
                        "nighttemp": "24",
                    }
                ],
            }
        )
        mock_std = AsyncMock()
        mock_hotels = AsyncMock()
        mock_train = AsyncMock()
        mock_transit = AsyncMock()

        with (
            patch("app.graph.nodes.trip_node.query_amap_geo_and_weather", mock_weather),
            patch("app.graph.nodes.trip_node.hesi_client.get_travel_standard", mock_std),
            patch("app.graph.nodes.trip_node.hesi_client.get_corp_hotels", mock_hotels),
            patch("app.graph.nodes.trip_node.query_train_tickets", mock_train),
            patch("app.graph.nodes.trip_node.query_amap_local_transit", mock_transit),
        ):
            res = await trip_plan_node({"route": route, "user_context": ctx})

        mock_weather.assert_awaited_once()
        mock_std.assert_not_called()
        mock_hotels.assert_not_called()
        mock_train.assert_not_called()
        mock_transit.assert_not_called()

        card = res["trip_result"]["card"]
        self.assertEqual(card["card_type"], "weather")
        self.assertEqual(card["title"], "深圳 实时天气预报")
        self.assertEqual(card["data"]["city"], "深圳")
        self.assertEqual(card["data"]["start_date"], "2026-12-05")

    async def test_llm_router_strips_hallucinated_from_city_for_weather(self):
        """即使 LLM 惯性填了 from_city='上海'，纯查天气时也应清空。"""
        ctx = _make_user()
        fake_payload = {
            "intents": ["trip_plan"],
            "trip_needs": ["weather"],
            "rewritten_query": "明天深圳天气怎么样",
            "system_tag": None,
            "from_city": "上海",
            "dest_city": "深圳",
            "dest_address": "",
            "start_date": "2026-12-05",
            "end_date": "2026-12-05",
            "is_round_trip": None,
            "reason": "",
            "amount": "",
            "template_type": "TRAVEL_REQUEST",
        }
        fake_llm = SimpleNamespace(
            chat=SimpleNamespace(
                completions=SimpleNamespace(
                    create=AsyncMock(
                        return_value=SimpleNamespace(
                            choices=[SimpleNamespace(message=SimpleNamespace(content=json.dumps(fake_payload)))]
                        )
                    )
                )
            )
        )
        with patch("app.graph.nodes.router.get_llm_client", return_value=fake_llm):
            out = await router_node(
                {
                    "normalized_query": "明天深圳天气怎么样",
                    "raw_message": "明天深圳天气怎么样",
                    "user_context": ctx,
                }
            )
        route: RouteDecision = out["route"]
        self.assertEqual(route.trip_needs, ["weather"])
        self.assertEqual(route.from_city, "")

    async def test_on_demand_standard_hotel_train_and_full_trip(self):
        """验证差标 / 协议酒店 / 车次 / 完整差旅方案的按需工具调用与卡片标题。"""
        ctx = _make_user()
        std_resp = {
            "found": True,
            "standard": {
                "rankLabel": "员工",
                "cityTier": "一线城市",
                "trainSeat": "高铁二等座",
                "flightClass": "经济舱",
                "hotelLimit": "500",
                "mealAllowance": "120",
            },
        }
        hotel_resp = {"city": "深圳", "count": 1, "items": [{"id": "h1", "hotelName": "深圳协议酒店", "area": "南山区", "corpPrice": "450"}]}
        train_resp = {
            "status": "ok",
            "travel_date": "2026-12-05",
            "items": [{"train_no": "G269", "from_station": "上海虹桥", "to_station": "深圳北", "depart_time": "15:00", "arrive_time": "21:35", "duration": "06:35", "second_class": "有", "first_class": "有", "second_price": "892.0"}],
        }
        weather_resp = {"status": "ok", "casts": [{"date": "2026-12-05", "dayweather": "晴", "nightweather": "晴", "daytemp": "25", "nighttemp": "18"}]}
        transit_resp = {"status": "ok", "from_place": "深圳北站", "to_place": "南山区", "distance_km": 12.0, "duration_min": 25, "taxi_cost": "45"}

        # 1) 纯问差标
        r_std = _rule_based_route("我去深圳出差住宿标准是多少", ctx, VisionExtractResult())
        self.assertEqual(r_std.trip_needs, ["standard"])
        with (
            patch("app.graph.nodes.trip_node.hesi_client.get_travel_standard", AsyncMock(return_value=std_resp)) as m_std,
            patch("app.graph.nodes.trip_node.hesi_client.get_corp_hotels", AsyncMock(return_value=hotel_resp)) as m_hotel,
            patch("app.graph.nodes.trip_node.query_amap_geo_and_weather", AsyncMock(return_value=weather_resp)) as m_w,
            patch("app.graph.nodes.trip_node.query_train_tickets", AsyncMock(return_value=train_resp)) as m_t,
            patch("app.graph.nodes.trip_node.query_amap_local_transit", AsyncMock(return_value=transit_resp)) as m_tr,
        ):
            res = await trip_plan_node({"route": r_std, "user_context": ctx})
            m_std.assert_awaited_once()
            m_hotel.assert_not_called()
            m_w.assert_not_called()
            m_t.assert_not_called()
            m_tr.assert_not_called()
            self.assertEqual(res["trip_result"]["card"]["title"], "深圳 职级差标基准")
            self.assertEqual(res["trip_result"]["card"]["data"]["included_sections"], ["standard"])

        # 2) 纯问协议酒店
        r_hotel = _rule_based_route("深圳有哪些协议酒店", ctx, VisionExtractResult())
        self.assertEqual(r_hotel.trip_needs, ["standard", "hotel"])
        with (
            patch("app.graph.nodes.trip_node.hesi_client.get_travel_standard", AsyncMock(return_value=std_resp)),
            patch("app.graph.nodes.trip_node.hesi_client.get_corp_hotels", AsyncMock(return_value=hotel_resp)) as m_hotel,
            patch("app.graph.nodes.trip_node.query_amap_geo_and_weather", AsyncMock()) as m_w,
            patch("app.graph.nodes.trip_node.query_train_tickets", AsyncMock()) as m_t,
            patch("app.graph.nodes.trip_node.query_amap_local_transit", AsyncMock()) as m_tr,
        ):
            res = await trip_plan_node({"route": r_hotel, "user_context": ctx})
            m_hotel.assert_awaited_once()
            m_w.assert_not_called()
            m_t.assert_not_called()
            m_tr.assert_not_called()
            self.assertEqual(res["trip_result"]["card"]["title"], "深圳 差标与协议酒店")

        # 3) 纯查车次
        r_train = _rule_based_route("明天去深圳的高铁车次", ctx, VisionExtractResult())
        self.assertEqual(r_train.trip_needs, ["train"])
        self.assertEqual(r_train.from_city, "上海")
        with (
            patch("app.graph.nodes.trip_node.hesi_client.get_travel_standard", AsyncMock()) as m_std,
            patch("app.graph.nodes.trip_node.hesi_client.get_corp_hotels", AsyncMock()) as m_hotel,
            patch("app.graph.nodes.trip_node.query_amap_geo_and_weather", AsyncMock()) as m_w,
            patch("app.graph.nodes.trip_node.query_train_tickets", AsyncMock(return_value=train_resp)) as m_t,
            patch("app.graph.nodes.trip_node.query_amap_local_transit", AsyncMock()) as m_tr,
        ):
            res = await trip_plan_node({"route": r_train, "user_context": ctx})
            m_std.assert_not_called()
            m_hotel.assert_not_called()
            m_w.assert_not_called()
            m_t.assert_awaited_once()
            m_tr.assert_not_called()
            self.assertEqual(res["trip_result"]["card"]["title"], "上海 → 深圳 12306 实时车次")

        # 4) 完整差旅方案
        r_full = _rule_based_route("帮我规划明天去深圳出差方案", ctx, VisionExtractResult())
        self.assertEqual(r_full.trip_needs, ["weather", "standard", "hotel", "train", "transit"])
        with (
            patch("app.graph.nodes.trip_node.hesi_client.get_travel_standard", AsyncMock(return_value=std_resp)),
            patch("app.graph.nodes.trip_node.hesi_client.get_corp_hotels", AsyncMock(return_value=hotel_resp)),
            patch("app.graph.nodes.trip_node.query_amap_geo_and_weather", AsyncMock(return_value=weather_resp)),
            patch("app.graph.nodes.trip_node.query_train_tickets", AsyncMock(return_value=train_resp)),
            patch("app.graph.nodes.trip_node.query_amap_local_transit", AsyncMock(return_value=transit_resp)),
        ):
            res = await trip_plan_node({"route": r_full, "user_context": ctx})
            self.assertEqual(res["trip_result"]["card"]["title"], "上海 → 深圳 差旅合规方案")

    async def test_same_city_weather_and_train_guard(self):
        """同城查天气正常查天气；同城查车次应防呆返回 same_city。"""
        ctx = _make_user(base_city="上海")
        r_sh_w = _rule_based_route("上海明天天气怎么样", ctx, VisionExtractResult())
        self.assertEqual(r_sh_w.dest_city, "上海")
        self.assertEqual(r_sh_w.from_city, "")

        r_sh_t = _rule_based_route("明天上海的高铁车次", ctx, VisionExtractResult())
        self.assertEqual(r_sh_t.dest_city, "上海")
        self.assertEqual(r_sh_t.from_city, "上海")
        mock_train = AsyncMock()
        with patch("app.graph.nodes.trip_node.query_train_tickets", mock_train):
            res = await trip_plan_node({"route": r_sh_t, "user_context": ctx})
        mock_train.assert_not_called()
        self.assertEqual(res["trip_result"]["train"]["status"], "same_city")
        self.assertEqual(res["trip_result"]["card"]["title"], "上海 车次查询提示")

    async def test_same_day_round_trip_and_enricher(self):
        """当天往返应查询返程车次，且 enricher 按往返计算费用。"""
        ctx = _make_user()
        route = RouteDecision(
            intents=["trip_plan", "prefill_form"],
            trip_needs=["standard", "train"],
            from_city="上海",
            dest_city="杭州",
            start_date="2026-12-05",
            end_date="2026-12-05",
            is_round_trip=True,
            template_type="TRAVEL_REQUEST",
        )
        std_resp = {"found": True, "standard": {"hotelLimit": "500", "mealAllowance": "120", "cityTier": "一线城市", "trainSeat": "二等座", "flightClass": "经济舱"}}
        go_train = {"status": "ok", "travel_date": "2026-12-05", "items": [{"second_price": "73.0", "to_station": "杭州东"}]}
        ret_train = {"status": "ok", "travel_date": "2026-12-05", "items": [{"second_price": "73.0", "from_station": "杭州东"}]}

        with (
            patch("app.graph.nodes.trip_node.hesi_client.get_travel_standard", AsyncMock(return_value=std_resp)),
            patch("app.graph.nodes.trip_node.query_train_tickets", AsyncMock(side_effect=[go_train, ret_train])) as m_train,
        ):
            trip_out = await trip_plan_node({"route": route, "user_context": ctx})

        self.assertEqual(m_train.await_count, 2)
        self.assertIsNotNone(trip_out["trip_result"]["return_train"])

        prefill_out = await form_and_finance_node({"route": route, "user_context": ctx})
        enriched = await enrich_prefill_node(
            {
                "route": route,
                "trip_result": trip_out["trip_result"],
                "prefill_result": prefill_out["prefill_result"],
            }
        )
        # 1 天餐补 120 + 往返高铁 146 = 266.00
        self.assertEqual(enriched["prefill_result"]["prefill"]["amount"], "266.00")

    async def test_non_travel_template_not_enriched_and_date_swap_guard(self):
        """日常报销单据不被差旅预算误填，且 end_date < start_date 自动修正。"""
        ctx = _make_user()
        route = RouteDecision(
            intents=["trip_plan", "prefill_form"],
            trip_needs=["weather", "standard", "train"],
            from_city="上海",
            dest_city="深圳",
            start_date="2026-12-10",
            end_date="2026-12-08",
            template_type="DAILY_EXPENSE",
        )
        form_out = await form_and_finance_node({"route": route, "user_context": ctx})
        self.assertEqual(form_out["prefill_result"]["prefill"]["endDate"], "2026-12-10")

        enriched = await enrich_prefill_node(
            {
                "route": route,
                "trip_result": {
                    "missing_city": False,
                    "trip_needs": ["standard", "train"],
                    "standard": {"found": True, "standard": {"hotelLimit": "500", "mealAllowance": "120"}},
                },
                "prefill_result": form_out["prefill_result"],
            }
        )
        self.assertEqual(enriched, {})

    async def test_chitchat_and_synthesizer_compact_evidence(self):
        """打招呼归类为 chitchat，且 synthesizer 发给 LLM 的证据已剔除 card 冗余。"""
        ctx = _make_user()
        route = _rule_based_route("你好，你能做什么", ctx, VisionExtractResult())
        self.assertEqual(route.intents, ["chitchat"])
        self.assertEqual(route.trip_needs, [])

        with patch("app.graph.nodes.synthesizer.get_llm_client", return_value=None):
            out_no_llm = await synthesizer_node(
                {"raw_message": "你好", "route": route, "user_context": ctx}
            )
        self.assertEqual(out_no_llm["cards"], [])
        self.assertIn("精智商旅助手", out_no_llm["final_text"])

        captured_prompts: list[str] = []

        async def _fake_create(**kwargs):
            captured_prompts.append(kwargs["messages"][1]["content"])
            return SimpleNamespace(
                choices=[SimpleNamespace(message=SimpleNamespace(content="深圳明天小雨，建议带伞。"))]
            )

        fake_llm = SimpleNamespace(
            chat=SimpleNamespace(completions=SimpleNamespace(create=_fake_create))
        )
        weather_card = {
            "card_type": "weather",
            "title": "深圳 实时天气预报",
            "data": {"city": "深圳", "weather": {"status": "ok"}},
        }
        with patch("app.graph.nodes.synthesizer.get_llm_client", return_value=fake_llm):
            out_llm = await synthesizer_node(
                {
                    "raw_message": "明天深圳天气怎么样",
                    "route": RouteDecision(intents=["trip_plan"], trip_needs=["weather"], dest_city="深圳"),
                    "user_context": ctx,
                    "trip_result": {
                        "missing_city": False,
                        "trip_needs": ["weather"],
                        "dest_city": "深圳",
                        "weather": {"status": "ok", "casts": []},
                        "standard": None,
                        "card": weather_card,
                    },
                }
            )
        self.assertTrue(out_llm["used_llm"])
        self.assertEqual(len(out_llm["cards"]), 1)
        self.assertEqual(out_llm["cards"][0]["card_type"], "weather")
        self.assertNotIn('"card":', captured_prompts[0])
        self.assertNotIn('"standard": null', captured_prompts[0])

    async def test_transit_origin_extraction_and_trip_node(self):
        """市内接驳明确起点（如深圳北站）应传入高德定位而非硬编码城市主站。"""
        ctx = _make_user()
        route = _rule_based_route("深圳北站到南山科技园打车大概多久多少钱？", ctx, VisionExtractResult())
        self.assertEqual(route.dest_city, "深圳")
        self.assertEqual(route.trip_needs, ["transit"])
        self.assertEqual(route.transit_origin, "深圳北站")
        self.assertEqual(route.dest_address, "南山科技园")

        mock_transit = AsyncMock(
            return_value={
                "status": "ok",
                "from_place": "深圳北站",
                "to_place": "南山科技园",
                "distance_km": 14.2,
                "duration_min": 28,
                "taxi_cost": "45",
            }
        )
        with patch("app.graph.nodes.trip_node.query_amap_local_transit", mock_transit):
            res = await trip_plan_node({"route": route, "user_context": ctx})

        mock_transit.assert_awaited_once_with("深圳", "深圳北站", "南山科技园")
        self.assertEqual(res["trip_result"]["local_transit"]["from_place"], "深圳北站")

    async def test_rag_qa_compound_keeps_l3_and_syncs_citations(self):
        """复合制度问答时即使触发 L2 高分也保留高相关 L3 文档，且 citations 与证据严格一致。"""
        ctx = _make_user()
        route = RouteDecision(intents=["policy_qa"], rewritten_query="差旅报销审批流程和发票抬头税号要求")
        mock_search = AsyncMock(
            return_value={
                "faqs": [
                    {"id": "faq-train-ticket-pay", "title": "火车票报销", "content": "12306", "systemTag": "12306", "score": 0.72}
                ],
                "docs": [
                    {"id": "doc-approval-flow", "title": "审批流转", "content": "部门主管->财务", "systemTag": "费控", "score": 0.65},
                    {"id": "doc-training-v3-reimburse", "title": "发票要求", "content": "税号", "systemTag": "费控", "score": 0.58},
                ],
            }
        )
        with patch("app.graph.nodes.rag_node.hesi_client.search_knowledge", mock_search):
            out = await rag_qa_node({"route": route, "user_context": ctx})

        qa = out["qa_result"]
        self.assertEqual(len(qa["docs"]), 2)
        cit_ids = [c["id"] for c in qa["citations"]]
        self.assertEqual(cit_ids, ["faq-train-ticket-pay", "doc-approval-flow", "doc-training-v3-reimburse"])

    async def test_overseas_standard_omits_misleading_card(self):
        """境外城市未收录差标时不应输出境内二线差标卡片。"""
        ctx = _make_user()
        route = RouteDecision(intents=["trip_plan", "policy_qa"], trip_needs=["standard"], dest_city="东京")
        overseas_resp = {
            "found": False,
            "isOverseas": True,
            "cityTier": "境外/港澳台",
            "reason": "系统当前仅维护中国内地差旅标准，暂未收录境外/港澳台地区（东京）差标",
        }
        with patch("app.graph.nodes.trip_node.hesi_client.get_travel_standard", AsyncMock(return_value=overseas_resp)):
            res = await trip_plan_node({"route": route, "user_context": ctx})
        self.assertIsNone(res["trip_result"]["card"])

    async def test_yesterday_and_cross_year_rule_dates(self):
        """规则路由应正确解析昨天单日及 12 月语境下的跨年 1 月日期。"""
        ctx = _make_user(current_time="2026-12-05 19:00:00")
        r_yest = _rule_based_route("帮我建一个日常报销单，昨天客户打车和餐饮共262元", ctx, VisionExtractResult())
        self.assertEqual(r_yest.start_date, "2026-12-04")
        self.assertEqual(r_yest.end_date, "2026-12-04")

        r_next_yr = _rule_based_route("1月5日去北京出差2天，帮我规划下行程", ctx, VisionExtractResult())
        self.assertEqual(r_next_yr.start_date, "2027-01-05")
        self.assertEqual(r_next_yr.end_date, "2027-01-06")

    async def test_train_sort_prefers_main_hub_stations(self):
        """上海出发到杭州应优先推荐上海虹桥而非金山北等郊区站。"""
        trains_payload = {
            "success": True,
            "trains": [
                {"train_no": "G1333", "from_station": "金山北", "to_station": "杭州东", "start_time": "11:57", "duration": "00:34", "seats": {"second_class": "有", "first_class": "10"}},
                {"train_no": "G7301", "from_station": "上海松江", "to_station": "杭州东", "start_time": "15:20", "duration": "00:36", "seats": {"second_class": "有", "first_class": "5"}},
                {"train_no": "G7505", "from_station": "上海虹桥", "to_station": "杭州东", "start_time": "08:00", "duration": "00:45", "seats": {"second_class": "有", "first_class": "有"}},
            ],
        }
        prices_payload = {
            "data": [
                {"train_code": "G1333", "prices": {"二等座": "61.0"}},
                {"train_code": "G7301", "prices": {"二等座": "70.0"}},
                {"train_code": "G7505", "prices": {"二等座": "73.0"}},
            ]
        }
        with (
            patch("app.tools.external_tools._ensure_12306_stations", AsyncMock()),
            patch("app.tools.external_tools.query_tickets_validated", AsyncMock(return_value=[{"text": json.dumps(trains_payload)}])),
            patch("app.tools.external_tools.query_ticket_price_validated", AsyncMock(return_value=[{"text": json.dumps(prices_payload)}])),
        ):
            res = await query_train_tickets("上海", "杭州", "2026-12-06", today_str="2026-12-05")
        self.assertEqual(res["items"][0]["train_no"], "G7505")
        self.assertEqual(res["items"][0]["from_station"], "上海虹桥")

    async def test_train_deduplication_by_train_no(self):
        """同车次在同城多个上车站重复返回时，按车次去重并保留主枢纽站上车方案。"""
        trains_payload = {
            "success": True,
            "trains": [
                {
                    "train_no": "D913",
                    "from_station": "上海",
                    "to_station": "东莞南",
                    "start_time": "19:39",
                    "arrive_time": "06:59",
                    "duration": "11:20",
                    "seats": {"second_class": "无", "first_class": "无"},
                },
                {
                    "train_no": "D913",
                    "from_station": "上海虹桥",
                    "to_station": "东莞南",
                    "start_time": "20:09",
                    "arrive_time": "06:59",
                    "duration": "10:50",
                    "seats": {"second_class": "无", "first_class": "无"},
                },
                {
                    "train_no": "G901",
                    "from_station": "上海虹桥",
                    "to_station": "东莞南",
                    "start_time": "13:50",
                    "arrive_time": "21:09",
                    "duration": "07:19",
                    "seats": {"second_class": "有", "first_class": "有"},
                },
            ],
        }
        prices_payload = {
            "data": [
                {"train_code": "D913", "prices": {"二等座": "739.0"}},
                {"train_code": "G901", "prices": {"二等座": "893.0"}},
            ]
        }
        with (
            patch("app.tools.external_tools._ensure_12306_stations", AsyncMock()),
            patch(
                "app.tools.external_tools.query_tickets_validated",
                AsyncMock(return_value=[{"text": json.dumps(trains_payload)}]),
            ),
            patch(
                "app.tools.external_tools.query_ticket_price_validated",
                AsyncMock(return_value=[{"text": json.dumps(prices_payload)}]),
            ),
        ):
            res = await query_train_tickets("上海", "东莞", "2026-12-06", today_str="2026-12-05")

        train_nos = [it["train_no"] for it in res["items"]]
        self.assertEqual(train_nos.count("D913"), 1)
        d913_item = next(it for it in res["items"] if it["train_no"] == "D913")
        self.assertEqual(d913_item["from_station"], "上海虹桥")
        self.assertEqual(res["total_count"], 2)

    async def test_itinerary_mode_selects_primary_filters_sold_out_alternatives(self):
        """行程模式下仅首推 1 趟有票车次，无票车次不进入 alternatives，且与 train.items[0] 对齐。"""
        ctx = _make_user()
        route = RouteDecision(
            intents=["trip_plan", "prefill_form"],
            trip_needs=["weather", "standard", "hotel", "train", "transit"],
            from_city="上海",
            dest_city="东莞",
            dest_address="桥头镇莲城民联路6号",
            start_date="2026-12-06",
            end_date="2026-12-22",
            template_type="TRAVEL_REQUEST",
        )
        std_resp = {
            "found": True,
            "standard": {
                "rankLabel": "员工",
                "cityTier": "二线及其他城市",
                "trainSeat": "高铁二等座",
                "flightClass": "经济舱",
                "hotelLimit": "380",
                "mealAllowance": "100",
            },
        }
        hotel_resp = {
            "city": "东莞",
            "count": 1,
            "items": [
                {
                    "id": "h1",
                    "hotelName": "维也纳国际酒店（东莞桥头店）",
                    "area": "桥头镇",
                    "roomType": "豪华大床房",
                    "corpPrice": "280",
                    "breakfastIncluded": True,
                    "distanceNote": "距桥头镇莲城工业区约 1.2km",
                    "bookingChannel": "订购·企业商旅（企业直结）",
                }
            ],
        }
        go_train = {
            "status": "ok",
            "travel_date": "2026-12-06",
            "total_count": 3,
            "items": [
                {
                    "train_no": "D931",
                    "from_station": "上海虹桥",
                    "to_station": "虎门",
                    "depart_time": "20:00",
                    "arrive_time": "06:44",
                    "duration": "10:44",
                    "second_class": "无",
                    "first_class": "无",
                    "second_price": "745.0",
                },
                {
                    "train_no": "G901",
                    "from_station": "上海虹桥",
                    "to_station": "东莞南",
                    "depart_time": "13:50",
                    "arrive_time": "21:09",
                    "duration": "07:19",
                    "second_class": "有",
                    "first_class": "有",
                    "second_price": "893.0",
                },
                {
                    "train_no": "D913",
                    "from_station": "上海虹桥",
                    "to_station": "东莞南",
                    "depart_time": "20:09",
                    "arrive_time": "06:59",
                    "duration": "10:50",
                    "second_class": "无",
                    "first_class": "无",
                    "second_price": "739.0",
                },
            ],
        }
        ret_train = {
            "status": "out_of_range",
            "travel_date": "2026-12-22",
            "reason": "出行日期 2026-12-22 超出 12306 官方 15 天预售期",
            "items": [],
        }
        weather_resp = {
            "status": "ok",
            "casts": [{"date": "2026-12-06", "dayweather": "多云", "nightweather": "晴", "daytemp": "22", "nighttemp": "15"}],
        }
        transit_resp = {
            "status": "ok",
            "from_place": "东莞南站",
            "to_place": "桥头镇莲城民联路6号",
            "distance_km": 24.5,
            "duration_min": 35,
            "taxi_cost": "70",
        }
        with (
            patch("app.graph.nodes.trip_node.hesi_client.get_travel_standard", AsyncMock(return_value=std_resp)),
            patch("app.graph.nodes.trip_node.hesi_client.get_corp_hotels", AsyncMock(return_value=hotel_resp)),
            patch("app.graph.nodes.trip_node.query_amap_geo_and_weather", AsyncMock(return_value=weather_resp)),
            patch("app.graph.nodes.trip_node.query_train_tickets", AsyncMock(side_effect=[go_train, ret_train])),
            patch("app.graph.nodes.trip_node.query_amap_local_transit", AsyncMock(return_value=transit_resp)),
        ):
            res = await trip_plan_node({"route": route, "user_context": ctx})

        trip_res = res["trip_result"]
        self.assertEqual(trip_res["view_mode"], "itinerary")
        rec = trip_res["recommended_itinerary"]
        self.assertIsNotNone(rec)
        self.assertEqual(rec["outbound"]["primary"]["train_no"], "G901")
        self.assertEqual(rec["outbound"]["alternatives"], [])
        self.assertEqual(trip_res["train"]["items"][0]["train_no"], "G901")
        self.assertEqual(len(trip_res["train"]["items"]), 1)
        self.assertEqual(trip_res["card"]["data"]["view_mode"], "itinerary")

    async def test_itinerary_mode_with_multiple_available_trains_puts_backups_in_alternatives(self):
        """多趟有票车次时，primary 只选 1 趟，alternatives 最多保留 2 趟有效备选。"""
        ctx = _make_user()
        route = RouteDecision(
            intents=["trip_plan"],
            trip_needs=["weather", "standard", "hotel", "train", "transit"],
            from_city="上海",
            dest_city="杭州",
            start_date="2026-12-06",
            end_date="2026-12-07",
        )
        std_resp = {"found": True, "standard": {"hotelLimit": "500", "mealAllowance": "120", "cityTier": "一线城市", "trainSeat": "高铁二等座", "flightClass": "经济舱"}}
        hotel_resp = {"city": "杭州", "count": 1, "items": [{"id": "h1", "hotelName": "杭州协议酒店", "area": "西湖区", "roomType": "大床房", "corpPrice": "420", "breakfastIncluded": True, "distanceNote": "近地铁", "bookingChannel": "企业商旅"}]}
        weather_resp = {"status": "ok", "casts": [{"date": "2026-12-06", "dayweather": "晴", "nightweather": "晴", "daytemp": "16", "nighttemp": "8"}]}
        go_train = {
            "status": "ok",
            "travel_date": "2026-12-06",
            "total_count": 4,
            "items": [
                {"train_no": "G7501", "from_station": "上海虹桥", "to_station": "杭州东", "depart_time": "08:00", "arrive_time": "08:45", "duration": "00:45", "second_class": "有", "first_class": "有", "second_price": "73.0"},
                {"train_no": "G7503", "from_station": "上海虹桥", "to_station": "杭州东", "depart_time": "09:00", "arrive_time": "09:50", "duration": "00:50", "second_class": "有", "first_class": "有", "second_price": "73.0"},
                {"train_no": "G7505", "from_station": "上海虹桥", "to_station": "杭州东", "depart_time": "10:00", "arrive_time": "10:55", "duration": "00:55", "second_class": "有", "first_class": "有", "second_price": "73.0"},
                {"train_no": "G7507", "from_station": "上海虹桥", "to_station": "杭州东", "depart_time": "11:00", "arrive_time": "12:00", "duration": "01:00", "second_class": "有", "first_class": "有", "second_price": "73.0"},
            ],
        }
        ret_train = {"status": "ok", "travel_date": "2026-12-07", "total_count": 1, "items": [{"train_no": "G7502", "from_station": "杭州东", "to_station": "上海虹桥", "depart_time": "17:00", "arrive_time": "17:48", "duration": "00:48", "second_class": "有", "first_class": "有", "second_price": "73.0"}]}
        transit_resp = {"status": "ok", "from_place": "杭州东站", "to_place": "杭州市区", "distance_km": 10.0, "duration_min": 22, "taxi_cost": "35"}
        with (
            patch("app.graph.nodes.trip_node.hesi_client.get_travel_standard", AsyncMock(return_value=std_resp)),
            patch("app.graph.nodes.trip_node.hesi_client.get_corp_hotels", AsyncMock(return_value=hotel_resp)),
            patch("app.graph.nodes.trip_node.query_amap_geo_and_weather", AsyncMock(return_value=weather_resp)),
            patch("app.graph.nodes.trip_node.query_train_tickets", AsyncMock(side_effect=[go_train, ret_train])),
            patch("app.graph.nodes.trip_node.query_amap_local_transit", AsyncMock(return_value=transit_resp)),
        ):
            res = await trip_plan_node({"route": route, "user_context": ctx})

        outbound = res["trip_result"]["recommended_itinerary"]["outbound"]
        self.assertEqual(outbound["primary"]["train_no"], "G7501")
        self.assertEqual([t["train_no"] for t in outbound["alternatives"]], ["G7503", "G7505"])

    async def test_itinerary_mode_multi_station_door_to_door_selection(self):
        """有具体目的地且多个到达站均有余票时，结合高德接驳按门到门总耗时择优并绑定接驳站。"""
        ctx = _make_user()
        route = RouteDecision(
            intents=["trip_plan"],
            trip_needs=["standard", "train", "transit"],
            from_city="上海",
            dest_city="武汉",
            dest_address="光谷软件园",
            start_date="2026-12-06",
            end_date="2026-12-06",
            is_round_trip=False,
        )
        std_resp = {"found": True, "standard": {"hotelLimit": "380", "mealAllowance": "100", "cityTier": "二线城市", "trainSeat": "高铁二等座", "flightClass": "经济舱"}}
        go_train = {
            "status": "ok",
            "travel_date": "2026-12-06",
            "total_count": 2,
            "items": [
                # G101 铁路耗时略短(230分)，但汉口站到光谷软件园接驳需 65 分钟(总 295 分)
                {"train_no": "G101", "from_station": "上海虹桥", "to_station": "汉口", "depart_time": "09:00", "arrive_time": "12:50", "duration": "03:50", "second_class": "有", "first_class": "有", "second_price": "350.0"},
                # G102 铁路耗时 235 分钟，但武汉站到光谷软件园接驳仅 20 分钟(总 255 分，门到门更快)
                {"train_no": "G102", "from_station": "上海虹桥", "to_station": "武汉", "depart_time": "09:10", "arrive_time": "13:05", "duration": "03:55", "second_class": "有", "first_class": "有", "second_price": "355.0"},
            ],
        }

        async def _fake_transit(city, origin, dest):
            if "汉口" in origin:
                return {"status": "ok", "from_place": "汉口站", "to_place": dest, "distance_km": 32.0, "duration_min": 65, "taxi_cost": "95"}
            return {"status": "ok", "from_place": "武汉站", "to_place": dest, "distance_km": 15.0, "duration_min": 20, "taxi_cost": "42"}

        with (
            patch("app.graph.nodes.trip_node.hesi_client.get_travel_standard", AsyncMock(return_value=std_resp)),
            patch("app.graph.nodes.trip_node.query_train_tickets", AsyncMock(return_value=go_train)),
            patch("app.graph.nodes.trip_node.query_amap_local_transit", AsyncMock(side_effect=_fake_transit)),
        ):
            res = await trip_plan_node({"route": route, "user_context": ctx})

        outbound = res["trip_result"]["recommended_itinerary"]["outbound"]
        self.assertEqual(outbound["primary"]["train_no"], "G102")
        self.assertIn("门到门最快", outbound["reason_tags"])
        self.assertEqual(res["trip_result"]["local_transit"]["from_place"], "武汉站")

    async def test_lookup_mode_for_pure_train_query_keeps_list(self):
        """纯查车次保持 lookup 模式，不生成 recommended_itinerary。"""
        ctx = _make_user()
        route = _rule_based_route("明天去深圳的高铁车次", ctx, VisionExtractResult())
        train_resp = {
            "status": "ok",
            "travel_date": "2026-12-05",
            "total_count": 2,
            "items": [
                {"train_no": "G269", "from_station": "上海虹桥", "to_station": "深圳北", "depart_time": "15:00", "arrive_time": "21:35", "duration": "06:35", "second_class": "有", "first_class": "有", "second_price": "892.0"},
                {"train_no": "G271", "from_station": "上海虹桥", "to_station": "深圳北", "depart_time": "16:00", "arrive_time": "22:40", "duration": "06:40", "second_class": "有", "first_class": "有", "second_price": "892.0"},
            ],
        }
        with patch("app.graph.nodes.trip_node.query_train_tickets", AsyncMock(return_value=train_resp)):
            res = await trip_plan_node({"route": route, "user_context": ctx})

        self.assertEqual(res["trip_result"]["view_mode"], "lookup")
        self.assertIsNone(res["trip_result"]["recommended_itinerary"])
        self.assertEqual(len(res["trip_result"]["train"]["items"]), 2)

    async def test_all_sold_out_fallback_keeps_primary_with_warning(self):
        """全天车次均售罄时，all_sold_out=True 且仍给首推候补参考与明确提示。"""
        from app.graph.nodes.itinerary_planner import select_recommended_trains

        train_res = {
            "status": "ok",
            "travel_date": "2026-12-06",
            "items": [
                {"train_no": "D913", "from_station": "上海虹桥", "to_station": "东莞南", "depart_time": "20:09", "arrive_time": "06:59", "duration": "10:50", "second_class": "无", "first_class": "无", "second_price": "739.0"},
                {"train_no": "G901", "from_station": "上海虹桥", "to_station": "东莞南", "depart_time": "13:50", "arrive_time": "21:09", "duration": "07:19", "second_class": "无", "first_class": "无", "second_price": "893.0"},
            ],
        }
        plan = select_recommended_trains(train_res, "上海", "东莞")
        self.assertTrue(plan["all_sold_out"])
        self.assertEqual(plan["primary"]["train_no"], "G901")
        self.assertIn("当前需候补", plan["reason_tags"])
        self.assertIn("暂无余票", plan["note"])

    async def test_synthesizer_itinerary_mode_omits_raw_train_list_and_deterministic(self):
        """itinerary 模式下，传给 LLM 的证据剥离原始车次列表，且确定性合成输出推荐行程无越权话术。"""
        ctx = _make_user()
        route = RouteDecision(
            intents=["trip_plan", "prefill_form"],
            trip_needs=["standard", "hotel", "train", "transit"],
            from_city="上海",
            dest_city="东莞",
            start_date="2026-12-06",
            end_date="2026-12-22",
            template_type="TRAVEL_REQUEST",
        )
        rec_itinerary = {
            "outbound": {
                "status": "ok",
                "travel_date": "2026-12-06",
                "all_sold_out": False,
                "primary": {
                    "train_no": "G901",
                    "from_station": "上海虹桥",
                    "to_station": "东莞南",
                    "depart_time": "13:50",
                    "arrive_time": "21:09",
                    "duration": "07:19",
                    "second_class": "有",
                    "second_price": "893.0",
                },
                "reason_tags": ["二等座有票", "耗时最短"],
                "alternatives": [
                    {
                        "train_no": "D999",
                        "from_station": "上海虹桥",
                        "to_station": "东莞南",
                        "depart_time": "18:00",
                        "arrive_time": "05:00",
                        "duration": "11:00",
                        "second_class": "有",
                        "second_price": "740.0",
                    }
                ],
                "note": "",
            },
            "local_transit": {
                "status": "ok",
                "from_place": "东莞南站",
                "to_place": "桥头镇莲城民联路6号",
                "distance_km": 24.5,
                "duration_min": 35,
                "taxi_cost": "70",
            },
            "accommodation": {
                "hotel_limit": "380",
                "recommended": {
                    "id": "h1",
                    "hotelName": "维也纳国际酒店（东莞桥头店）",
                    "corpPrice": "280",
                    "distanceNote": "距桥头镇莲城工业区约 1.2km",
                },
                "alternatives": [],
                "note": "",
            },
            "return_trip": {
                "status": "out_of_range",
                "travel_date": "2026-12-22",
                "primary": None,
                "alternatives": [],
                "note": "出行日期 2026-12-22 超出 12306 官方 15 天预售期",
            },
            "weather": None,
        }
        trip_result = {
            "missing_city": False,
            "view_mode": "itinerary",
            "trip_needs": ["standard", "hotel", "train", "transit"],
            "from_city": "上海",
            "dest_city": "东莞",
            "standard": {"found": True, "standard": {"cityTier": "二线及其他城市", "trainSeat": "高铁二等座", "flightClass": "经济舱", "hotelLimit": "380", "mealAllowance": "100"}},
            "train": {"status": "ok", "items": [rec_itinerary["outbound"]["primary"], rec_itinerary["outbound"]["alternatives"][0]]},
            "recommended_itinerary": rec_itinerary,
            "card": {"card_type": "trip_plan", "title": "上海 → 东莞 差旅合规方案", "data": {}},
        }
        prefill_result = {
            "prefill": {
                "label": "差旅申请单",
                "city": "东莞",
                "startDate": "2026-12-06",
                "endDate": "2026-12-22",
                "amount": "8106.00",
                "amountBreakdown": "住宿¥280×16晚 + 餐补¥100×17天",
            },
            "card": {"card_type": "prefill_document", "title": "预填", "data": {}},
        }

        with patch("app.graph.nodes.synthesizer.get_llm_client", return_value=None):
            det_out = await synthesizer_node(
                {
                    "raw_message": "去东莞出差行程规划",
                    "route": route,
                    "user_context": ctx,
                    "trip_result": trip_result,
                    "prefill_result": prefill_result,
                }
            )
        self.assertIn("推荐行程", det_out["final_text"])
        self.assertIn("G901", det_out["final_text"])
        self.assertNotIn("D999", det_out["final_text"])
        self.assertNotIn("需要我调整后提交吗", det_out["final_text"])
        self.assertIn("点击下方预填卡片核对后提交", det_out["final_text"])

        captured_prompts: list[str] = []

        async def _fake_create(**kwargs):
            captured_prompts.append(kwargs["messages"][1]["content"])
            return SimpleNamespace(
                choices=[SimpleNamespace(message=SimpleNamespace(content="已为您规划推荐行程：去程推荐 G901。"))]
            )

        fake_llm = SimpleNamespace(
            chat=SimpleNamespace(completions=SimpleNamespace(create=_fake_create))
        )
        with patch("app.graph.nodes.synthesizer.get_llm_client", return_value=fake_llm):
            await synthesizer_node(
                {
                    "raw_message": "去东莞出差行程规划",
                    "route": route,
                    "user_context": ctx,
                    "trip_result": trip_result,
                    "prefill_result": prefill_result,
                }
            )
        self.assertNotIn("D999", captured_prompts[0])
        self.assertIn('"alternatives_count": 1', captured_prompts[0])
        self.assertIn("G901", captured_prompts[0])


if __name__ == "__main__":
    unittest.main()
