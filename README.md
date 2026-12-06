# 费控报销系统（前后端分离 + AI Agent 版）

本项目采用前后端分离与独立 AI 微服务架构，包含前端应用（`hesi-web`）、业务后端（`hesi-api`）与 AI Agent 微服务（`hesi-agent`）三部分，涵盖移动端核心五大模块（首页、报表、新建单据、订购、我的）、完整费控报销业务闭环及精智商旅 AI 助手能力。

## 一、 目录结构

```text
Travel-Management-System/
├── docker-compose.yml            # PostgreSQL 16 一键启动配置
├── README.md                     # 本启动指南
├── hesi-agent-ts/                # AI Agent 独立微服务（TypeScript + Pi SDK，推荐，默认端口 8010）
│   ├── .env.example              # 环境变量示例（与原版完全兼容）
│   ├── README.md                 # Pi SDK 版 Agent 服务说明
│   ├── package.json              # Node.js / Pi SDK 依赖与脚本
│   ├── src/                      # Fastify SSE 入口、Pi SDK Agent、4 个业务工具、领域协同与降级引擎
│   └── tests/                    # Vitest 单元测试
├── hesi-agent/                   # 原版 AI Agent 独立微服务（Python FastAPI + LangGraph，默认端口 8010）
│   ├── .env.example              # 环境变量示例（LLM/VLM、高德 API、内部鉴权密钥等）
│   ├── README.md                 # Agent 服务独立说明
│   ├── requirements.txt          # Python 依赖清单
│   ├── app/
│   │   ├── main.py               # FastAPI 入口与 /health 健康检查
│   │   ├── config.py             # 服务与模型配置加载
│   │   ├── schemas.py            # 请求与响应数据模型
│   │   ├── graph/                # LangGraph 工作流编排（builder.py、state.py）
│   │   │   └── nodes/            # 路由、归一化、RAG 问答、行程规划、单据预填与合成节点
│   │   ├── prompts/              # 系统提示词模板
│   │   └── tools/                # LLM/VLM 客户端、hesi-api 内部接口客户端及外部工具
│   └── tests/                    # 路由与行程规划自动化测试
├── hesi-api/                     # 后端独立服务（NestJS + TypeScript + Prisma + PostgreSQL 16，默认端口 3000）
│   ├── .env.example              # 环境变量示例（数据库连接串、JWT 密钥、Agent 服务地址与密钥、端口）
│   ├── prisma/
│   │   ├── schema.prisma         # PostgreSQL 业务表定义
│   │   ├── migrations/           # 标准 PostgreSQL 建表迁移 SQL
│   │   └── seed.ts               # 初始化演示账号、部门预算、单据、发票与差标/FAQ 数据
│   └── src/                      # 模块化业务代码（含 Agent 联动接口）
└── hesi-web/                     # 前端独立应用（React 19 + TypeScript + Vite + Tailwind + ECharts，默认端口 5173）
    ├── .env.example              # 前端接口地址环境变量示例
    └── src/                      # 移动端 H5 页面、AI 助手对话组件与状态管理
```

---

## 二、 准备 PostgreSQL 16 数据库

任选以下一种方式准备 PostgreSQL 16 数据库（库名默认为 `hesi_app`）：

1. **Docker 一键启动（推荐）**：
   在项目根目录执行：
   ```powershell
   docker compose up -d
   ```
2. **本机安装 PostgreSQL 16**：
   安装后创建空数据库 `hesi_app`，确认账号密码并修改 `hesi-api\.env` 中的 `DATABASE_URL`：
   ```env
   DATABASE_URL="postgresql://postgres:你的密码@localhost:5432/hesi_app?schema=public"
   ```
3. **云端/远程 PostgreSQL（如阿里云 RDS / Supabase / Neon）**：
   直接将 `hesi-api\.env` 中的 `DATABASE_URL` 替换为远程连接串即可。

---

