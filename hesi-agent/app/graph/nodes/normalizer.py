"""输入归一化节点：多模态截图结构化解析 + 结合历史对话的指代消解。"""

import json
from typing import Any
from app.config import get_settings
from app.prompts.templates import VISION_PROMPT
from app.schemas import VisionExtractResult
from app.tools.llm_client import get_vlm_client


async def _emit_status(state: dict[str, Any], step: str) -> None:
    queue = state.get("status_queue")
    if queue is not None:
        await queue.put({"step": step})


async def normalize_input_node(state: dict[str, Any]) -> dict[str, Any]:
    raw_msg = (state.get("raw_message") or "").strip()
    images: list[str] = state.get("images") or []
    vision_result = VisionExtractResult(has_image=bool(images))

    if images:
        await _emit_status(state, "正在识别上传的截图内容...")
        vlm = get_vlm_client()
        if vlm is None:
            vision_result.vision_available = False
            vision_result.summary = "当前未配置视觉模型 API Key，暂无法自动解析图片内容。"
        else:
            settings = get_settings()
            try:
                content_parts: list[dict[str, Any]] = [{"type": "text", "text": VISION_PROMPT}]
                for img_url in images[:2]:
                    content_parts.append(
                        {"type": "image_url", "image_url": {"url": img_url}}
                    )
                resp = await vlm.chat.completions.create(
                    model=settings.vlm_model,
                    messages=[{"role": "user", "content": content_parts}],
                    temperature=0.1,
                    response_format={"type": "json_object"},
                )
                raw_json = resp.choices[0].message.content or "{}"
                parsed = json.loads(raw_json)
                vision_result = VisionExtractResult(
                    has_image=True,
                    system=parsed.get("system", "未知"),
                    page_title=parsed.get("page_title", ""),
                    error_msg=parsed.get("error_msg", ""),
                    readonly_fields=parsed.get("readonly_fields") or [],
                    summary=parsed.get("summary", ""),
                    vision_available=True,
                )
            except Exception as exc:
                vision_result.vision_available = False
                vision_result.summary = f"图片识别请求失败：{exc}"

    normalized_parts = [raw_msg]
    if vision_result.has_image and vision_result.vision_available:
        extra = " ".join(
            filter(
                None,
                [
                    vision_result.system if vision_result.system != "未知" else "",
                    vision_result.page_title,
                    vision_result.error_msg,
                    vision_result.summary,
                ],
            )
        )
        if extra:
            normalized_parts.append(extra)

    return {
        "vision_result": vision_result,
        "normalized_query": " | ".join(filter(None, normalized_parts)),
    }
