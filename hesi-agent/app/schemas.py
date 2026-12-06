"""请求、响应与内部结构化数据模型。"""

from typing import Any, Literal, Optional
from pydantic import BaseModel, Field


class HistoryMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class UserContext(BaseModel):
    user_id: str
    username: str = ""
    name: str = ""
    department: str = ""
    title: str = ""
    role: str = "EMPLOYEE"
    base_city: str = "上海"
    current_time: str = ""


class AgentChatRequest(BaseModel):
    conversation_id: Optional[str] = None
    message: str
    images: list[str] = Field(default_factory=list)
    history: list[HistoryMessage] = Field(default_factory=list)
    user_context: UserContext


class VisionExtractResult(BaseModel):
    has_image: bool = False
    system: str = "未知"
    page_title: str = ""
    error_msg: str = ""
    readonly_fields: list[str] = Field(default_factory=list)
    summary: str = ""
    vision_available: bool = True


IntentType = Literal["policy_qa", "trip_plan", "prefill_form", "finance_query", "chitchat"]
TripNeedType = Literal["weather", "standard", "hotel", "train", "transit"]


class RouteDecision(BaseModel):
    intents: list[IntentType] = Field(default_factory=lambda: ["policy_qa"])
    trip_needs: list[TripNeedType] = Field(default_factory=list)
    rewritten_query: str = ""
    system_tag: Optional[str] = None
    from_city: str = ""
    dest_city: str = ""
    transit_origin: str = ""
    dest_address: str = ""
    start_date: str = ""
    end_date: str = ""
    is_round_trip: Optional[bool] = None
    reason: str = ""
    amount: str = ""
    template_type: str = "TRAVEL_REQUEST"
    is_admin_correction: bool = False


class CitationItem(BaseModel):
    id: str
    source: Literal["L2_FAQ", "L3_DOC"]
    title: str
    system_tag: str = "通用"
    source_url: Optional[str] = None
    score: float = 0.0


class CardItem(BaseModel):
    card_type: Literal["trip_plan", "weather", "prefill_document", "finance_summary"]
    title: str
    data: dict[str, Any]
