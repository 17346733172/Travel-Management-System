# 精智商旅 AI Agent 服务（hesi-agent-ts / Pi SDK 版）

基于 Node.js + TypeScript（ESM）+ **Pi SDK**（`@earendil-works/pi-agent-core` + `@earendil-works/pi-ai` + `@earendil-works/pi-schema`）构建的独立 AI Agent 微服务，默认运行在 `http://localhost:8010`，与 `hesi-api` / `hesi-web` 保持完全兼容的 SSE 协议与卡片数据结构。

## 1. 架构特性

- **Pi SDK Agent 循环**：内置 4 个粗粒度业务工具（`search_enterprise_policy`、`plan_trip_or_query_travel`、`prepare_document_prefill`、`query_personal_finance`），通过 `content`（精简证据）与 `details`（结构化卡片/引用）分离，兼顾真流式输出与防幻觉。
- **跨工具零竞态预算协同**：在 `beforeToolCall` 阶段注册同步屏障，并行规划行程与预填差旅申请单时自动汇总住宿、餐补、往返高铁与市内打车费用。
- **原生 12306 与高德接入**：直接请求 12306 官方余票接口并解析 `yp_info_new` 实时票价，结合高德气象/POI 路径规划（超 4 天自动切换 Open-Meteo 16 天预报）完成多到达站门到门择优。
- **离线降级保留**：未配置 `LLM_API_KEY` 时自动切换至确定性规则路由与模板合成引擎，仍可联调真实差标、酒店、FAQ 与预填卡片。

## 2. 环境准备与启动（Node.js >= 22）

```powershell
cd D:\HS\hesi-agent-ts
npm install
```

复制 `.env.example` 为 `.env` 并按需配置（与原 `hesi-agent/.env` 环境变量完全一致）：
- `PORT`：默认 `8010`
- `HESI_API_BASE_URL`：业务后端接口基地址（如 `http://localhost:3001/api`）
- `AGENT_INTERNAL_SECRET`：内部鉴权密钥（须与 `hesi-api/.env` 一致）
- `LLM_API_KEY` / `LLM_BASE_URL` / `LLM_MODEL`：OpenAI 兼容大模型配置（如 DeepSeek、阿里云百炼 Qwen）
- `VLM_API_KEY` / `VLM_BASE_URL` / `VLM_MODEL`：可选，用于前置识别报错截图
- `AMAP_API_KEY`：可选，高德 Web 服务 Key

编译与启动：

```powershell
npm run build
npm run start:prod
# 或开发模式：npm run dev
```

健康检查：`GET http://localhost:8010/health`

## 3. 测试与全链路测评

```powershell
# 运行 Vitest 单元测试
npm test

# 运行 20 题全链路黑盒测评（需先启动 hesi-api 与本服务）
conda run -n hesi-agent python -c "import sys, asyncio; from pathlib import Path; sys.path.insert(0, r'D:\HS\hesi-agent\eval'); import run_eval; run_eval.DEFAULT_REPORT = Path(r'D:\HS\hesi-agent-ts\eval_report_pi.md'); run_eval.DEFAULT_RESULTS = Path(r'D:\HS\hesi-agent-ts\eval_results_pi.json'); sys.argv = ['run_eval.py', '--api-base', 'http://localhost:3001/api', '--agent-base', 'http://localhost:8010']; asyncio.run(run_eval.main())"
```
