# 风能装备公众号工作流 V3 前端开发与 API 契约

本文档交给前端 AI 或前端工程师使用。前端只负责界面、交互和 mock 数据，不负责真实采集、AI 调用、文件导出、API Key 保存和后端逻辑。

## 1. 项目定位

项目名称：风能装备公众号 AI 工作流 V3

目标用户：某行业协会内容运营部、公众号运营负责人、内容审核负责人。

系统用途：

- 管理公众号公开信源。
- 采集风能装备、风电后市场、会员单位、政策标准、招投标、技术报告等候选素材。
- 人工筛选和确认素材。
- 调用 AI 生成公众号周报或栏目稿。
- 生成微信公众号可复制 HTML 源码。
- 输出到本机桌面时，每篇文章只保存 1 个 HTML 成稿文件；源码、审核清单、来源清单在系统页面和数据库中查看，不再生成桌面中间文件。

必须坚持：

- 不自动登录微信公众号。
- 不自动发布公众号。
- 不保存公众号密码、验证码、AppSecret。
- 不绕过网站登录、验证码或访问控制。
- 会员单位动态必须支持人工确认。
- 政策、标准、认证、项目、招投标类内容必须保留来源链接。
- AI 失败时必须展示失败原因，不能假装成功。

## 2. 技术边界

推荐前端技术栈：

- React
- TypeScript
- Vite
- CSS Modules、Tailwind 或普通 CSS 均可

前端交付要求：

- 所有后端请求必须集中在 `src/api/client.ts`。
- 页面组件不得直接写 `fetch("/api/...")`。
- 可以使用 mock 数据，但 mock 数据也必须通过 `src/api/client.ts` 暴露。
- 不要写真实后端逻辑。
- 不要接真实 API Key。
- 不要写爬虫、Playwright、Firecrawl、DeepSeek 调用逻辑。
- 不要自己发明接口路径，必须按本文档接口调用。

建议目录：

```text
package.json
index.html
src/
  main.tsx
  App.tsx
  api/
    client.ts
    types.ts
    mock.ts
  components/
  pages/
    Overview.tsx
    SourceCenter.tsx
    Weekly.tsx
    MemberUpdates.tsx
    Policies.tsx
    Projects.tsx
    Reports.tsx
    Tasks.tsx
    Outputs.tsx
    Settings.tsx
  styles/
README.md
```

## 3. 设计风格

参考方向：ChatGPT 官网和 ChatGPT 控制台。

关键词：

- 简洁
- 克制
- 专业
- 清晰
- 现代
- 高效

避免：

- 营销式大首屏
- 花哨渐变背景
- 大量装饰卡片
- 复杂动画
- 看起来像通用后台模板
- 把所有功能塞到一个页面

布局建议：

- 左侧固定菜单，右侧主工作区。
- 顶部显示当前栏目、主要操作按钮、任务状态。
- 中间为表格、列表、筛选器、候选卡片。
- 右侧可选详情抽屉，用于查看素材正文、来源、审核状态。

所有等待型按钮都必须有：

- idle：可点击
- loading：显示 spinner 或进度提示，按钮禁用
- success：当前区域显示结果摘要
- error：当前区域显示失败原因和可重试按钮

## 4. 页面结构

### 4.1 总览

路径：`/`

用途：展示系统状态和当天工作概览。

组件：

- 系统健康卡片
- 今日任务状态
- 候选素材统计
- 信源健康摘要
- 最近生成文章
- 快捷入口

按钮：

- 刷新状态
- 进入信源中心
- 进入行业周报
- 打开桌面输出文件夹

API：

- `GET /api/health`
- `GET /api/dashboard`
- `POST /api/output/open-folder`

### 4.2 信源中心

路径：`/sources`

用途：管理公开信源、采集方式、健康状态。

组件：

- 信源列表
- 信源分类筛选
- 健康状态筛选
- 新增/编辑信源弹窗
- 单个信源检测结果

字段：

- 信源名称
- URL
- 信源类型
- 默认栏目
- 采集方式
- 风险等级
- 是否启用
- 上次检测时间
- 上次检测结果

按钮：

- 新增信源
- 编辑信源
- 启用/停用
- 检测单个信源
- 检测全部信源

API：

- `GET /api/sources`
- `POST /api/sources`
- `PATCH /api/sources/:id`
- `DELETE /api/sources/:id`
- `POST /api/sources/:id/check`
- `POST /api/sources/check-all`

