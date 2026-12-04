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
from app.graph.nodes.router import _rule_based_route, router_node
from app.graph.nodes.synthesizer import synthesizer_node
from app.graph.nodes.trip_node import trip_plan_node
from app.schemas import RouteDecision, UserContext, VisionExtractResult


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


if __name__ == "__main__":
    unittest.main()
