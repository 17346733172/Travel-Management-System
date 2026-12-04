"""LangGraph 状态定义。"""

import asyncio
from typing import Any, Optional, TypedDict
from app.schemas import CardItem, CitationItem, RouteDecision, UserContext, VisionExtractResult


class AgentState(TypedDict, total=False):
    conversation_id: str
    raw_message: str
    images: list[str]
    history: list[dict[str, str]]
    user_context: UserContext

    # 中间推理与多路结果
    vision_result: VisionExtractResult
    normalized_query: str
    route: RouteDecision

    qa_result: dict[str, Any]
    trip_result: dict[str, Any]
    prefill_result: dict[str, Any]
    finance_result: dict[str, Any]

    # 最终合成产物
    final_text: str
    cards: list[CardItem]
    citations: list[CitationItem]
    used_llm: bool

    # 实时状态推送队列（不进入图序列化）
    status_queue: Optional[asyncio.Queue]