### 4.3 行业周报

路径：`/weekly`

用途：第一阶段核心栏目。汇总一周政策、标准、会员动态、产业链、项目、会议和技术内容，人工确认后生成周报 HTML。

组件：

- 本栏目候选列表
- 搜索和筛选
- 已选素材区
- 生成前完整性检查
- 周报生成设置
- 生成结果卡片

按钮：

- 采集公开信息
- 手动添加素材
- 全选本栏目可用候选
- 清空选择
- 生成行业周报
- 查看最新输出
- 打开桌面文件夹

API：

- `POST /api/tasks/collect`
- `GET /api/candidates?column=weekly`
- `POST /api/candidates/manual`
- `PATCH /api/candidates/:id`
- `POST /api/articles/generate`
- `GET /api/outputs/latest`
- `POST /api/output/open-folder`

### 4.4 会员单位动态

路径：`/members`

用途：管理会员单位公开动态，必须有人审确认状态。

组件：

- 会员动态候选列表
- 人工确认状态筛选
- 会员单位名称筛选
- 素材详情抽屉

按钮：

- 采集会员单位公开动态
- 手动添加会员素材
- 标记已确认
- 标记待确认
- 加入本周周报
- 生成会员动态稿

API：

- `POST /api/tasks/collect`
- `GET /api/candidates?column=member_updates`
- `POST /api/candidates/manual`
- `PATCH /api/candidates/:id`
- `POST /api/articles/generate`

### 4.5 政策标准

路径：`/policies`

用途：政策速递、标准/认证动态。

组件：

- 政策候选
- 标准认证候选
- 来源链接完整性提示
- 原始来源打开按钮

按钮：

- 采集政策标准
- 手动添加政策/标准
- 加入周报
- 生成政策速递

API：

- `POST /api/tasks/collect`
- `GET /api/candidates?column=policy_standard`
- `POST /api/candidates/manual`
- `POST /api/articles/generate`

### 4.6 项目/招投标

路径：`/projects`

用途：项目、招投标、装机动态。所有数据必须有来源链接，发布前需提示人工复核。

组件：

- 项目候选列表
- 招投标候选列表
- 数据字段缺失提示
- 风险提示

按钮：

- 采集项目/招投标
- 手动添加项目素材
- 加入周报
- 标记需复核

API：

- `POST /api/tasks/collect`
- `GET /api/candidates?column=projects`
- `POST /api/candidates/manual`
- `PATCH /api/candidates/:id`

### 4.7 技术报告

路径：`/reports`

用途：技术论文、报告、白皮书、专家观点、课题成果。

组件：

- 报告候选列表
- 摘要/正文摘录
- 是否可公开引用状态

按钮：

- 采集技术报告
- 手动添加报告
- 加入周报
- 生成报告速览

API：

- `POST /api/tasks/collect`
- `GET /api/candidates?column=reports`
- `POST /api/candidates/manual`
- `POST /api/articles/generate`

### 4.8 任务记录

路径：`/tasks`

用途：展示所有采集、生成、检测、导出任务。

组件：

- 任务列表
- 任务状态筛选
- 任务详情
- 错误原因展示

按钮：

- 刷新任务
- 重新运行失败任务
- 查看任务详情

API：

- `GET /api/tasks`
- `GET /api/tasks/:id`
- `POST /api/tasks/:id/retry`

### 4.9 文章输出

路径：`/outputs`

用途：展示已生成文章、预览、可复制公众号内容、审核结果和素材来源。

组件：

- 文章列表
- 预览 iframe 或预览区域
- 可复制公众号内容
- 审核结果
- 来源清单

按钮：

- 查看预览
- 复制公众号内容
- 打开桌面文件夹
- 重新生成

API：

- `GET /api/articles`
- `GET /api/articles/:id`
- `GET /api/outputs/latest`
- `POST /api/output/open-folder`
- `POST /api/articles/generate`

### 4.10 系统配置

路径：`/settings`

用途：配置模型、输出目录、默认规则。

组件：

- 组织名称
- 公众号名称
- 输出目录
- API Base
- 模型名
- API Key 输入框
- Temperature
- 测试模型连接

按钮：

- 保存配置
- 清除 API Key
- 测试模型连接
- 打开桌面输出文件夹

API：

- `GET /api/config`
- `PUT /api/config`
- `POST /api/model/test`
- `POST /api/output/open-folder`

