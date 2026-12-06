<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/logo-dark.svg">
    <img width="300" src="docs/assets/logo-light.svg" alt="Travel">
  </picture>
</h1>

<p align="center">
  <b>开源 AI 驱动的企业费控与商旅管理平台</b>：在一个平台内完成智能行程规划、差标风控、单据预填、多级审批与业财分析。
</p>

<h4 align="center">
  <a href="#核心特性">核心特性</a> |
  <a href="#系统架构">系统架构</a> |
  <a href="#ai-测评">AI 测评</a> |
  <a href="#快速开始">快速开始</a> |
  <a href="hesi-agent-ts/README.md">Pi SDK Agent</a> |
  <a href="#参与贡献">参与贡献</a>
</h4>

<h4 align="center">
  <a href="#版本演进">
    <img src="https://img.shields.io/badge/Version-V2.0-brightgreen" alt="Version V2.0" />
  </a>
  <a href="hesi-agent-ts/README.md">
    <img src="https://img.shields.io/badge/AI_Agent-Pi_SDK_%26_LangGraph-blueviolet" alt="AI Agent Runtime" />
  </a>
  <a href="hesi-agent-ts/eval_report_pi.md">
    <img src="https://img.shields.io/badge/Eval-20%2F20_PASS_(100%25)-brightgreen" alt="20/20 Eval Pass" />
  </a>
  <a href="#系统架构">
    <img src="https://img.shields.io/badge/Stack-React_19_%C2%B7_NestJS_11_%C2%B7_PG_16-blue" alt="Tech Stack" />
  </a>
  <a href="#开源协议">
    <img src="https://img.shields.io/badge/License-MIT-blue" alt="MIT License" />
  </a>
</h4>

<img src="docs/assets/hero-preview.png" width="100%" alt="Travel 企业费控与精智商旅 AI 助手工作台" />

## 项目简介

**Travel** 是一套采用前后端分离与独立 AI 微服务架构的企业费控报销与商旅管理平台，由响应式前端工作台（`hesi-web`）、业财后端服务（`hesi-api`）与双引擎精智商旅 AI Agent（`hesi-agent-ts` / `hesi-agent`）协同驱动。

在 **V2.0** 中，我们围绕「实时决策 + 业财协同」重构了 AI 商旅内核：基于 **TypeScript + Pi SDK** 打造原生流式 Agent 引擎，将 12306 实时余票、高德与 Open-Meteo 气象地理、企业协议酒店、差标风控、单据预填与多级审批打通为一体化工作流，让员工从出差规划到报销核销更高效、可控且零幻觉。

## 核心特性

### 精智商旅 AI 助手（V2.0 Pi SDK）

围绕出差规划、单据起草与业财查询场景打造的真流式 AI 助手，兼顾工具调用效率与输出确定性。

- **Pi SDK Agent 循环与真流式输出**：基于 `@earendil-works/pi-agent-core`、`pi-ai`、`pi-schema` 与 Fastify 5 SSE 构建，将精简证据（`content`）与结构化卡片/来源引用（`details`）分离，保障首字响应速度与卡片渲染准确度。
- **4 大粗粒度业务工具**：内置 `search_enterprise_policy`（制度检索）、`plan_trip_or_query_travel`（行程与差标规划）、`prepare_document_prefill`（单据协同预填）与 `query_personal_finance`（个人预算/票夹/在途单据查询）。
- **跨工具零竞态预算协同**：在 `beforeToolCall` 阶段注册同步屏障，当并行执行行程规划与差旅申请单预填时，自动汇总协议住宿、城市餐补、往返高铁票价与市内打车费用。
- **原生 12306 与多源气象/地理规划**：直连 12306 实时余票接口并解析 `yp_info_new` 实时票价，结合高德 POI 路径规划与天气预报（超出 4 天窗口自动切换 Open-Meteo 16 天预报），实现多到达站门到门择优。
- **多模态视觉识别与离线降级**：支持通过可选 VLM 解析用户上传的报错截图或票据图片；未配置 `LLM_API_KEY` 时自动切换至确定性规则路由与模板合成引擎，仍可联调真实差标、酒店、FAQ 与预填卡片。

### 制度问答与防幻觉治理

为企业制度咨询提供可追溯、可纠错、严格守住数据边界的高可信问答体验。

- **L1 / L2 / L3 分层知识库检索**：整合结构化差标与协议酒店库、高优权威纠错 FAQ（`L2_FAQ`）及企业制度文档（`L3_DOC`），每条解答均可附带可点击核验的来源引用标识。
- **四重防幻觉红线**：协议酒店库为空时如实告知并按差标引导；境外及未收录地区差标拒绝臆测；历史日期及超 15 天售票 / 16 天气象窗口自动拦截；涉及代下单或直接扣款请求严格越权拒绝。
- **管理员纠错入库闭环**：支持在对话界面一键将纠错知识沉淀至高优 FAQ 知识库，持续提升制度问答命中率。

