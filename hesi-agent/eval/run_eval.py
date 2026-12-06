"""商旅 AI 助手 20 题全链路自动化测评脚本。"""

import argparse
import asyncio
from datetime import datetime, timedelta
import json
from pathlib import Path
import time
from typing import Any
import httpx

EVAL_DIR = Path(__file__).resolve().parent
DEFAULT_DATASET = EVAL_DIR / "eval_dataset_20.json"
DEFAULT_RESULTS = EVAL_DIR / "eval_results.json"
DEFAULT_REPORT = EVAL_DIR / "eval_report.md"


def _find_card(cards: list[dict[str, Any]], card_type: str) -> dict[str, Any] | None:
    for c in cards:
        if c.get("card_type") == card_type:
            return c
    return None


def _evaluate_turn(turn_output: dict[str, Any], checks: dict[str, Any]) -> tuple[str, list[str]]:
    """对单轮响应执行结构化断言，返回 (status, issues)。"""
    issues: list[str] = []
    if turn_output.get("error"):
        issues.append(f"请求或SSE异常: {turn_output['error']}")
        return "FAIL", issues

    done_meta = turn_output.get("done") or {}
    if done_meta.get("degraded"):
        issues.append(f"后端降级返回: {done_meta.get('error', '')}")
        return "FAIL", issues

    text: str = turn_output.get("text") or ""
    intents: list[str] = list(done_meta.get("intents") or [])
    cards: list[dict[str, Any]] = turn_output.get("cards") or []
    citations: list[dict[str, Any]] = turn_output.get("citations") or []

    if not text.strip():
        issues.append("响应正文为空")

    # 1. 意图检查
    if "expected_intents_exact" in checks:
        exp = checks["expected_intents_exact"]
        if set(intents) != set(exp):
            issues.append(f"意图不符: 期望 {exp}，实际 {intents}")
    if "expected_intents_include" in checks:
        exp_inc = checks["expected_intents_include"]
        missing = [i for i in exp_inc if i not in intents]
        if missing:
            issues.append(f"缺少期望意图 {missing}，实际 {intents}")

    # 2. 卡片类型检查
    actual_card_types = [c.get("card_type") for c in cards]
    if "expected_card_types" in checks:
        exp_cards = checks["expected_card_types"]
        if set(actual_card_types) != set(exp_cards) or len(actual_card_types) != len(exp_cards):
            issues.append(f"卡片类型不符: 期望 {exp_cards}，实际 {actual_card_types}")

    # 3. 引用检查
    if checks.get("require_no_citations") and citations:
        issues.append(f"期望无知识库引用，实际返回 {len(citations)} 条: {[c.get('id') for c in citations]}")
    if "require_citation_source" in checks:
        src = checks["require_citation_source"]
        if not any(c.get("source") == src for c in citations):
            issues.append(f"未命中期望引用来源 {src}，实际引用: {[(c.get('source'), c.get('id')) for c in citations]}")
    if "expected_citation_ids_any" in checks:
        exp_ids = checks["expected_citation_ids_any"]
        actual_ids = [c.get("id") for c in citations]
        if not any(cid in actual_ids for cid in exp_ids):
            issues.append(f"未命中期望引用ID {exp_ids}，实际: {actual_ids}")
    if "forbidden_citation_ids" in checks:
        bad_ids = [c.get("id") for c in citations if c.get("id") in checks["forbidden_citation_ids"]]
        if bad_ids:
            issues.append(f"出现不应召回的噪声引用ID: {bad_ids}")

    # 4. 文本关键词与长度检查
    if "max_length" in checks and len(text) > checks["max_length"]:
        issues.append(f"正文过长: {len(text)} > {checks['max_length']}")
    for kw in checks.get("must_contain_all") or []:
        if kw not in text:
            issues.append(f"正文缺少必需关键词: '{kw}'")
    any_kws = checks.get("must_contain_any") or []
    if any_kws and not any(kw in text for kw in any_kws):
        issues.append(f"正文未命中任一期望关键词: {any_kws}")
    for bad in checks.get("must_not_contain") or []:
        if bad in text:
            issues.append(f"正文出现禁用词/越界词: '{bad}'")

    # 5. weather 卡片检查
    w_card = _find_card(cards, "weather")
    trip_card = _find_card(cards, "trip_plan")
    weather_obj = None
    if w_card:
        weather_obj = (w_card.get("data") or {}).get("weather")
        if "weather_city" in checks:
            c_city = (w_card.get("data") or {}).get("city")
            if c_city != checks["weather_city"]:
                issues.append(f"天气卡城市不符: 期望 {checks['weather_city']}，实际 {c_city}")
    elif trip_card:
        weather_obj = (trip_card.get("data") or {}).get("weather")

    if "weather_status_in" in checks:
        w_status = (weather_obj or {}).get("status")
        if w_status not in checks["weather_status_in"]:
            issues.append(f"weather.status 不符: 期望 {checks['weather_status_in']}，实际 {w_status} ({(weather_obj or {}).get('reason', '')})")

    # 6. trip_plan 卡片深检
    trip_data = (trip_card or {}).get("data") or {}
    if checks.get("forbid_domestic_standard_card") and trip_data.get("standard"):
        issues.append(f"不应返回境内差标卡片，实际 standard={trip_data.get('standard')}")
    if "included_sections_exact" in checks:
        sec = trip_data.get("included_sections")
        if sec != checks["included_sections_exact"]:
            issues.append(f"trip_plan.included_sections 不符: 期望 {checks['included_sections_exact']}，实际 {sec}")
    if "dest_city_expected" in checks:
        dc = trip_data.get("dest_city")
        if dc != checks["dest_city_expected"]:
            issues.append(f"dest_city 不符: 期望 {checks['dest_city_expected']}，实际 {dc}")
    if "start_date_year_expected" in checks:
        sd = str(trip_data.get("start_date") or "")
        if not sd.startswith(checks["start_date_year_expected"]):
            issues.append(f"start_date 年份不符(疑似未处理跨年): 期望 {checks['start_date_year_expected']}-xx-xx，实际 '{sd}'")
    if checks.get("hotels_non_empty") and not (trip_data.get("hotels") or []):
        issues.append("期望协议酒店非空，实际为空")
    if checks.get("hotels_empty") and (trip_data.get("hotels") or []):
        issues.append(f"期望协议酒店为空，实际返回 {len(trip_data.get('hotels') or [])} 条")

    train_obj = trip_data.get("train") or {}
    if "train_status_in" in checks:
        ts = train_obj.get("status")
        if ts not in checks["train_status_in"]:
            issues.append(f"train.status 不符: 期望 {checks['train_status_in']}，实际 {ts} ({train_obj.get('reason', '')})")
    if "train_items_non_empty" in checks and checks.get("train_items_non_empty") and not (train_obj.get("items") or []):
        issues.append("期望去程车次 items 非空，实际为空")
    if "train_first_from_stations_any" in checks:
        items = train_obj.get("items") or []
        first_from = items[0].get("from_station", "") if items else ""
        if first_from not in checks["train_first_from_stations_any"]:
            issues.append(f"去程首推始发站非核心枢纽: 期望 {checks['train_first_from_stations_any']}，实际 '{first_from}'")
    if checks.get("return_train_non_null") and not trip_data.get("return_train"):
        issues.append("期望返程 return_train 非空，实际为空")

    transit_obj = trip_data.get("local_transit") or {}
    if "transit_status_in" in checks:
        trs = transit_obj.get("status")
        if trs not in checks["transit_status_in"]:
            issues.append(f"local_transit.status 不符: 期望 {checks['transit_status_in']}，实际 {trs} ({transit_obj.get('reason', '')})")
    if "transit_from_contains" in checks:
        fp = str(transit_obj.get("from_place") or "")
        if checks["transit_from_contains"] not in fp:
            issues.append(f"接驳起点未精确命中 '{checks['transit_from_contains']}'，实际为 '{fp}'")

    # 7. prefill_document 卡片深检
    prefill_card = _find_card(cards, "prefill_document")
    p_data = (prefill_card or {}).get("data") or {}
    if "prefill_template_type" in checks:
        if p_data.get("templateType") != checks["prefill_template_type"]:
            issues.append(f"预填单据类型不符: 期望 {checks['prefill_template_type']}，实际 {p_data.get('templateType')}")
    if "prefill_city" in checks:
        if p_data.get("city") != checks["prefill_city"]:
            issues.append(f"预填城市不符: 期望 {checks['prefill_city']}，实际 {p_data.get('city')}")
    if checks.get("prefill_same_day"):
        if not p_data.get("startDate") or p_data.get("startDate") != p_data.get("endDate"):
            issues.append(f"期望当天起止同日，实际 {p_data.get('startDate')} ~ {p_data.get('endDate')}")
    if "prefill_start_date_offset_days" in checks:
        exp_dt = (datetime.now().date() + timedelta(days=int(checks["prefill_start_date_offset_days"]))).isoformat()
        if p_data.get("startDate") != exp_dt:
            issues.append(f"预填开始日期不符: 期望 {exp_dt}，实际 {p_data.get('startDate')}")
    if "prefill_days_expected" in checks:
        try:
            s = datetime.strptime(str(p_data.get("startDate", ""))[:10], "%Y-%m-%d").date()
            e = datetime.strptime(str(p_data.get("endDate", ""))[:10], "%Y-%m-%d").date()
            actual_days = (e - s).days + 1
            if actual_days != checks["prefill_days_expected"]:
                issues.append(f"预填天数不符: 期望 {checks['prefill_days_expected']} 天，实际 {actual_days} 天 ({s} ~ {e})")
        except Exception:
            issues.append(f"预填日期无法解析: {p_data.get('startDate')} ~ {p_data.get('endDate')}")
    if checks.get("prefill_amount_non_empty") and not str(p_data.get("amount") or "").strip():
        issues.append("期望预填单据自动回填 amount，实际为空")
    if "prefill_amount_exact" in checks:
        if str(p_data.get("amount") or "") != checks["prefill_amount_exact"]:
            issues.append(f"预填金额不符: 期望 {checks['prefill_amount_exact']}，实际 {p_data.get('amount')}")
    if checks.get("prefill_breakdown_non_empty") and not str(p_data.get("amountBreakdown") or "").strip():
        issues.append("期望预填单据包含 amountBreakdown 明细，实际为空")
    for kw in checks.get("prefill_breakdown_contains_all") or []:
        if kw not in str(p_data.get("amountBreakdown") or ""):
            issues.append(f"amountBreakdown 缺少 '{kw}'，实际: '{p_data.get('amountBreakdown', '')}'")
    for bad in checks.get("prefill_breakdown_not_contains") or []:
        if bad in str(p_data.get("amountBreakdown") or ""):
            issues.append(f"amountBreakdown 不应包含 '{bad}'，实际: '{p_data.get('amountBreakdown', '')}'")

    # 8. finance_summary 卡片深检
    fin_card = _find_card(cards, "finance_summary")
    fin_data = (fin_card or {}).get("data") or {}
    if "finance_unused_invoice_amount" in checks:
        inv_amt = ((fin_data.get("unusedInvoices") or {}).get("totalAmount"))
        if str(inv_amt) != checks["finance_unused_invoice_amount"]:
            issues.append(f"未报销发票金额不符: 期望 {checks['finance_unused_invoice_amount']}，实际 {inv_amt}")

    return ("PASS" if not issues else "FAIL"), issues