## 5. TypeScript 类型

前端请在 `src/api/types.ts` 中使用这些类型。可以按实际 UI 增补字段，但不能删除核心字段。

```ts
export type ApiResult<T> = {
  ok: boolean;
  data?: T;
  error?: string;
};

export type Health = {
  ok: boolean;
  name: string;
  version: string;
  port: number;
  root: string;
  desktopOutputDir: string;
  databasePath: string;
  counts: {
    sources: number;
    candidates: number;
    articles: number;
    tasks: number;
  };
};

export type SourceType =
  | "government"
  | "association"
  | "industry_media"
  | "member_company"
  | "standard_certification"
  | "tender_project"
  | "research_report"
  | "wechat"
  | "overseas"
  | "manual";

export type CrawlMethod = "fetch" | "browser" | "manual" | "pdf" | "external";

export type HealthStatus = "unknown" | "ok" | "warning" | "failed" | "manual_required";

export type ContentColumn =
  | "weekly"
  | "member_updates"
  | "policy_standard"
  | "projects"
  | "reports"
  | "events"
  | "industry_chain"
  | "international";

export type Source = {
  id: string;
  name: string;
  url: string;
  type: SourceType;
  defaultColumn: ContentColumn;
  crawlMethod: CrawlMethod;
  riskLevel: "low" | "medium" | "high";
  enabled: boolean;
  notes?: string;
  lastCheckedAt?: string;
  lastStatus: HealthStatus;
  lastStatusCode?: number;
  lastMessage?: string;
  lastItemCount?: number;
};

export type CandidateStatus = "new" | "selected" | "ignored" | "used" | "needs_review";
export type ReviewStatus = "not_required" | "pending" | "confirmed" | "rejected";

export type Candidate = {
  id: string;
  title: string;
  url?: string;
  sourceId?: string;
  sourceName: string;
  sourceType: SourceType;
  column: ContentColumn;
  summary: string;
  bodyText?: string;
  publishedAt?: string;
  collectedAt: string;
  score: number;
  status: CandidateStatus;
  selected: boolean;
  isMemberUpdate: boolean;
  memberName?: string;
  reviewStatus: ReviewStatus;
  requiresManualReview: boolean;
  tags: string[];
  riskFlags: string[];
  fetchStatus?: HealthStatus;
  fetchMessage?: string;
};

export type TaskType =
  | "source_check"
  | "collect"
  | "classify"
  | "generate"
  | "qa"
  | "export"
  | "model_test";

export type TaskStatus = "queued" | "running" | "completed" | "failed" | "cancelled";

export type Task = {
  id: string;
  type: TaskType;
  status: TaskStatus;
  title: string;
  message: string;
  startedAt: string;
  finishedAt?: string;
  progress?: number;
  error?: string;
  resultSummary?: string;
  meta?: Record<string, unknown>;
};

export type ArticleMode =
  | "weekly"
  | "member_update"
  | "policy_brief"
  | "project_brief"
  | "report_digest"
  | "feature";

export type Article = {
  id: string;
  mode: ArticleMode;
  title: string;
  summary: string;
  markdown: string;
  html: string;
  sourceHtml: string;
  createdAt: string;
  candidateIds: string[];
  qa: QaReport;
  files: OutputFiles;
};

export type QaReport = {
  passed: boolean;
  score: number;
  checks: Array<{
    level: "info" | "warning" | "error";
    title: string;
    detail: string;
  }>;
};

export type OutputFiles = {
  desktopDir: string;
  articleHtml?: string;
  desktopFiles?: {
    articleHtml?: string;
  };
};

export type AppConfig = {
  organizationName: string;
  accountName: string;
  desktopOutputDir: string;
  model: {
    provider: "openai_compatible";
    apiBase: string;
    model: string;
    apiKey?: string;
    hasApiKey: boolean;
    temperature: number;
  };
  rules: {
    tone: string;
    forbiddenWords: string[];
    riskRules: string[];
  };
};
```

## 6. API 契约

所有接口返回 JSON。错误时格式统一：

```json
{
  "ok": false,
  "error": "错误原因"
}
```

### 6.1 健康检查

`GET /api/health`

返回：

