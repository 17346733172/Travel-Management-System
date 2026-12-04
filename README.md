# 合思费控报销系统（前后端分离版）

本项目采用严格的前后端分离架构，1:1 复刻合思 App 移动端核心五大模块（首页、报表、新建单据、订购、我的）及完整费控报销业务闭环。

## 一、 目录结构

```text
D:\合思1
├── docker-compose.yml        # PostgreSQL 16 一键启动配置
├── README.md                 # 本启动指南
├── hesi-api/                 # 后端独立服务（NestJS + TypeScript + Prisma + PostgreSQL 16，默认端口 3000）
│   ├── .env                  # 环境变量（数据库连接串、JWT 密钥、端口）
│   ├── prisma/
│   │   ├── schema.prisma     # 8 张 PostgreSQL 业务表定义
│   │   ├── migrations/       # 标准 PostgreSQL 建表迁移 SQL
│   │   └── seed.ts           # 初始化演示账号、部门预算、单据与发票数据
│   └── src/                  # 模块化业务代码
└── hesi-web/                 # 前端独立应用（React 19 + TypeScript + Vite + Tailwind + ECharts，默认端口 5173）
    ├── .env.example          # 前端接口地址环境变量示例
    └── src/                  # 移动端 H5 页面、组件与状态管理
```

---

## 二、 准备 PostgreSQL 16 数据库

任选以下一种方式准备 PostgreSQL 16 数据库（库名默认为 `hesi_app`）：

1. **Docker 一键启动（推荐）**：
   ```powershell
   cd D:\合思1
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

```powershell
cd D:\合思1\hesi-api
npm install
npx prisma migrate deploy
npm run prisma:seed
```

> 说明：如目标数据库环境无法使用 Prisma CLI，也可直接在 PostgreSQL 客户端中执行 `D:\合思1\hesi-api\prisma\migrations\20261204000000_init\migration.sql` 完成建表，再运行 `npm run prisma:seed`。

### 2. 启动后端服务（端口 `3000`）

```powershell
cd D:\合思1\hesi-api
npm run start:dev
```

- 后端 API 基地址：`http://localhost:3000/api`
- Swagger 接口文档：`http://localhost:3000/api/docs`

### 3. 启动前端应用（新开一个终端，端口 `5173`）

```powershell
cd D:\合思1\hesi-web
npm install
npm run dev
```

- 浏览器访问：`http://localhost:5173`
- 电脑端打开会自动居中呈现 `414px` 手机视口视图；手机浏览器或开发者工具移动模式下自动全屏显示。

---

## 四、 默认演示账号（密码统一为 `123456`）

| 用户名 | 姓名 | 部门 | 角色 | 可体验能力 |
| :--- | :--- | :--- | :--- | :--- |
| `liujinyong` | 刘金镛 | 土溪 | 员工 (`EMPLOYEE`) | 发起 7 种单据、扫码/手录发票、校验税号、随手记转报销、查看报表 |
| `manager` | 张明 | 土溪 | 部门主管 (`MANAGER`) | 审批「待我审批」中的单据（同意/驳回）、查看部门预算与个人报表 |
| `finance` | 王芳 | 财务部 | 财务 (`FINANCE`) | 财务复核、「待我支付」确认打款、打印标记、导出报销台账 CSV |

> 提示：登录页支持一键填入演示账号；登录后桌面端顶部提示条也支持一键无感切换角色，方便单人体验完整报销审批打款闭环。
