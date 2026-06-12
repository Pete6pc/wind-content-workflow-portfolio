import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), "..");
const DOCS_DIR = path.join(ROOT, "docs");
const ASSET_DIR = path.join(DOCS_DIR, "customer-guide-assets");
const HTML_PATH = path.join(DOCS_DIR, "风能公众号助手客户图文教程.html");
const PDF_PATH = path.join(DOCS_DIR, "风能公众号助手客户图文教程.pdf");
const DOWNLOADS_PDF_PATH = path.join(process.env.USERPROFILE || "C:\\Users\\admin", "Downloads", "风能公众号助手客户图文教程.pdf");

const sections = [
  {
    title: "01 首页与主流程入口",
    lead: "先看左侧菜单，确认本次目标：周报素材、审核处理、模板与成稿。",
    image: "01-home.png",
    pins: [
      ["1", 8, 22, "周报入口", "从左侧进入行业周报，按流程开始。"],
      ["2", 26, 22, "审核处理", "待确认素材集中处理。"],
      ["3", 44, 22, "模板与成稿", "先定模板，再写内容。"],
      ["4", 62, 22, "输出与发布", "最终文件从成稿文件页导出。"],
      ["5", 80, 22, "来源维护", "新增/停用/检测信源。"],
      ["6", 97, 22, "系统配置", "配置输出目录、模型、访问方式。"]
    ],
    steps: [
      "打开左侧“行业周报”。",
      "看到“流程进度”，以进度为准推进。",
      "每次只按下一步流程进行，避免遗漏。"
    ]
  },
  {
    title: "02 行业周报：公开采集 + 网址补充",
    lead: "先拉取候选，再补充重点网页，形成当期可选素材池。",
    image: "02-weekly-start-v4.png",
    pins: [
      ["1", 74, 16, "采集公开信息", "等待抓取完成，不要重复点击。"],
      ["2", 84, 16, "手动添加素材", "临时重要素材可贴 URL 抓取。"],
      ["3", 8, 33, "流程进度", "当前处于采集/选题/审核/模板/成稿。"],
      ["4", 40, 39, "URL抓取", "直接抓取网页并加入候选。"],
      ["5", 63, 45, "关键词筛选", "按标题和来源缩小范围。"],
      ["6", 87, 45, "分页/翻页", "每页 10 条，快速挑选。"],
      ["7", 79, 73, "候选列表", "查看评分后点“加入”。"],
      ["8", 91, 73, "生成前检查", "缺素材或缺链接会在这里提示。"]
    ],
    steps: [
      "先点击采集公开信息，等待“完成”状态。",
      "补充关键 URL（新闻、公告、会员内容）。",
      "每页只看 8-10 条，挑重点加入。"
    ]
  },
  {
    title: "03 审核处理：一次性确认",
    lead: "把“待确认”集中在同一页处理，先清理再回到周报页。",
    image: "03-review.png",
    pins: [
      ["1", 27, 14, "返回周报", "处理后回到周报继续。"],
      ["2", 40, 30, "待处理统计", "显示本期未决策条目。"],
      ["3", 58, 30, "查看详情", "来源、摘要与链接可核对。"],
      ["4", 77, 30, "确认可用", "可写入周报。"],
      ["5", 92, 30, "驳回不用", "来源不清或不合适时驳回。"]
    ],
    steps: [
      "先处理所有“待确认”。",
      "可疑素材先驳回，再换候选。",
      "待处理为 0 后返回行业周报。"
    ]
  },
  {
    title: "04 模板选择：先定文章外观",
    lead: "选定本期模板后再进入周报成稿，避免中途改版冲突。",
    image: "03-template.png",
    pins: [
      ["1", 8, 26, "模板菜单", "显示当前模板列表。"],
      ["2", 27, 26, "素材检查", "确认已选素材是否可成稿。"],
      ["3", 50, 26, "样式卡片", "选择蓝色简报、稳重报告、清爽资讯。"],
      ["4", 88, 26, "进入成稿", "保存后自动跳到周报成稿。"],
      ["5", 72, 84, "风格参数", "可微调部分视觉参数。"]
    ],
    steps: [
      "先选模板，不要先开正文。"
    ]
  },
  {
    title: "05 周报成稿：骨架 + 逐段编辑",
    lead: "先生成骨架，再逐段填充并编辑，支持单段重生。",
    image: "04-weekly-draft-top.png",
    pins: [
      ["1", 8, 22, "已选素材", "确认当期入选条目数。"],
      ["2", 30, 22, "待确认", "保持 0 才建议继续。"],
      ["3", 48, 22, "缺链接", "补齐关键来源链接。"],
      ["4", 84, 22, "生成文章骨架", "先出导语、重点与栏目框架。"],
      ["5", 52, 80, "逐段生成", "只改一段，不影响其他段落。"],
      ["6", 70, 80, "保存编辑", "修改后先保存再进入下一段。"],
      ["7", 88, 80, "封面入口", "可设置副标题和日期。"]
    ],
    steps: [
      "生成骨架后再逐段生成。",
      "不满意时只重生该段。",
      "编辑后确认保存。"
    ]
  },
  {
    title: "06 成稿文件：最终输出",
    lead: "最终只需要桌面一个 HTML 文件，复制源码到公众号后台草稿。",
    image: "05-outputs.png",
    pins: [
      ["1", 60, 12, "查看最新", "优先读当前最新输出。"],
      ["2", 73, 12, "复制公众号源码", "用于微信后台直接粘贴。"],
      ["3", 86, 12, "打开桌面文件夹", "本次生成文件保存在输出目录。"],
      ["4", 33, 26, "历史稿件", "保留可追溯历史。"],
      ["5", 85, 33, "导出状态", "看到完成标记后再复制。"]
    ],
    steps: [
      "确保导出状态为成功。",
      "先查看预览，再复制源码。",
      "粘贴到公众号草稿箱后再点发布。"
    ]
  },
  {
    title: "07 信息来源与设置",
    lead: "稳定内容质量的关键是信源可维护、配置简单可复用。",
    image: "04-sources.png",
    pins: [
      ["1", 77, 13, "新增信源", "补充网站、公众号、会员渠道。"],
      ["2", 86, 13, "检测全部信源", "定期检查可用性。"],
      ["3", 58, 39, "筛选栏", "按类型和状态快速找问题。"],
      ["4", 86, 39, "编辑/停用", "失败源先停用，不要直接删。"],
      ["5", 36, 62, "系统配置", "模型参数和输出目录。"],
      ["6", 70, 62, "局域网", "需要多机协作则开启。"]
    ],
    steps: [
      "信源先测通再上线。",
      "模型异常先检查配置后再排查素材。"
    ]
  },
  {
    title: "08 生成规则与常见边界",
    lead: "周报成稿建议在以下条件下继续，减少返工。",
    image: "06-settings.png",
    pins: [
      ["1", 12, 25, "自动生成策略", "骨架与段落由 AI 生成。"],
      ["2", 34, 25, "人工可编辑", "支持直接改标题和正文。"],
      ["3", 56, 25, "失败兜底", "生成异常时保底输出可读版。"],
      ["4", 78, 25, "手动覆盖", "需要可直接重写。"],
      ["5", 12, 70, "本地输出", "最终只保留 HTML 源码文件。"]
    ],
    steps: [
      "先确保来源、素材条目、风格三项齐全。",
      "每次发布前执行一次发布前检查。",
      "问题优先回到周报成稿页修正。"
    ]
  }
];

