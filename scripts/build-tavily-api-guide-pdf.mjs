import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), "..");
const DOCS_DIR = path.join(ROOT, "docs");
const HTML_PATH = path.join(DOCS_DIR, "Tavily API 获取与配置图文教程.html");
const PDF_PATH = path.join(DOCS_DIR, "Tavily API 获取与配置图文教程.pdf");
const DOWNLOADS_PDF_PATH = path.join(
  process.env.USERPROFILE || "C:\\Users\\admin",
  "Downloads",
  "Tavily API 获取与配置图文教程.pdf",
);

const sections = [
  {
    title: "1. 打开 Tavily 官网",
    lead:
      "Tavily 用于给公众号助手补充公开搜索结果。客户先进入官网，使用自己的邮箱或公司账号注册、登录。",
    image: "01-tavily-home.png",
    pins: [
      ["1", 93, 7, "Login", "已有账号时点击登录。"],
      ["2", 97, 7, "Sign Up", "没有账号时点击注册。"],
      ["3", 50, 45, "Try it out", "官网演示入口，不是创建 API Key 的必要步骤。"],
      ["4", 54, 7, "Docs", "需要查看官方文档时可进入文档页。"],
    ],
    steps: [
      "官网地址：https://www.tavily.com/",
      "开放平台地址：https://app.tavily.com/home",
      "客户应使用自己的账号，不要长期使用实施人员的个人账号。",
    ],
  },
  {
    title: "2. 进入 API Key 管理页",
    lead:
      "登录后进入 Tavily API Platform 的 Overview 页面。这里可以看到当前套餐、用量、API Keys 列表和创建 Key 的入口。",
    image: "02-dashboard-redacted.png",
    pins: [
      ["1", 5, 21, "账号/空间", "确认当前登录的是客户自己的账号或公司空间。"],
      ["2", 50, 30, "套餐与用量", "教程截图已遮盖，客户以自己页面为准。"],
      ["3", 41, 48, "API Keys", "这里管理 Tavily API Key。"],
      ["4", 42, 48, "+", "点击加号创建新的 API Key。"],
      ["5", 69, 55, "复制按钮", "已有 Key 可通过复制按钮复制，完整 Key 不要发到群聊。"],
      ["6", 5, 92, "账号信息", "教程截图已遮盖，客户页面会显示自己的账号。"],
    ],
    steps: [
      "如果页面顶部提示需要补充 Billing Address，按客户公司要求填写。",
      "创建前先确认当前登录账号正确。",
      "如果已经有可用 Key，也可以直接复制现有 Key；建议为本系统单独创建一个 Key。",
    ],
  },
  {
    title: "3. 创建新的 Tavily API Key",
    lead:
      "点击 API Keys 右侧的加号后，会出现创建窗口。输入名称，选择 Key 类型，必要时设置月度使用限制，然后点击 Create。",
    image: "03-create-key-modal-redacted.png",
    pins: [
      ["1", 49, 20, "Key Name", "建议填写 WindWorkflowV4，方便以后识别用途。"],
      ["2", 49, 29, "Development", "普通测试和第一版交付一般可先选择 Development。"],
      ["3", 49, 36, "Production", "如客户套餐支持且要正式稳定使用，可按客户公司要求选择 Production。"],
      ["4", 48, 42, "Limit monthly usage", "可设置月度额度上限，避免异常调用。"],
      ["5", 47, 56, "Create", "确认信息后创建 Key。"],
    ],
    steps: [
      "推荐 Key Name：WindWorkflowV4。",
      "如果客户担心额度消耗，可以勾选月度限制并填写预算内额度。",
      "创建后立即复制完整 Key；完整 Key 不要截图、不要发微信群、不要放进交付包。",
    ],
  },
  {
    title: "4. 把 Key 配到公众号助手",
    lead:
      "Tavily Key 准备好后，需要在客户电脑本机配置到公众号助手。当前版本后端已支持 Tavily，若页面暂未显示搜索服务输入框，由实施人员在客户电脑上配置。",
    config: true,
    steps: [
      "客户在 Tavily 页面复制自己的完整 Key。",
      "实施人员远程到客户电脑，在客户本机完成粘贴配置；不要让客户把 Key 发到聊天软件。",
      "配置完成后，进入公众号助手“行业周报”，点击“采集公开信息”。如果任务提示 Tavily 补充了候选，说明搜索补强已生效。",
    ],
  },
  {
    title: "5. 交付前检查",
    lead:
      "Tavily 不是系统启动必需项，但建议正式交付时配置。它能提升公开信息覆盖面，尤其在固定信源抓取效果不稳定时很有用。",
    checklist: [
      "DeepSeek Key 负责写作、评分和质检，是核心 Key。",
      "Tavily Key 负责公开搜索补强，是增强 Key。",
      "客户应使用自己的 Tavily 账号和 Key。",
      "交付包里不要包含真实 Tavily Key。",
      "如果 Tavily 暂时不配置，系统仍可使用固定信源、手动添加素材和 DeepSeek 生成文章。",
    ],
  },
];

