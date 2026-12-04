"""OpenAI 兼容大模型客户端辅助工具（支持异步调用与无 Key 优雅降级）。"""

from typing import Optional
from openai import AsyncOpenAI
from app.config import get_settings


def get_llm_client() -> Optional[AsyncOpenAI]:
    settings = get_settings()
    if not settings.llm_api_key.strip():
        return None
    return AsyncOpenAI(
        api_key=settings.llm_api_key.strip(),
        base_url=settings.llm_base_url.strip(),
        timeout=25.0,
    )


def get_vlm_client() -> Optional[AsyncOpenAI]:
    settings = get_settings()
    api_key = settings.vlm_api_key.strip()
    if not api_key:
        return None
    return AsyncOpenAI(
        api_key=api_key,
        base_url=settings.vlm_base_url.strip(),
        timeout=25.0,
    )