const flowSteps = [
  "行业周报采集",
  "筛选与加入候选",
  "审核处理",
  "选择模板",
  "生成骨架",
  "逐段修订",
  "导出 HTML"
];

function esc(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;"
  }[char]));
}

function sectionHtml(section) {
  const pins = section.pins
    .map(([id, x, y, label]) => `<span class="pin" style="left:${x}%;top:${y}%;">${esc(id)}</span>`)
    .join("\n");
  const legend = section.pins
    .map(([id, , , label, desc]) => `<li><b>${esc(id)}. ${esc(label)}</b><span>${esc(desc)}</span></li>`)
    .join("\n");
  const steps = section.steps.map((step) => `<li>${esc(step)}</li>`).join("\n");

  return `
    <section class="page guide-section">
      <header>
        <p class="eyebrow">WindWorkflow V4 客户图文教程</p>
        <h2>${esc(section.title)}</h2>
        <p>${esc(section.lead)}</p>
      </header>
      <div class="shot-wrap">
        <img src="customer-guide-assets/${esc(section.image)}" alt="${esc(section.title)}截图">
        ${pins}
      </div>
      <div class="guide-grid">
        <div class="legend">
          <h3>按钮定位</h3>
          <ol>${legend}</ol>
        </div>
        <div class="steps">
          <h3>本页动作</h3>
          <ol>${steps}</ol>
        </div>
      </div>
    </section>`;
}

