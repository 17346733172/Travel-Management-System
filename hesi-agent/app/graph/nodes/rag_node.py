"""制度与报错答疑单元：L2 权威纠错库优先覆盖 L3 制度文档库。"""

from typing import Any
from app.schemas import CitationItem, RouteDecision, VisionExtractResult
from app.tools.hesi_client import hesi_client


async def rag_qa_node(state: dict[str, Any]) -> dict[str, Any]:
    route: RouteDecision = state["route"]
    if "policy_qa" not in route.intents:
        return {"qa_result": {}}

    queue = state.get("status_queue")
    if queue is not None:
        await queue.put({"step": "正在检索企业权威纠错库与商旅制度..."})

    query = route.rewritten_query or state.get("normalized_query") or state.get("raw_message", "")
    vision: VisionExtractResult = state.get("vision_result") or VisionExtractResult()

    try:
        res = await hesi_client.search_knowledge(query=query, system_tag=route.system_tag)
    except Exception as exc:
        return {
            "qa_result": {
                "found": False,
                "error": str(exc),
                "summary": "知识库服务连接异常，暂无法检索内部规范。",
                "citations": [],
            }
        }

    faqs: list[dict[str, Any]] = res.get("faqs") or []
    docs: list[dict[str, Any]] = res.get("docs") or []

    citations: list[CitationItem] = []
    # L2 权威纠错优先级最高：高置信命中时直接作为权威依据
    top_faq = faqs[0] if faqs else None
    if top_faq and float(top_faq.get("score", 0)) >= 0.45:
        for item in faqs[:2]:
            citations.append(
                CitationItem(
                    id=item["id"],
                    source="L2_FAQ",
                    title=item["title"],
                    system_tag=item.get("systemTag", "通用"),
                    source_url=item.get("sourceUrl"),
                    score=float(item.get("score", 0)),
                )
            )
        return {
            "qa_result": {
                "found": True,
                "authoritative_override": True,
                "faqs": faqs[:2],
                "docs": docs[:1],
                "vision_note": vision.summary if vision.has_image else "",
                "citations": [c.model_dump() for c in citations],
            }
        }

    # 否则合并 L2 与 L3 片段
    for item in faqs[:2]:
        citations.append(
            CitationItem(
                id=item["id"],
                source="L2_FAQ",
                title=item["title"],
                system_tag=item.get("systemTag", "通用"),
                source_url=item.get("sourceUrl"),
                score=float(item.get("score", 0)),
            )
        )
    for item in docs[:3]:
        citations.append(
            CitationItem(
                id=item["id"],
                source="L3_DOC",
                title=item["title"],
                system_tag=item.get("systemTag", "通用"),
                source_url=item.get("sourceUrl"),
                score=float(item.get("score", 0)),
            )
        )

    return {
        "qa_result": {
            "found": bool(faqs or docs),
            "authoritative_override": False,
            "faqs": faqs[:2],
            "docs": docs[:3],
            "vision_note": vision.summary if vision.has_image else "",
            "citations": [c.model_dump() for c in citations],
        }
    }