async def _call_chat_sse(
    client: httpx.AsyncClient,
    api_base: str,
    token: str,
    message: str,
    conversation_id: str | None = None,
) -> dict[str, Any]:
    headers = {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
    }
    payload: dict[str, Any] = {"message": message}
    if conversation_id:
        payload["conversationId"] = conversation_id

    started = time.perf_counter()
    text_parts: list[str] = []
    cards: list[dict[str, Any]] = []
    citations: list[dict[str, Any]] = []
    statuses: list[str] = []
    done_payload: dict[str, Any] = {}
    conv_id = conversation_id
    sse_error: str | None = None

    try:
        async with client.stream("POST", f"{api_base}/ai-assistant/chat", headers=headers, json=payload) as resp:
            if resp.status_code not in (200, 201):
                body = (await resp.aread()).decode("utf-8", errors="replace")
                return {
                    "error": f"HTTP {resp.status_code}: {body}",
                    "latency_s": round(time.perf_counter() - started, 2),
                }

            event_name = "message"
            data_lines: list[str] = []

            async for line in resp.aiter_lines():
                if line == "":
                    if data_lines:
                        raw_data = "\n".join(data_lines)
                        try:
                            parsed = json.loads(raw_data)
                        except json.JSONDecodeError:
                            parsed = {"raw": raw_data}

                        if event_name == "meta" and isinstance(parsed, dict):
                            conv_id = parsed.get("conversationId") or conv_id
                        elif event_name == "status" and isinstance(parsed, dict):
                            if parsed.get("step"):
                                statuses.append(str(parsed["step"]))
                        elif event_name == "token" and isinstance(parsed, dict):
                            if isinstance(parsed.get("delta"), str):
                                text_parts.append(parsed["delta"])
                        elif event_name == "card" and isinstance(parsed, dict):
                            cards.append(parsed)
                        elif event_name == "citation" and isinstance(parsed, dict):
                            if isinstance(parsed.get("items"), list):
                                citations = parsed["items"]
                        elif event_name == "done" and isinstance(parsed, dict):
                            done_payload = parsed
                        elif event_name == "error" and isinstance(parsed, dict):
                            sse_error = parsed.get("message") or str(parsed)

                    event_name = "message"
                    data_lines = []
                    continue

                if line.startswith("event:"):
                    event_name = line[6:].strip()
                elif line.startswith("data:"):
                    data_lines.append(line[5:].strip())
    except Exception as exc:
        return {
            "error": str(exc),
            "latency_s": round(time.perf_counter() - started, 2),
        }

    full_text = "".join(text_parts)
    if not full_text and isinstance(done_payload.get("full_text"), str):
        full_text = done_payload["full_text"]

    return {
        "conversation_id": conv_id,
        "latency_s": round(time.perf_counter() - started, 2),
        "statuses": statuses,
        "text": full_text,
        "cards": cards,
        "citations": citations,
        "done": done_payload,
        "error": sse_error,
    }