function workflowMap() {
  const steps = flowSteps.map((text, index) => {
    const idx = String(index + 1);
    const x = 80 + index * 145;
    return `
      <g>
        <rect x="${x}" y="72" width="120" height="54" rx="14" fill="#ffffff" stroke="#bae6fd"/>
        <text x="${x + 60}" y="106" text-anchor="middle" dominant-baseline="middle">${esc(idx)}. ${esc(text)}</text>
      </g>`;
  }).join("\n");

  const arrows = flowSteps.slice(0, -1).map((_, index) => {
    const x = 204 + index * 145;
    return `<line x1="${x}" y1="99" x2="${x + 24}" y2="99" stroke="#0ea5e9" stroke-width="6" stroke-linecap="round"/>`;
  }).join("\n");

  return `
    <section class="page">
      <header>
        <p class="eyebrow">WindWorkflow V4</p>
        <h2>工作流思维导图（执行顺序）</h2>
        <p>点击下方页面的对应区块，即可沿箭头顺序完成一篇周报。</p>
      </header>
      <div class="mindmap-card">
        <svg viewBox="0 0 1200 180" class="mindmap-svg" aria-label="workflow map">
          <rect x="0" y="0" width="1200" height="180" rx="18" fill="#f8fbff" />
          ${arrows}
          ${steps}
        </svg>
        <div class="guide-hint">
          <div><span>1</span>先在左侧菜单进入行业周报</div>
          <div><span>2</span>抓取、筛选、加候选</div>
          <div><span>3</span>人工确认待处理</div>
          <div><span>4</span>选模板再开始成稿</div>
          <div><span>5</span>逐段改写后导出</div>
        </div>
      </div>
    </section>
  `;
}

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
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"
  ].filter(Boolean);
  for (const candidate of candidates) {
    try {
      await fs.access(candidate);
      return candidate;
    } catch {}
  }
  throw new Error("未找到 Microsoft Edge，无法自动导出 PDF。");
}

async function assertAssets() {
  for (const section of sections) {
    await fs.access(path.join(ASSET_DIR, section.image));
  }
}

const coverCards = [
  ["目标", "输出一篇可直接发布的公众号 HTML。"],
  ["原则", "信息路径固定：采集-筛选-审核-成稿-导出。"],
  ["结果", "仅保留桌面最新 HTML 源码文件。"],
  ["优先级", "第一优先级：行业周报；次级：政策标准可复用模板。"]
];