function esc(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;",
  }[char]));
}

function screenshotSection(section) {
  const pins = section.pins
    .map(([id, x, y]) => `<span class="pin" style="left:${x}%;top:${y}%;">${esc(id)}</span>`)
    .join("\n");
  const legend = section.pins
    .map(
      ([id, , , label, desc]) =>
        `<li><b>${esc(id)}. ${esc(label)}</b><span>${esc(desc)}</span></li>`,
    )
    .join("\n");
  const steps = section.steps.map((step) => `<li>${esc(step)}</li>`).join("\n");
  return `
    <section class="page guide-section">
      <header>
        <p class="eyebrow">Tavily API Guide</p>
        <h2>${esc(section.title)}</h2>
        <p>${esc(section.lead)}</p>
      </header>
      <div class="shot-wrap">
        <img src="tavily-api-guide-assets/${esc(section.image)}" alt="${esc(section.title)}截图">
        ${pins}
      </div>
      <div class="legend">
        <h3>按钮与区域说明</h3>
        <ol>${legend}</ol>
      </div>
      <div class="steps">
        <h3>操作要点</h3>
        <ol>${steps}</ol>
      </div>
    </section>`;
}

function configSection(section) {
  const steps = section.steps.map((step) => `<li>${esc(step)}</li>`).join("\n");
  return `
    <section class="page config-page">
      <p class="eyebrow">Tavily API Guide</p>
      <h2>${esc(section.title)}</h2>
      <p>${esc(section.lead)}</p>
      <div class="code-card">
        <b>实施人员配置位置</b>
        <p>客户电脑本机：<code>D:\\WindWorkflowV4\\data\\config.json</code></p>
        <pre>{
  "research": {
    "tavilyEnabled": true,
    "tavilyApiKey": "粘贴客户自己的 Tavily Key",
    "tavilySearchDepth": "advanced",
    "tavilyMaxResults": 8
  }
}</pre>
      </div>
      <div class="steps">
        <h3>操作要点</h3>
        <ol>${steps}</ol>
      </div>
      <div class="safe-note">
        <b>安全要求</b>
        <span>如果需要客户现场提供 Key，让客户在自己的电脑上当场复制粘贴。不要让客户把 Key 发到微信、邮件或群聊。</span>
      </div>
    </section>`;
}

function checklistSection(section) {
  const items = section.checklist.map((item) => `<li>${esc(item)}</li>`).join("\n");
  return `
    <section class="page checklist-page">
      <p class="eyebrow">Tavily API Guide</p>
      <h2>${esc(section.title)}</h2>
      <p>${esc(section.lead)}</p>
      <ol class="checklist">${items}</ol>
    </section>`;
}

