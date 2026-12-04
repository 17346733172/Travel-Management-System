"""FastAPI 入口：暴露 /health 与 /agent/chat (SSE 流式)。"""

import asyncio
import json
from typing import AsyncGenerator
from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import StreamingResponse
from app.config import get_settings
from app.graph.builder import travel_agent_graph
from app.schemas import AgentChatRequest

app = FastAPI(title="精智商旅 AI Agent 服务", version="1.0.0")


def _sse_pack(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


@app.get("/health")
async def health():
    settings = get_settings()
    return {
        "status": "ok",
        "service": "hesi-agent",
        "port": settings.port,
        "llm_configured": bool(settings.llm_api_key.strip()),
        "vlm_configured": bool(settings.vlm_api_key.strip()),
        "amap_configured": bool(settings.amap_api_key.strip()),
    }


@app.post("/agent/chat")
async def agent_chat(
    req: AgentChatRequest,
    x_agent_secret: str = Header(default=""),
):
    settings = get_settings()
    if x_agent_secret != settings.agent_internal_secret:
        raise HTTPException(status_code=401, detail="Invalid internal agent secret")

    async def event_stream() -> AsyncGenerator[str, None]:
        status_queue: asyncio.Queue = asyncio.Queue()

        initial_state = {
            "conversation_id": req.conversation_id or "",
            "raw_message": req.message,
            "images": req.images,
            "history": [m.model_dump() for m in req.history],
            "user_context": req.user_context,
            "status_queue": status_queue,
        }

        graph_task = asyncio.create_task(travel_agent_graph.ainvoke(initial_state))

        try:
            while not graph_task.done() or not status_queue.empty():
                try:
                    status_item = await asyncio.wait_for(status_queue.get(), timeout=0.15)
                    yield _sse_pack("status", status_item)
                except asyncio.TimeoutError:
                    continue

            final_state = await graph_task
            final_text: str = final_state.get("final_text") or ""
            cards = final_state.get("cards") or []
            citations = final_state.get("citations") or []

            # 分片流式输出正文
            chunk_size = 14
            for i in range(0, len(final_text), chunk_size):
                yield _sse_pack("token", {"delta": final_text[i : i + chunk_size]})
                await asyncio.sleep(0.015)

            for card in cards:
                yield _sse_pack("card", card)

            if citations:
                yield _sse_pack("citation", {"items": citations})

            yield _sse_pack(
                "done",
                {
                    "conversation_id": req.conversation_id,
                    "used_llm": bool(final_state.get("used_llm", False)),
                    "intents": final_state.get("route").intents if final_state.get("route") else [],
                    "full_text": final_text,
                },
            )
        except Exception as exc:
            err_msg = f"Agent 处理失败：{exc}"
            yield _sse_pack("token", {"delta": err_msg})
            yield _sse_pack("done", {"error": str(exc), "full_text": err_msg})

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


if __name__ == "__main__":
    import uvicorn

    cfg = get_settings()
    uvicorn.run("app.main:app", host="0.0.0.0", port=cfg.port, reload=False)