const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <title>风能公众号助手客户图文教程</title>
  <style>
    @page { size: A4 landscape; margin: 8mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: #f3f7fb;
      color: #0f172a;
      font-family: "Microsoft YaHei", "PingFang SC", "Segoe UI", Arial, sans-serif;
      line-height: 1.56;
    }
    .page {
      page-break-after: always;
      background: #ffffff;
      border: 1px solid #d8e8f8;
      border-radius: 16px;
      padding: 18px 22px;
      min-height: 188mm;
      overflow: hidden;
    }
    .cover {
      display: grid;
      grid-template-columns: 1.05fr 1fr;
      gap: 20px;
      align-items: center;
      background:
        radial-gradient(circle at 84% 18%, rgba(14, 165, 233, 0.12), transparent 42%),
        linear-gradient(145deg, #ffffff 0%, #f7fbff 100%);
    }
    .eyebrow {
      margin: 0 0 8px;
      color: #0284c7;
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 1.2px;
      text-transform: uppercase;
    }
    h1 {
      margin: 0;
      font-size: 42px;
      line-height: 1.1;
      letter-spacing: 0.2px;
    }
    h2 {
      margin: 0 0 8px;
      font-size: 26px;
      letter-spacing: 0.2px;
    }
    h3 {
      margin: 0 0 8px;
      font-size: 15px;
      color: #0f172a;
    }
    p {
      margin: 0;
      color: #475569;
      font-size: 14px;
    }
    .lead {
      margin-top: 12px;
      max-width: 560px;
      color: #334155;
    }
    .cover-grid {
      margin-top: 14px;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
    }
    .cover-card {
      padding: 12px 14px;
      border: 1px solid #d8e8f8;
      border-left: 5px solid #0ea5e9;
      border-radius: 12px;
      background: #fff;
    }
    .cover-card b {
      display: block;
      margin-bottom: 3px;
      color: #0f172a;
      font-size: 15px;
    }
    .cover-card span {
      color: #45556a;
      font-size: 13px;
    }
    header p:not(.eyebrow) {
      margin-bottom: 8px;
    }
    .mindmap-card {
      margin-top: 8px;
      border: 1px solid #d8e8f8;
      border-radius: 14px;
      background: #f8fbff;
      padding: 12px;
    }
    .mindmap-svg {
      width: 100%;
      display: block;
    }
    .mindmap-svg text {
      font-size: 12px;
      fill: #0f172a;
    }
    .guide-hint {
      margin-top: 10px;
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 8px;
    }
    .guide-hint div {
      border: 1px solid #dbe7f3;
      border-radius: 10px;
      background: #fff;
      padding: 8px 10px;
      color: #334155;
      font-size: 12px;
    }
    .guide-hint span {
      display: inline-flex;
      width: 20px;
      height: 20px;
      border-radius: 999px;
      background: #0ea5e9;
      color: #fff;
      align-items: center;
      justify-content: center;
      margin-right: 6px;
      font-size: 11px;
      font-weight: 700;
    }
    .guide-section header {
      display: grid;
      grid-template-columns: 1fr auto;
      align-items: start;
      gap: 16px;
    }
    .shot-wrap {
      position: relative;
      margin-top: 12px;
      border: 1px solid #d4e3f1;
      border-radius: 14px;
      background: #f1f5f9;
      overflow: hidden;
      box-shadow: 0 14px 24px rgba(15, 23, 42, 0.08);
    }
    .shot-wrap img {
      display: block;
      width: 100%;
      height: auto;
    }
    .pin {
      position: absolute;
      transform: translate(-50%, -50%);
      width: 26px;
      height: 26px;
      border-radius: 999px;
      background: #0891b2;
      color: #fff;
      border: 3px solid #fff;
      box-shadow: 0 8px 14px rgba(8, 145, 178, 0.3);
      font-size: 12px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .guide-grid {
      display: grid;
      grid-template-columns: 1.2fr 1fr;
      gap: 10px;
      margin-top: 10px;
    }
    .legend,
    .steps {
      padding: 12px 14px;
      border: 1px solid #dbe7f2;
      border-radius: 12px;
      background: #fbfdff;
    }
    .legend ol,
    .steps ol {
      margin: 0;
      padding: 0;
      list-style: none;
      display: grid;
      gap: 7px;
    }
    .legend li,
    .steps li {
      color: #475569;
      font-size: 13px;
      break-inside: avoid;
    }
    .legend b {
      display: block;
      color: #0f172a;
      margin-bottom: 2px;
      font-size: 13px;
    }
    .steps li::before {
      content: "•";
      color: #0284c7;
      margin-right: 5px;
    }
    .steps li {
      display: flex;
      align-items: flex-start;
      gap: 2px;
    }
    @media print {
      body { background: #fff; }
      .page { border-radius: 0; border: none; min-height: auto; }
    }
  </style>
</head>
<body>
  <section class="page cover">
    <div>
      <p class="eyebrow">WindWorkflow V4</p>
      <h1>风能公众号助手<br>客户端图文教程</h1>
      <p class="lead">面向运营同事的可执行手册：以按钮和截图为主，减少概念性说明。</p>
      <div class="cover-grid">
        ${coverCards.map(([title, desc]) => `<div class="cover-card"><b>${esc(title)}</b><span>${esc(desc)}</span></div>`).join("\n")}
      </div>
    </div>
    <div class="cover-card">
      <h3>本版使用建议</h3>
      <p>先看“工作流思维导图”，再按流程点击对应页面。每页只保留“下一步动作”，避免重复确认。</p>
    </div>
  </section>

  ${workflowMap()}

  <section class="page">
    <header>
      <p class="eyebrow">WindWorkflow V4</p>
      <h2>页面导航总览</h2>
      <p>每张截图里的数字可回到下方按钮说明，不会再反复找功能。</p>
    </header>
    <div class="guide-hint" style="margin-top: 10px; grid-template-columns: repeat(4, minmax(0, 1fr));">
      <div><span>1</span>行业周报</div>
      <div><span>2</span>审核处理</div>
      <div><span>3</span>模板选择</div>
      <div><span>4</span>周报成稿</div>
      <div><span>5</span>成稿文件</div>
      <div><span>6</span>信源维护</div>
      <div><span>7</span>系统配置</div>
      <div><span>8</span>常见边界</div>
    </div>
  </section>

  ${sections.map(sectionHtml).join("\n")}
</body>
</html>`;

await fs.mkdir(DOCS_DIR, { recursive: true });
await assertAssets();
await fs.writeFile(HTML_PATH, html, "utf8");
await fs.rm(PDF_PATH, { force: true });

const edge = await findEdge();
await run(edge, [
  "--headless",
  "--disable-gpu",
  "--no-pdf-header-footer",
  `--print-to-pdf=${PDF_PATH}`,
  pathToFileURL(HTML_PATH).href
]);

await fs.copyFile(PDF_PATH, DOWNLOADS_PDF_PATH);
console.log(`HTML: ${HTML_PATH}`);
console.log(`PDF: ${PDF_PATH}`);
console.log(`Downloads: ${DOWNLOADS_PDF_PATH}`);