```json
{
  "ok": true,
  "name": "WindWorkflow V3",
  "version": "3.0.0",
  "port": 8773,
  "root": "C:/...",
  "desktopOutputDir": "C:/Users/admin/Desktop/风能公众号文章",
  "databasePath": "C:/.../data/wind-v3.sqlite",
  "counts": {
    "sources": 12,
    "candidates": 80,
    "articles": 5,
    "tasks": 24
  }
}
```

### 6.2 总览

`GET /api/dashboard`

返回：

```json
{
  "ok": true,
  "data": {
    "stats": {
      "sourcesTotal": 12,
      "sourcesOk": 8,
      "sourcesFailed": 2,
      "manualRequired": 2,
      "candidatesTotal": 80,
      "selectedTotal": 8,
      "pendingReviewTotal": 3,
      "articlesTotal": 5
    },
    "recentTasks": [],
    "recentArticles": [],
    "sourceHealth": []
  }
}
```

### 6.3 配置

`GET /api/config`

返回：

```json
{
  "ok": true,
  "data": {
    "organizationName": "某行业协会内容运营部",
    "accountName": "行业公众号示例账号",
    "desktopOutputDir": "",
    "model": {
      "provider": "openai_compatible",
      "apiBase": "https://api.deepseek.com/v1",
      "model": "deepseek-v4-pro",
      "hasApiKey": true,
      "temperature": 0.2
    }
  }
}
```

`PUT /api/config`

请求：

```json
{
  "config": {
    "organizationName": "某行业协会内容运营部",
    "accountName": "行业公众号示例账号",
    "desktopOutputDir": "",
    "model": {
      "apiBase": "https://api.deepseek.com/v1",
      "model": "deepseek-v4-pro",
      "apiKey": "sk-...",
      "temperature": 0.2
    }
  },
  "clearApiKey": false
}
```

返回：

```json
{
  "ok": true,
  "data": {
    "saved": true,
    "config": {}
  }
}
```

### 6.4 模型测试

`POST /api/model/test`

请求：

```json
{
  "apiBase": "https://api.deepseek.com/v1",
  "model": "deepseek-v4-pro",
  "apiKey": "可选；为空则使用已保存 key"
}
```

返回：

```json
{
  "ok": true,
  "data": {
    "connected": true,
    "model": "deepseek-v4-pro",
    "message": "模型连接正常"
  }
}
```

### 6.5 信源

`GET /api/sources`

查询参数：

- `type`
- `column`
- `enabled`
- `status`

返回：

```json
{
  "ok": true,
  "data": {
    "sources": []
  }
}
```

`POST /api/sources`

请求：

```json
{
  "name": "国家能源局",
  "url": "https://www.nea.gov.cn/",
  "type": "government",
  "defaultColumn": "policy_standard",
  "crawlMethod": "fetch",
  "riskLevel": "low",
  "enabled": true,
  "notes": "主管部门公开信息"
}
```

`PATCH /api/sources/:id`

请求：任意可更新字段。

`DELETE /api/sources/:id`

只做软删除或禁用，不建议物理删除历史引用。

`POST /api/sources/:id/check`

返回：

```json
{
  "ok": true,
  "data": {
    "source": {},
    "task": {}
  }
}
```

`POST /api/sources/check-all`

返回：

```json
{
  "ok": true,
  "data": {
    "task": {},
    "results": []
  }
}
```

### 6.6 候选素材

`GET /api/candidates`

查询参数：

- `column`
- `selected`
- `reviewStatus`
- `status`
- `q`

返回：

```json
{
  "ok": true,
  "data": {
    "candidates": []
  }
}
```

`POST /api/candidates/manual`

请求：

```json
{
  "title": "关于召开第十三届中国风电后市场交流合作大会的通知",
  "url": "https://...",
  "sourceName": "行业公众号示例账号",
  "sourceType": "wechat",
  "column": "events",
  "summary": "会议通知类素材。",
  "bodyText": "人工粘贴正文或关键摘录",
  "isMemberUpdate": false,
  "memberName": "",
  "reviewStatus": "not_required",
  "selected": true
}
```

返回：

```json
{
  "ok": true,
  "data": {
    "candidate": {}
  }
}
```

`PATCH /api/candidates/:id`

用于更新勾选、栏目、审核状态、忽略状态等。

请求示例：

```json
{
  "selected": true,
  "reviewStatus": "confirmed",
  "status": "selected"
}
```

`POST /api/candidates/bulk-update`

请求：

```json
{
  "ids": ["cand_1", "cand_2"],
  "patch": {
    "selected": true,
    "status": "selected"
  }
}
```

