# 精智商旅 AI Agent 服务（hesi-agent）

独立于 `hesi-web`（前端）和 `hesi-api`（业务后端）的 Python FastAPI + LangGraph Agent 微服务，默认运行在 `http://localhost:8010`。

## 1. 环境准备（Conda Python 3.11）

```powershell
conda activate hesi-agent
cd hesi-agent
pip install -r requirements.txt
```

## 2. 配置大模型与外部工具 Key

复制 `.env.example` 为 `.env` 并编辑 `hesi-agent/.env`：
- `LLM_API_KEY` / `LLM_BASE_URL` / `LLM_MODEL`：支持任何 OpenAI 兼容接口（如 DeepSeek、阿里云百炼 Qwen 等）
- `VLM_API_KEY` / `VLM_BASE_URL` / `VLM_MODEL`：可选，用于解析用户上传的报错截图
- `AMAP_API_KEY`：可选，高德 Web 服务 Key（用于实时天气与地理查询）

> 未配置 `LLM_API_KEY` 时，服务仍可通过确定性规则路由与本地检索正常返回真实差标、协议酒店、FAQ 和预填单据卡片，方便随时调试联调。

## 3. 启动服务

```powershell
conda run -n hesi-agent python -m uvicorn app.main:app --host 0.0.0.0 --port 8010
```

健康检查：`GET http://localhost:8010/health`
