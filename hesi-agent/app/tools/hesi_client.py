"""调用 hesi-api 内部业务工具的异步 HTTP 客户端。"""

from typing import Any, Optional
import httpx
from app.config import get_settings


class HesiInternalClient:
    """封装受 X-Internal-Secret 保护的 hesi-api 内部接口。"""

    def __init__(self) -> None:
        self.settings = get_settings()

    def _headers(self) -> dict[str, str]:
        return {
            "Content-Type": "application/json",
            "x-internal-secret": self.settings.agent_internal_secret,
        }

    def _base(self) -> str:
        return self.settings.hesi_api_base_url.rstrip("/")

    async def search_knowledge(
        self, query: str, system_tag: Optional[str] = None
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {"query": query}
        if system_tag:
            payload["systemTag"] = system_tag
        async with httpx.AsyncClient(timeout=8.0, trust_env=False) as client:
            resp = await client.post(
                f"{self._base()}/internal/ai/knowledge/search",
                headers=self._headers(),
                json=payload,
            )
            resp.raise_for_status()
            return resp.json()

    async def get_travel_standard(
        self, user_id: str, city: Optional[str] = None
    ) -> dict[str, Any]:
        params: dict[str, str] = {"userId": user_id}
        if city:
            params["city"] = city
        async with httpx.AsyncClient(timeout=8.0, trust_env=False) as client:
            resp = await client.get(
                f"{self._base()}/internal/ai/travel-standard",
                headers=self._headers(),
                params=params,
            )
            resp.raise_for_status()
            return resp.json()

    async def get_corp_hotels(
        self, city: str, max_price: Optional[float] = None
    ) -> dict[str, Any]:
        params: dict[str, Any] = {"city": city}
        if max_price is not None:
            params["maxPrice"] = str(max_price)
        async with httpx.AsyncClient(timeout=8.0, trust_env=False) as client:
            resp = await client.get(
                f"{self._base()}/internal/ai/corp-hotels",
                headers=self._headers(),
                params=params,
            )
            resp.raise_for_status()
            return resp.json()

    async def get_finance_summary(self, user_id: str) -> dict[str, Any]:
        async with httpx.AsyncClient(timeout=8.0, trust_env=False) as client:
            resp = await client.get(
                f"{self._base()}/internal/ai/finance-summary",
                headers=self._headers(),
                params={"userId": user_id},
            )
            resp.raise_for_status()
            return resp.json()


hesi_client = HesiInternalClient()