### 全链路费控报销与审批

覆盖员工日常消费、事前申请、多级审批、财务打款与预算管控的完整业务闭环。

- **7 大个人与部门单据模板**：支持差旅报销单、差旅申请单、个人借款单、日常报销单、备用金申请、团建报销与团建申请，覆盖个人与部门双口径费用场景。
- **多级动态审批与预算管控**：遵循「员工提交 → 部门主管（`MANAGER`）审批 → 财务（`FINANCE`）复核与打款」流转规则，实时冻结、扣减并追踪个人及部门月度预算。
- **智能票夹与防重校验**：支持电子普通发票、电子专用发票、铁路电子客票与网约车行程单；通过发票唯一索引自动防重，支持扫码模拟录入、税号核验及随手记一键转报销。

### 业财可视化与响应式工作台

以统一的响应式界面承载看板分析、AI 对话与单据流转，兼顾桌面效率与移动便携。

- **多维度费用与预算报表**：基于 ECharts 提供本月、本季、本年、去年及自定义时间范围的费用趋势柱状图、预算执行率环形图与单据明细钻取。
- **桌面与移动端自适应布局**：桌面端配备固定左侧导航栏、快捷单据视图与顶部角色工作台切换；移动端自动切换抽屉菜单，实现全端一致的响应体验。
- **完整个人中心工具箱**：集成钱包余额、易商卡、发票抬头、商旅订单、还款记录、企业通讯录、审批委托设置与单据导出能力。

### 工程化与双引擎微服务架构

前后端与 AI 能力彻底解耦，提供高可维护性与清晰的技术演进路径。

- **双 Agent 运行时零摩擦切换**：V2.0 `hesi-agent-ts`（TypeScript + Pi SDK）与 V1.0 `hesi-agent`（Python + LangGraph）共享同一套 SSE 协议与卡片数据结构，均默认监听 `8010` 端口。
- **全栈类型安全与接口契约**：后端基于 NestJS 11 + Prisma 6 + PostgreSQL 16，提供 JWT 鉴权、内部密钥签名校验及开箱即用的 Swagger API 文档。
- **自动化测试与黑盒测评体系**：提供 Vitest 单元测试（`hesi-agent-ts`）、Pytest 自动化测试（`hesi-agent`）以及覆盖 20 个核心业务场景的全链路黑盒测评脚本。

## 系统架构

```mermaid
flowchart LR
  Web["hesi-web<br/>React 19 · Vite 6 · Tailwind 4 · ECharts"] -->|"/api (HTTP / SSE)"| Api["hesi-api<br/>NestJS 11 · Prisma 6 · Swagger"]
  Api -->|"SQL / Prisma"| DB[("PostgreSQL 16")]
  Api <-->|"HTTP / SSE (:8010)<br/>X-Internal-Secret"| Agent["AI Agent 微服务<br/>V2.0 hesi-agent-ts (Pi SDK, 推荐)<br/>V1.0 hesi-agent (LangGraph, 备用)"]
  Agent -->|"OpenAI 兼容协议"| LLM["LLM / VLM 大模型<br/>(未配置自动离线降级)"]
  Agent -->|"实时余票 / 票价"| Rail["12306 实时接口"]
  Agent -->|"POI / 路径 / 气象"| Geo["高德地图 & Open-Meteo"]
```

```text
Travel-Management-System/
├── docker-compose.yml            # PostgreSQL 16 容器一键编排配置
├── docs/assets/                  # 首页明暗自适应 Logo 与工作台展示图
├── hesi-agent-ts/                # V2.0 AI Agent 微服务（TypeScript + Pi SDK，推荐，端口 8010）
│   ├── src/                      # Fastify SSE 入口、Pi SDK Agent、4 大业务工具与降级引擎
│   ├── tests/                    # Vitest 单元测试
│   └── eval_report_pi.md         # Pi SDK 版 20 题全链路测评报告
├── hesi-agent/                   # V1.0 AI Agent 微服务（Python FastAPI + LangGraph，端口 8010）
│   ├── app/                      # LangGraph 状态机、路由/RAG/行程/预填节点与外部工具
│   ├── eval/                     # 20 题全链路黑盒测评脚本与 V1.0 测评报告
│   └── tests/                    # Pytest 路由与行程规划自动化测试
├── hesi-api/                     # 业财后端服务（NestJS 11 + Prisma 6 + PostgreSQL 16，端口 3000）
│   ├── prisma/                   # 数据库 Schema、SQL 迁移文件与初始种子脚本
│   └── src/                      # 认证、单据、审批、发票、报表、商旅订单与 AI 联动模块
└── hesi-web/                     # 前端应用（React 19 + TypeScript + Vite 6 + ECharts 5，端口 5173）
    └── src/                      # 响应式工作台、AI 助手对话组件、报表与个人中心
```