## 三、 建表、初始化数据与启动服务

### 1. 初始化数据库表与演示数据（进入 `hesi-api`）

先参考 `hesi-api\.env.example` 创建并配置 `hesi-api\.env`（确认 `DATABASE_URL`、`AGENT_SERVICE_URL` 与 `AGENT_INTERNAL_SECRET`），然后初始化数据库：

```powershell
cd hesi-api
npm install
npx prisma migrate deploy
npm run prisma:seed
```

> 说明：如目标数据库环境无法使用 Prisma CLI，也可直接在 PostgreSQL 客户端中执行 `hesi-api\prisma\migrations\20261204000000_init\migration.sql` 完成建表，再运行 `npm run prisma:seed`。

### 2. 启动后端服务（端口 `3000`）

```powershell
cd hesi-api
npm run start:dev
```

- 后端 API 基地址：`http://localhost:3000/api`
- Swagger 接口文档：`http://localhost:3000/api/docs`

### 3. 启动 AI Agent 服务（新开一个终端，端口 `8010`）

#### 方式一：TypeScript + Pi SDK 版（`hesi-agent-ts`，推荐）

需要 Node.js >= 22，进入 `hesi-agent-ts` 目录安装依赖：

```powershell
cd hesi-agent-ts
npm install
```

复制 `hesi-agent-ts\.env.example` 为 `hesi-agent-ts\.env` 并按需配置（字段与下方原版完全一致），编译并启动：

```powershell
npm run build
npm run start:prod
# 或开发热重载：npm run dev
```

- 健康检查：`GET http://localhost:8010/health`（返回包含 `"runtime": "pi-sdk-ts"`）
- 单元测试：在 `hesi-agent-ts` 目录运行 `npm test`

#### 方式二：原 Python + LangGraph 版（`hesi-agent`，备用对照）

建议使用 Python 3.11（例如 Conda 环境 `hesi-agent`），进入 `hesi-agent` 目录安装依赖：

```powershell
conda activate hesi-agent
cd hesi-agent
pip install -r requirements.txt
```

复制 `hesi-agent\.env.example` 为 `hesi-agent\.env` 并按需配置：
- `HESI_API_BASE_URL`：后端内部接口地址，需与后端端口一致（默认后端为 `3000` 时应设为 `http://localhost:3000/api`）
- `AGENT_INTERNAL_SECRET`：内部鉴权密钥，须与 `hesi-api\.env` 中的 `AGENT_INTERNAL_SECRET` 保持一致
- `LLM_API_KEY` / `LLM_BASE_URL` / `LLM_MODEL`：主对话大模型（支持任何 OpenAI 兼容接口，如 DeepSeek、阿里云百炼 Qwen 等）
- `VLM_API_KEY` / `VLM_BASE_URL` / `VLM_MODEL`：可选，用于解析用户上传的报错截图与票据
- `AMAP_API_KEY`：可选，高德 Web 服务 Key（用于实时天气与地理查询）

> 说明：未配置 `LLM_API_KEY` 时，服务仍可通过确定性规则路由与本地检索正常返回真实差标、协议酒店、FAQ 和预填单据卡片，方便随时调试联调。

启动服务与验证：

```powershell
python -m uvicorn app.main:app --host 0.0.0.0 --port 8010
# 若未手动激活 Conda 环境，也可直接运行：
# conda run -n hesi-agent python -m uvicorn app.main:app --host 0.0.0.0 --port 8010
```

- 健康检查：`GET http://localhost:8010/health`
- 自动化测试：在 `hesi-agent` 目录运行 `pytest`

### 4. 启动前端应用（新开一个终端，端口 `5173`）

```powershell
cd hesi-web
npm install
npm run dev
```

- 浏览器访问：`http://localhost:5173`
- 电脑端打开会自动居中呈现 `414px` 手机视口视图；手机浏览器或开发者工具移动模式下自动全屏显示。