### 6.7 采集任务

`POST /api/tasks/collect`

请求：

```json
{
  "column": "weekly",
  "sourceIds": [],
  "mode": "normal"
}
```

字段说明：

- `column`：当前页面栏目。
- `sourceIds`：为空则使用该栏目所有启用信源。
- `mode`：
  - `normal`：默认采集。
  - `health_only`：只检测。
  - `browser_fallback`：允许浏览器兜底。

返回：

```json
{
  "ok": true,
  "data": {
    "task": {},
    "added": 5,
    "updated": 2,
    "failedSources": []
  }
}
```

前端交互要求：

- 点击后按钮立即进入 loading。
- 候选列表区域显示“正在采集公开信息”。
- 失败源展示在当前页面，不跳全屏错误。
- 单个信源失败不代表整个任务失败。

### 6.8 任务记录

`GET /api/tasks`

查询参数：

- `type`
- `status`
- `limit`

`GET /api/tasks/:id`

`POST /api/tasks/:id/retry`

### 6.9 文章生成

`POST /api/articles/generate`

请求：

```json
{
  "mode": "weekly",
  "titleHint": "风能装备行业周报",
  "candidateIds": ["cand_1", "cand_2"],
  "requirements": "重点覆盖政策标准、会员动态、产业链项目和技术报告。",
  "strictSourceCheck": true
}
```

生成前后端会检查：

- 是否至少有 3 条候选。
- 政策/标准/项目类是否有来源链接。
- 会员单位动态是否已人工确认。
- 是否包含足够摘要或正文摘录。

如果素材不足，返回 400：

```json
{
  "ok": false,
  "error": "素材不足：至少需要 3 条已选候选，当前只有 1 条。"
}
```

成功返回：

```json
{
  "ok": true,
  "data": {
    "article": {}
  }
}
```

### 6.10 文章与输出

`GET /api/articles`

`GET /api/articles/:id`

`GET /api/outputs/latest`

返回：

```json
{
  "ok": true,
  "data": {
    "article": {},
    "files": {
      "desktopDir": "C:/Users/admin/Desktop/风能公众号文章",
      "articleHtml": "exports/2026-05-24/20260524-193000-风能装备行业周报.html",
      "desktopFiles": {
        "articleHtml": "C:/Users/admin/Desktop/风能公众号文章/20260524-193000-风能装备行业周报.html"
      }
    }
  }
}
```

`POST /api/output/open-folder`

返回：

```json
{
  "ok": true,
  "data": {
    "dir": "C:/Users/admin/Desktop/风能公众号文章"
  }
}
```

## 7. 按钮到 API 映射表

| 页面 | 按钮 | API | loading 文案 | 成功文案 | 失败展示 |
|---|---|---|---|---|---|
| 总览 | 刷新状态 | `GET /api/dashboard` | 正在刷新 | 已刷新 | 顶部状态条 |
| 总览 | 打开桌面文件夹 | `POST /api/output/open-folder` | 正在打开 | 已打开 | 当前卡片 |
| 信源中心 | 新增信源 | `POST /api/sources` | 正在保存 | 信源已添加 | 弹窗内 |
| 信源中心 | 保存编辑 | `PATCH /api/sources/:id` | 正在保存 | 已保存 | 弹窗内 |
| 信源中心 | 检测单个信源 | `POST /api/sources/:id/check` | 正在检测 | 检测完成 | 信源行内 |
| 信源中心 | 检测全部信源 | `POST /api/sources/check-all` | 正在检测全部信源 | 检测完成 | 页面顶部 |
| 行业周报 | 采集公开信息 | `POST /api/tasks/collect` | 正在采集公开信息 | 采集完成 | 候选区顶部 |
| 行业周报 | 手动添加素材 | `POST /api/candidates/manual` | 正在添加 | 已添加并勾选 | 表单内 |
| 行业周报 | 勾选素材 | `PATCH /api/candidates/:id` | 正在更新 | 已更新 | 行内 |
| 行业周报 | 生成行业周报 | `POST /api/articles/generate` | 正在生成周报 | 已生成桌面文件 | 生成区 |
| 会员动态 | 标记已确认 | `PATCH /api/candidates/:id` | 正在确认 | 已确认 | 行内 |
| 会员动态 | 生成会员动态稿 | `POST /api/articles/generate` | 正在生成 | 已生成 | 生成区 |
| 政策标准 | 采集政策标准 | `POST /api/tasks/collect` | 正在采集 | 采集完成 | 候选区 |
| 项目招投标 | 标记需复核 | `PATCH /api/candidates/:id` | 正在标记 | 已标记 | 行内 |
| 任务记录 | 重试失败任务 | `POST /api/tasks/:id/retry` | 正在重试 | 重试已完成 | 任务详情 |
| 输出 | 重新生成 | `POST /api/articles/generate` | 正在重新生成 | 已重新生成 | 输出区 |
| 配置 | 保存配置 | `PUT /api/config` | 正在保存配置 | 配置已保存 | 表单内 |
| 配置 | 测试模型连接 | `POST /api/model/test` | 正在测试模型 | 模型连接正常 | 表单内 |