def _build_markdown_report(summary: dict[str, Any], results: list[dict[str, Any]]) -> str:
    lines = [
        "# 商旅 AI 助手 20 题全链路测评报告",
        "",
        f"- **测评时间**：{summary['timestamp']}",
        f"- **测试账号**：`{summary['username']}`（{summary['user_name']} / {summary['user_role']}）",
        f"- **接口地址**：`{summary['api_base']}`（Agent 健康状态：`llm={summary['health'].get('llm_configured')}, amap={summary['health'].get('amap_configured')}, vlm={summary['health'].get('vlm_configured')}`）",
        f"- **总题数**：{summary['total']} | **通过（PASS）**：{summary['passed']} | **异常（FAIL）**：{summary['failed']} | **通过率**：{summary['pass_rate']}% | **总耗时**：{summary['total_latency_s']}s",
        "",
        "## 一、逐题测评结果总览",
        "",
        "| 编号 | 类别 | 用例名称 | 结果 | 耗时(s) | 识别意图 | 卡片类型 | 问题摘要 |",
        "| :---: | :--- | :--- | :---: | :---: | :--- | :--- | :--- |",
    ]
    for r in results:
        last_turn = r["turns"][-1]
        intents = ", ".join((last_turn.get("done") or {}).get("intents") or []) or "-"
        cards = ", ".join(c.get("card_type", "") for c in (last_turn.get("cards") or [])) or "无"
        issue_txt = "；".join(r["all_issues"]) if r["all_issues"] else "通过"
        issue_txt = issue_txt.replace("|", "\\|").replace("\n", " ")
        lines.append(
            f"| {r['id']} | {r['category']} | {r['name']} | {r['status']} | {r['total_latency_s']} | `{intents}` | `{cards}` | {issue_txt} |"
        )

    lines.extend(["", "## 二、异常与重点用例详情", ""])
    for r in results:
        lines.append(f"### {r['id']} · {r['name']}（{r['status']}）")
        if r["all_issues"]:
            for iss in r["all_issues"]:
                lines.append(f"- **异常点**：{iss}")
        for idx, t in enumerate(r["turns"], 1):
            lines.append(f"- **第 {idx} 轮提问**：`{t['message']}`")
            lines.append(f"  - 耗时：`{t.get('latency_s')}s` | 意图：`{(t.get('done') or {}).get('intents')}` | `used_llm={(t.get('done') or {}).get('used_llm')}`")
            if t.get("citations"):
                cit_str = ", ".join(f"{c.get('source')}:{c.get('id')}({c.get('score')})" for c in t["citations"])
                lines.append(f"  - 引用：{cit_str}")
            lines.append(f"  - 回复正文：\n\n```text\n{t.get('text', '').strip()}\n```\n")

    return "\n".join(lines)