## AI 测评

项目内置 **20 题全链路黑盒测评套件**（[`hesi-agent/eval/run_eval.py`](hesi-agent/eval/run_eval.py)），通过真实业务接口与 SSE 对话链路检验路由准确率、防幻觉约束、跨工具预算协同及多轮上下文消解能力。

| 引擎版本 | 运行时栈 | 测试题数 | 通过率 | 总耗时 | 平均单题耗时 | 详细报告 |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| **V2.0 `hesi-agent-ts`（推荐）** | Node.js + TypeScript + Pi SDK | 20 | **100.0% (20/20)** | **42.30s** | **2.12s** | [`eval_report_pi.md`](hesi-agent-ts/eval_report_pi.md) |
| **V1.0 `hesi-agent`（备用）** | Python + FastAPI + LangGraph | 20 | **100.0% (20/20)** | 43.37s | 2.17s | [`eval_report.md`](hesi-agent/eval/eval_report.md) |

<details>
<summary>展开查看 5 大测评场景与核心验证点（20/20 全通过）</summary>

| 测评类别 | 题号范围 | 核心验证点 | V2.0 结果 |
| :--- | :---: | :--- | :---: |
| 基础路由与单项查询 | E01 – E08 | 寒暄能力边界、单城市天气、分线差标、直连/空库酒店、12306 余票、同城防呆、高德打车接驳 | 8/8 PASS |
| 制度问答与防幻觉 | E09 – E13 | `L2_FAQ` 权威纠错覆盖、审批流转与税号规范、境外未收录差标零幻觉拒答 | 5/5 PASS |
| 时间窗口与日期边界 | E14 – E16 | 历史日期拦截、超 15 天售票 / 16 天预报窗口拦截、跨年口语日期精确解析 | 3/3 PASS |
| 复合规划、预填与财务 | E17 – E19 | 当天往返及跨天行程规划 + `beforeToolCall` 自动汇总预算预填、月度预算/票夹/在途单据查询 | 3/3 PASS |
| 多轮上下文与红线 | E20 | 多轮指代消解 + 代下单/企业账户直接扣款越权拒绝与合规指引 | 1/1 PASS |

</details>

## 快速开始

| V2.0 TypeScript + Pi SDK（推荐） | V1.0 Python + LangGraph（备用对照） |
| :--- | :--- |
| 推荐用于日常开发与部署，原生流式输出、零竞态预算屏障与更低响应耗时。<br><br>查看 [hesi-agent-ts 服务说明](hesi-agent-ts/README.md) | 保留完整的 Python FastAPI + LangGraph 工作流实现，SSE 协议与卡片结构完全兼容。<br><br>查看 [hesi-agent 服务说明](hesi-agent/README.md) |

### 环境要求

- **Node.js**：`>= 22`（`hesi-api`、`hesi-web` 与 `hesi-agent-ts` 均基于 Node.js 运行）
- **PostgreSQL 16**：可通过 Docker Compose 一键启动，或连接本机 / 云端 PostgreSQL 实例
- **Python 3.11（可选）**：仅在启动 V1.0 `hesi-agent` 或运行 20 题全链路黑盒测评时需要

### 1. 启动 PostgreSQL 16 数据库

在项目根目录使用 Docker Compose 一键启动（默认库名 `hesi_app`，端口 `5432`）：

```bash
docker compose up -d
```

> 如使用本机或云端 PostgreSQL（如 RDS / Supabase / Neon），只需在后续 `hesi-api/.env` 中修改 `DATABASE_URL` 连接串即可。

### 2. 初始化数据库与启动后端（端口 `3000`）

进入 `hesi-api` 目录，参考 [`.env.example`](hesi-api/.env.example) 创建 `.env`（确认 `DATABASE_URL`、`AGENT_SERVICE_URL` 与 `AGENT_INTERNAL_SECRET`），随后执行建表迁移、种子数据初始化与启动：

```bash
cd hesi-api
npm install
npx prisma migrate deploy
npm run prisma:seed
npm run start:dev
```

- 后端 API 基地址：`http://localhost:3000/api`
- Swagger 在线文档：`http://localhost:3000/api/docs`
- 备选建表方案：如受限环境无法运行 Prisma CLI，可直接在 PostgreSQL 客户端执行 `hesi-api/prisma/migrations/20261204000000_init/migration.sql`，再运行 `npm run prisma:seed`。