const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <title>Tavily API 获取与配置图文教程</title>
  <style>
    @page { size: A4; margin: 10mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: #eef7f4;
      color: #101828;
      font-family: "Microsoft YaHei", "PingFang SC", "Segoe UI", Arial, sans-serif;
      line-height: 1.62;
    }
    .page {
      page-break-after: always;
      min-height: 277mm;
      background: #fff;
      border: 1px solid #d7e7e2;
      border-radius: 18px;
      padding: 24px 26px;
      overflow: hidden;
    }
    .cover {
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 24px;
      background:
        radial-gradient(circle at 80% 15%, rgba(20, 184, 166, .16), transparent 32%),
        linear-gradient(145deg, #fff 0%, #f2fbf8 100%);
    }
    .eyebrow {
      margin: 0 0 8px;
      color: #0f766e;
      font-size: 12px;
      font-weight: 800;
      letter-spacing: 1.5px;
      text-transform: uppercase;
    }
    h1 {
      margin: 0;
      max-width: 780px;
      font-size: 44px;
      line-height: 1.12;
      letter-spacing: 0;
    }
    h2 {
      margin: 0 0 8px;
      font-size: 27px;
      letter-spacing: 0;
    }
    h3 {
      margin: 0 0 8px;
      font-size: 16px;
    }
    p {
      margin: 0;
      color: #475467;
      font-size: 15px;
    }
    .cover-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px;
      margin-top: 8px;
    }
    .cover-card {
      border: 1px solid #d6e8e3;
      border-left: 5px solid #0f766e;
      border-radius: 14px;
      padding: 15px 16px;
      background: rgba(255, 255, 255, .9);
    }
    .cover-card b {
      display: block;
      margin-bottom: 5px;
      font-size: 17px;
    }
    .cover-card span {
      color: #52637a;
      font-size: 13px;
    }
    header p {
      margin-bottom: 14px;
    }
    .shot-wrap {
      position: relative;
      border: 1px solid #c9dcd7;
      border-radius: 14px;
      overflow: hidden;
      background: #f2f8f6;
      box-shadow: 0 18px 34px rgba(22, 54, 48, .10);
    }
    .shot-wrap img {
      display: block;
      width: 100%;
      height: auto;
    }
    .pin {
      position: absolute;
      transform: translate(-50%, -50%);
      width: 28px;
      height: 28px;
      border-radius: 999px;
      background: #0f766e;
      color: #fff;
      border: 3px solid #fff;
      box-shadow: 0 6px 14px rgba(15, 118, 110, .34);
      font-size: 14px;
      font-weight: 800;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .legend,
    .steps,
    .safe-note,
    .code-card {
      margin-top: 14px;
      padding: 14px 16px;
      border: 1px solid #dbe8e4;
      border-radius: 14px;
      background: #fbfefd;
    }
    .legend ol,
    .steps ol {
      margin: 0;
      padding-left: 0;
      list-style: none;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px 18px;
    }
    .steps ol { grid-template-columns: 1fr; }
    .legend li,
    .steps li {
      break-inside: avoid;
      font-size: 13px;
      color: #52637a;
    }
    .legend b {
      display: block;
      color: #0f172a;
      font-size: 14px;
      margin-bottom: 2px;
    }
    .code-card {
      border-left: 5px solid #0f766e;
      background: #f5fbf8;
    }
    .code-card b {
      display: block;
      margin-bottom: 8px;
      font-size: 17px;
    }
    code {
      padding: 2px 5px;
      border-radius: 6px;
      background: #e7f4f1;
      color: #134e4a;
      font-family: Consolas, "Courier New", monospace;
    }
    pre {
      margin: 12px 0 0;
      white-space: pre-wrap;
      border: 1px solid #cfe2dd;
      border-radius: 12px;
      padding: 14px;
      background: #10201d;
      color: #d9fff6;
      font-size: 13px;
      line-height: 1.6;
      font-family: Consolas, "Courier New", monospace;
    }
    .safe-note {
      display: grid;
      gap: 6px;
      background: #f0faf7;
      border-left: 5px solid #0f766e;
    }
    .safe-note span {
      color: #52637a;
      font-size: 14px;
    }
    .checklist {
      margin: 22px 0 0;
      padding: 0;
      list-style: none;
      display: grid;
      gap: 14px;
    }
    .checklist li {
      padding: 15px 16px 15px 48px;
      border: 1px solid #d8e8e4;
      border-radius: 14px;
      background: #fbfefd;
      color: #24364d;
      position: relative;
    }
    .checklist li::before {
      content: "✓";
      position: absolute;
      left: 16px;
      top: 15px;
      width: 22px;
      height: 22px;
      border-radius: 999px;
      background: #e5f7f3;
      color: #0f766e;
      display: grid;
      place-items: center;
      font-weight: 800;
    }
    @media print {
      body { background: #fff; }
      .page { border-radius: 0; border: none; min-height: auto; }
    }
  </style>
</head>
<body>
  <section class="page cover">
    <p class="eyebrow">Tavily API Guide</p>
    <h1>Tavily API 获取与配置图文教程</h1>
    <p>本教程用于指导客户自行注册 Tavily、创建 API Key，并在客户电脑本机交给公众号助手使用。Tavily 负责公开搜索补强，能提升候选素材覆盖面。</p>
    <div class="cover-grid">
      <div class="cover-card"><b>1. 登录 Tavily</b><span>进入 Tavily 官网或开放平台，使用客户自己的账号登录。</span></div>
      <div class="cover-card"><b>2. 创建 Key</b><span>在 Overview 页面 API Keys 区域创建专用 Key。</span></div>
      <div class="cover-card"><b>3. 控制额度</b><span>根据客户预算设置月度使用限制，避免异常消耗。</span></div>
      <div class="cover-card"><b>4. 本机配置</b><span>在客户电脑本机粘贴到公众号助手配置中，不通过聊天软件传输。</span></div>
    </div>
    <div class="safe-note"><b>安全提示</b><span>API Key 不要截图、不要发群聊、不要放进交付包。教程截图中涉及账号和 Key 的位置已遮盖。</span></div>
  </section>
  ${sections.map((section) => section.config ? configSection(section) : section.checklist ? checklistSection(section) : screenshotSection(section)).join("\n")}
</body>
</html>`;

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: "inherit" });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} exited with code ${code}`));
    });
  });
}

async function findEdge() {
  const candidates = [
    process.env.MSEDGE_PATH,
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  ].filter(Boolean);
  for (const candidate of candidates) {
    try {
      await fs.access(candidate);
      return candidate;
    } catch {}
  }
  throw new Error("未找到 Microsoft Edge，无法自动导出 PDF。");
}

await fs.mkdir(DOCS_DIR, { recursive: true });
await fs.writeFile(HTML_PATH, html, "utf8");

await fs.rm(PDF_PATH, { force: true });
const edge = await findEdge();
await run(edge, [
  "--headless",
  "--disable-gpu",
  "--no-pdf-header-footer",
  `--print-to-pdf=${PDF_PATH}`,
  pathToFileURL(HTML_PATH).href,
]);
await fs.copyFile(PDF_PATH, DOWNLOADS_PDF_PATH);
console.log(`HTML: ${HTML_PATH}`);
console.log(`PDF: ${PDF_PATH}`);
console.log(`Downloads: ${DOWNLOADS_PDF_PATH}`);