## 8. 生成前完整性检查

前端要在“生成文章”按钮附近展示检查结果，后端也会重复检查。

检查项：

- 已选素材数量是否达到最低要求。
- 每条已选素材是否有标题。
- 政策/标准/项目类是否有来源链接。
- 会员动态是否已人工确认。
- 摘要或正文摘录是否足够。
- 是否存在高风险词。

状态：

- 可生成：绿色提示。
- 可生成但需复核：黄色提示。
- 不可生成：红色提示，生成按钮禁用或点击后后端返回 400。

## 9. Mock 数据要求

前端 mock 必须覆盖：

- 正常健康状态。
- 部分信源失败状态。
- 微信链接需人工状态。
- 会员单位待确认状态。
- 生成中文章 loading 状态。
- 生成失败状态。
- 素材不足状态。
- 已生成文章和桌面文件路径状态。

Mock 数据不要只做“全部成功”，否则看不出真实交互是否可用。

## 10. 禁止事项

前端 AI 不要做这些：

- 不要实现真实爬虫。
- 不要调用真实 DeepSeek 或 OpenAI API。
- 不要把 API Key 写进代码。
- 不要设计自动发布公众号按钮。
- 不要设计读取浏览器 Cookie 的功能。
- 不要设计绕过验证码或登录限制的功能。
- 不要把所有栏目混成一个页面。
- 不要省略 loading、error、empty 状态。
- 不要把 mock 数据散落在每个组件里。

## 11. 给前端 AI 的可复制提示词

```text
你只负责前端，不写后端。请根据我提供的《风能装备公众号工作流 V3 前端开发与 API 契约》做一个 React + TypeScript + Vite 前端项目。

设计风格参考 ChatGPT 官网和 ChatGPT 控制台：简洁、克制、现代、专业、高效。用户是行业协会公众号运营人员，不要做营销落地页，不要花哨装饰。

必须实现这些页面：
1. 总览
2. 信源中心
3. 行业周报
4. 会员单位动态
5. 政策标准
6. 项目/招投标
7. 技术报告
8. 任务记录
9. 文章输出
10. 系统配置

所有后端请求必须集中在 src/api/client.ts。现在只用 mock 数据模拟，但函数名、请求路径、请求参数、返回结构必须严格遵守契约文档。不要自己发明接口。

所有等待型按钮必须有 loading、success、error 状态。采集、生成、保存配置、测试模型连接、检测信源、打开桌面文件夹这些按钮都要有清晰反馈。

会员单位动态必须显示“待确认 / 已确认 / 已驳回”。政策、标准、项目类素材必须突出来源链接。文章输出页必须展示预览、可复制公众号内容、审核结果、素材来源；桌面只输出 1 个 HTML 成稿文件。

最终交付完整前端项目文件夹，至少包含 package.json、index.html、src/main.tsx、src/App.tsx、src/api/client.ts、src/api/types.ts、src/api/mock.ts、src/pages、src/components、README.md。

不要写真实爬虫、不要接真实大模型、不要处理 API Key、不要写后端。
```

## 12. 前端交付给后端时需要说明

前端完成后，请提供：

- 压缩包或项目文件夹路径。
- 启动命令。
- 是否使用外部 UI 库。
- 是否所有 API 都集中在 `src/api/client.ts`。
- 哪些页面仍是占位。
- 哪些按钮还没有接 mock。

后端接入时会做：

- 保留 UI。
- 替换 `src/api/client.ts` 的 mock 实现。
- 接入真实 V3 Node 后端。
- 对齐 loading、error、success 状态。
- 跑完整采集、生成、导出链路。
