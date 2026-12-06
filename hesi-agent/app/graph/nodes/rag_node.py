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

    top_faq = faqs[0] if faqs else None
    top_doc = docs[0] if docs else None
    top_faq_score = float(top_faq.get("score", 0)) if top_faq else 0.0
    top_doc_score = float(top_doc.get("score", 0)) if top_doc else 0.0

    # 仅当 L2 权威纠错显著命中时才标记 authoritative_override；复合问答仍保留高相关 L3 文档并同步写入 citations
    authoritative_override = bool(
        top_faq and top_faq_score >= 0.68 and top_faq_score >= top_doc_score - 0.05
    )

    if authoritative_override:
        faq_floor = max(0.45, top_faq_score - 0.25)
        selected_faqs = [f for f in faqs[:2] if float(f.get("score", 0)) >= faq_floor]
        selected_docs = [d for d in docs[:2] if float(d.get("score", 0)) >= 0.42]
    else:
        selected_faqs = [f for f in faqs[:2] if float(f.get("score", 0)) >= 0.35]
        selected_docs = docs[:3]

    citations: list[CitationItem] = []
    for item in selected_faqs:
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
    for item in selected_docs:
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
            "found": bool(selected_faqs or selected_docs),
            "authoritative_override": authoritative_override,
            "faqs": selected_faqs,
            "docs": selected_docs,
            "vision_note": vision.summary if vision.has_image else "",
            "citations": [c.model_dump() for c in citations],
        }
    }