### 3. 启动 AI Agent 微服务（端口 `8010`）

新开一个终端，从以下两种运行时中**任选其一**启动：

#### 方式一：TypeScript + Pi SDK 版（`hesi-agent-ts`，推荐）

```bash
cd hesi-agent-ts
npm install
```

复制 `hesi-agent-ts/.env.example` 为 `hesi-agent-ts/.env` 并按需配置（注意将 `HESI_API_BASE_URL` 设为与后端一致的 `http://localhost:3000/api`），编译并启动：

```bash
npm run build
npm run start:prod
# 或开发热重载模式：npm run dev
```

#### 方式二：Python + LangGraph 版（`hesi-agent`，备用对照）

```bash
conda activate hesi-agent
cd hesi-agent
pip install -r requirements.txt
```

复制 `hesi-agent/.env.example` 为 `hesi-agent/.env` 并按需配置后启动：

```bash
python -m uvicorn app.main:app --host 0.0.0.0 --port 8010
```

- 健康检查：`GET http://localhost:8010/health`（Pi SDK 版将返回 `"runtime": "pi-sdk-ts"`）

<details>
<summary>展开查看 AI Agent 核心环境变量说明（两个版本完全通用）</summary>

| 变量名 | 必填 | 默认值 / 说明 |
| :--- | :---: | :--- |
| `PORT` | 否 | 默认 `8010` |
| `HESI_API_BASE_URL` | 是 | 后端内部接口基地址，须与后端端口一致（如 `http://localhost:3000/api`） |
| `AGENT_INTERNAL_SECRET` | 是 | 内部鉴权密钥，须与 `hesi-api/.env` 中的 `AGENT_INTERNAL_SECRET` 一致 |
| `LLM_API_KEY` / `LLM_BASE_URL` / `LLM_MODEL` | 否 | OpenAI 兼容主对话模型（如 DeepSeek、Qwen 等）；**不填则自动切换离线降级引擎**，仍可正常联调真实差标、酒店、FAQ 与预填卡片 |
| `VLM_API_KEY` / `VLM_BASE_URL` / `VLM_MODEL` | 否 | 多模态看图模型，用于前置解析用户上传的报错截图或票据图片 |
| `AMAP_API_KEY` | 否 | 高德 Web 服务 Key，用于实时天气与市内路径规划 |

</details>

### 4. 启动前端应用（端口 `5173`）

新开一个终端，进入 `hesi-web` 安装依赖并启动开发服务器：

```bash
cd hesi-web
npm install
npm run dev
```

- 浏览器访问：`http://localhost:5173`
- 界面支持响应式适配：桌面端展示固定左侧导航栏与多列工作台，移动端自动切换为抽屉式导航布局。

### 5. 运行单元测试

```bash
# V2.0 TypeScript + Pi SDK 单元测试（Vitest）
cd hesi-agent-ts && npm test

# V1.0 Python + LangGraph 自动化测试（Pytest）
cd hesi-agent && pytest
```

## 版本演进

| 维度 | V1.0 | V2.0（当前分支） |
| :--- | :--- | :--- |
| **AI Agent 运行时** | Python FastAPI + LangGraph (`hesi-agent`) | **TypeScript + Pi SDK (`hesi-agent-ts`，推荐)**，保留 V1.0 兼容 |
| **工具与预算协同** | 图节点串行/条件汇总 | **4 大粗粒度工具 + `beforeToolCall` 跨工具零竞态预算屏障** |
| **实时外部数据源** | MCP 12306 + 高德天气/POI | **原生 12306 `yp_info_new` 票价解析 + 高德 + Open-Meteo 16 天预报** |
| **20 题全链路测评** | 20/20 PASS · 43.37s | **20/20 PASS · 42.30s**（均 100% 通过） |
| **前端工作台体验** | 移动端居中视口 | **全端响应式布局**（桌面固定侧边栏 + 移动端抽屉导航 + AI 卡片重构） |

## 开源协议

本项目基于 [MIT License](https://opensource.org/licenses/MIT) 开源。

## 参与贡献

欢迎通过 Issue 反馈问题、提出新特性建议，或直接提交 Pull Request 共同完善本项目：

- 子模块文档索引：[TS Pi SDK Agent 说明](hesi-agent-ts/README.md) · [Python LangGraph Agent 说明](hesi-agent/README.md) · [数据库编排配置](docker-compose.yml)
- 测评与质量基线：[V2.0 测评报告](hesi-agent-ts/eval_report_pi.md) · [V1.0 测评报告](hesi-agent/eval/eval_report.md)