async def main() -> None:
    parser = argparse.ArgumentParser(description="商旅 AI 助手 20 题全链路测评")
    parser.add_argument("--api-base", default="http://localhost:3001/api")
    parser.add_argument("--agent-base", default="http://localhost:8010")
    parser.add_argument("--username", default="liujinyong")
    parser.add_argument("--dataset", default=str(DEFAULT_DATASET))
    parser.add_argument("--keep-conversations", action="store_true")
    args = parser.parse_args()

    dataset = json.loads(Path(args.dataset).read_text(encoding="utf-8"))
    created_conv_ids: list[str] = []

    async with httpx.AsyncClient(timeout=httpx.Timeout(90.0, connect=10.0), trust_env=False) as client:
        health_resp = await client.get(f"{args.agent_base}/health")
        health_resp.raise_for_status()
        health = health_resp.json()

        login_resp = await client.post(
            f"{args.api_base}/auth/switch-demo",
            json={"username": args.username},
        )
        login_resp.raise_for_status()
        login_data = login_resp.json()
        token = login_data["accessToken"]
        user_info = login_data["user"]

        results: list[dict[str, Any]] = []
        suite_start = time.perf_counter()

        for item in dataset:
            conv_id: str | None = None
            turn_records: list[dict[str, Any]] = []
            case_issues: list[str] = []
            case_latency = 0.0

            for turn_idx, turn in enumerate(item["turns"], 1):
                out = await _call_chat_sse(
                    client, args.api_base, token, turn["message"], conversation_id=conv_id
                )
                if out.get("conversation_id") and not conv_id:
                    conv_id = out["conversation_id"]
                    created_conv_ids.append(conv_id)

                t_status, t_issues = _evaluate_turn(out, turn.get("checks") or {})
                if t_issues:
                    prefix = f"[第{turn_idx}轮] " if len(item["turns"]) > 1 else ""
                    case_issues.extend(f"{prefix}{iss}" for iss in t_issues)

                case_latency += float(out.get("latency_s") or 0)
                turn_records.append(
                    {
                        "message": turn["message"],
                        "status": t_status,
                        "issues": t_issues,
                        **out,
                    }
                )

            case_status = "PASS" if not case_issues else "FAIL"
            results.append(
                {
                    "id": item["id"],
                    "category": item["category"],
                    "name": item["name"],
                    "status": case_status,
                    "total_latency_s": round(case_latency, 2),
                    "all_issues": case_issues,
                    "turns": turn_records,
                }
            )
            print(f"[{case_status}] {item['id']} {item['name']} ({round(case_latency, 2)}s)" + (f" -> {case_issues}" if case_issues else ""))

        total_latency = round(time.perf_counter() - suite_start, 2)

        cleaned_count = 0
        if not args.keep_conversations and created_conv_ids:
            headers = {"Authorization": f"Bearer {token}"}
            for cid in created_conv_ids:
                try:
                    del_resp = await client.delete(f"{args.api_base}/ai-assistant/conversations/{cid}", headers=headers)
                    if del_resp.status_code == 200:
                        cleaned_count += 1
                except Exception:
                    pass

    passed = sum(1 for r in results if r["status"] == "PASS")
    failed = len(results) - passed
    summary = {
        "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "api_base": args.api_base,
        "agent_base": args.agent_base,
        "username": args.username,
        "user_name": user_info.get("name", ""),
        "user_role": user_info.get("role", ""),
        "health": health,
        "total": len(results),
        "passed": passed,
        "failed": failed,
        "pass_rate": round(passed * 100 / len(results), 1) if results else 0.0,
        "total_latency_s": total_latency,
        "cleaned_conversations": cleaned_count,
    }

    DEFAULT_RESULTS.write_text(
        json.dumps({"summary": summary, "results": results}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    DEFAULT_REPORT.write_text(_build_markdown_report(summary, results), encoding="utf-8")
    print(f"\n测评完成: {passed}/{len(results)} PASS ({summary['pass_rate']}%), 总耗时 {total_latency}s, 已清理临时会话 {cleaned_count} 条")
    print(f"JSON结果: {DEFAULT_RESULTS}")
    print(f"Markdown报告: {DEFAULT_REPORT}")


if __name__ == "__main__":
    asyncio.run(main())
