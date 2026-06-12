# 行业公众号自动内容工作流

面向行业协会/企业公众号运营的本地内容工作台。项目把“找素材、筛素材、审核、生成公众号 HTML、导出成稿”串成一个可控流程，重点解决人工做周报时反复找资料、来源难追溯、排版不稳定、审核链路分散的问题。

![工作台首页](docs/screenshots/01-home.png)

## 这个项目解决什么

- 把公开信源、人工补充素材、会员/企业动态统一进入候选池。
- 对候选素材做栏目归类、风险提示、来源保留和人工审核。
- 使用 OpenAI-compatible 模型接口生成文章骨架、分段正文和质检结果。
- 内置公众号 HTML 模板和封面生成逻辑，最终由运营人员手工复制到公众号后台，避免自动误发。
- 本地保存任务记录、成稿文件和配置，适合交付到客户 Windows 电脑。

## 前端效果

| 周报流程 | 模板选择 |
| --- | --- |
| ![行业周报](docs/screenshots/02-weekly-start-v4.png) | ![模板选择](docs/screenshots/03-template.png) |

| 周报成稿 | 成稿文件 |
| --- | --- |
| ![周报成稿](docs/screenshots/04-weekly-draft-top.png) | ![成稿文件](docs/screenshots/05-outputs.png) |

## 核心流程

1. 在“系统配置”里填入模型 API Base、模型名和 API Key，可选配置 Tavily 搜索 Key。
2. 在“信息来源”维护固定网站、公众号公开渠道和人工录入来源。
3. 进入“行业周报”，采集公开信息或粘贴 URL 手动补充素材。
4. 运营人员筛选 8-20 条重点素材，进入“审核处理”确认高风险内容。
5. 在“模板选择”挑选公众号 HTML 样式并微调颜色。
6. 在“周报成稿”生成文章骨架、逐段生成/编辑正文、设置封面。
7. 在“成稿文件”预览和复制 HTML，由人工进入公众号后台发布。

## 技术实现

- 前端：React 19、Vite、TypeScript、lucide-react。
- 后端：Node.js 24、原生 `node:sqlite`、本地 HTTP 服务。
- 数据：SQLite 保存信源、候选素材、任务、模板、草稿和质检结果。
- AI：兼容 OpenAI `/chat/completions` 的模型调用，当前按 DeepSeek 兼容接口设计。
- 搜索：固定信源抓取 + 可选 Tavily 公开搜索补强。
- 安全：API Key 只落本机 `data/config.json`，接口不回显明文；系统不登录、不绕过、不自动发布公众号。

## 本地运行

要求 Node.js `>=24`。

```powershell
git clone https://github.com/Pete6pc/wind-content-workflow-portfolio.git
cd wind-content-workflow-portfolio
node src/server.js
```

打开：

```text
http://127.0.0.1:8773
```

如果需要修改前端源码：

```powershell
cd app/frontend
npm install
npm run build
cd ../..
node src/server.js
```

## 仓库结构

```text
src/                 Node 后端、数据库、采集、生成、质检和导出逻辑
app/frontend/        React/Vite 前端源码
app/web/             已构建前端，后端可直接托管
config/              无密钥默认配置和搜索关键词模板
scripts/             图文教程/交付文档构建脚本
docs/screenshots/    README 使用的前端截图
docs/                API 合同、安装 SOP、脱敏说明
```

## 脱敏口径

本仓库不包含真实 `data/`、`logs/`、`exports/`、SQLite 数据库、历史成稿、运行日志、模型 Key、搜索 Key 或微信公众平台凭据。详见 [docs/DESENSITIZATION.md](docs/DESENSITIZATION.md)。

## 面试讲解重点

- 产品力：不是单点写稿，而是“素材治理 + 审核 + 模板 + 成稿 + 人工发布”的完整运营工作台。
- 工程力：本地化部署、密钥不回显、失败兜底、任务记录、可追溯来源。
- 交付力：考虑客户电脑安装、升级保留数据、局域网访问、人工最终确认等真实交付细节。
