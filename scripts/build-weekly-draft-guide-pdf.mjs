import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), "..");
const DOCS_DIR = path.join(ROOT, "docs");
const ASSET_DIR = path.join(DOCS_DIR, "weekly-draft-guide-assets");
const HTML_PATH = path.join(DOCS_DIR, "周报成稿功能更新图文教程.html");
const PDF_PATH = path.join(DOCS_DIR, "周报成稿功能更新图文教程.pdf");
const DOWNLOADS_PDF_PATH = path.join(process.env.USERPROFILE || "C:\\Users\\admin", "Downloads", "周报成稿功能更新图文教程.pdf");

const sections = [
  {
    title: "1. 行业周报：先完成素材准备",
    lead: "行业周报页现在只负责收集、网址补充、筛选和确认素材。选好本期素材后，先进入“模板选择”确认本次公众号样式，再进入“周报成稿”写文章。",
    image: "01-weekly-workflow.png",
    pins: [
      ["1", 8, 20, "行业周报菜单", "进入素材收集和选题页面。"],
      ["2", 75, 17, "采集公开信息", "从已启用信源收集本周候选素材。按钮会显示等待状态，完成后刷新候选列表。"],
      ["3", 84, 17, "手动添加素材", "需要编辑更多字段时，打开表单逐项录入。"],
      ["4", 24, 37, "流程进度", "按收集素材、选择选题、审核处理、选择模板和生成成稿展示当前进度。"],
      ["5", 60, 43, "网址抓取区", "临时看到重要网页时，粘贴 URL 后点击“抓取并加入本期”。"],
      ["6", 40, 58, "筛选栏", "按标题、来源、评分、素材状态和栏目标签缩小候选范围。"],
      ["7", 59, 79, "候选素材", "查看评分和摘要后，点击“加入”进入本期周报。"]
    ],
    steps: [
      "先点击“采集公开信息”，等待页面提示采集完成。",
      "如果临时看到重要新闻、公告或会员动态，可在“网址抓取”区粘贴 URL 并直接加入本期。",
      "用筛选栏和评分挑选 8 到 20 条重点素材。",
      "确认本期素材后，点击页面右侧或顶部入口进入“模板选择”。"
    ]
  },
  {
    title: "2. 候选列表：减少翻找成本",
    lead: "候选素材已按分页、筛选和评分展示。日常使用时优先看高分素材，再结合栏目需要做取舍。",
    image: "02-weekly-candidates.png",
    pins: [
      ["1", 34, 21, "搜索候选", "输入标题、来源或关键词，快速找到目标素材。"],
      ["2", 58, 21, "排序", "按评分从高到低、时间或其他条件排序。"],
      ["3", 60, 39, "分页", "每页只展示固定数量素材，避免一次显示过多内容。"],
      ["4", 70, 55, "素材评分", "系统根据相关性、来源和栏目匹配度给出参考分。"],
      ["5", 72, 62, "加入", "把这条素材加入本期周报。"],
      ["6", 84, 34, "已选素材区", "显示当前已加入本期周报的素材数量和标题。"],
      ["7", 87, 62, "生成前检查", "提示素材数量、链接、审核状态是否满足生成条件。"]
    ],
    steps: [
      "候选多时先用搜索和排序，不需要从头逐条翻。",
      "评分只作参考，最终是否加入仍以本期选题需要为准。",
      "生成前检查未通过时，先按提示补素材、补链接或去审核处理。"
    ]
  },
  {
    title: "3. 模板选择：确认本次公众号样式",
    lead: "模板选择页用于决定本期公众号 HTML 的版式和颜色。确认模板后，再进入周报成稿页面。",
    image: "03-weekly-template.png",
    pins: [
      ["1", 8, 27, "模板选择菜单", "进入本次公众号 HTML 模板选择页面。"],
      ["2", 23, 22, "素材数量提示", "提醒当前已选素材是否满足成稿条件。"],
      ["3", 51, 22, "当前模板", "显示本次已经选择的模板。"],
      ["4", 86, 19, "进入周报成稿", "保存本次模板选择并进入成稿页面。"],
      ["5", 30, 56, "模板卡片", "点击切换蓝色简报、稳重报告、清爽资讯或深蓝卡片。"],
      ["6", 78, 53, "模板细调", "调整主色、边框、背景和标题色。"],
      ["7", 80, 82, "局域网使用说明", "提醒在系统配置中开启局域网访问。"]
    ],
    steps: [
      "在模板卡片中选择本期要用的公众号样式。",
      "需要微调颜色时，先在右侧保存颜色调整。",
      "点击“使用此模板，进入周报成稿”。"
    ]
  },
  {
    title: "4. 周报成稿：本次更新的核心页面",
    lead: "“周报成稿”从行业周报页拆出来，专门处理文章骨架、封面、逐段生成和最终导出。",
    image: "03-weekly-draft-top.png",
    pins: [
      ["1", 8, 25, "周报成稿菜单", "左侧新增独立入口，位于“行业周报”下方。"],
      ["2", 80, 18, "返回选题", "回到行业周报页继续调整素材。"],
      ["3", 88, 18, "更换模板", "回到模板选择页，切换本期公众号样式。"],
      ["4", 41, 33, "已选素材", "显示当前已加入本期周报的素材数量。建议 8 到 20 条。"],
      ["5", 63, 33, "待确认", "显示还需要先确认的素材数量。"],
      ["6", 82, 33, "缺少链接", "提示政策、项目等内容是否缺少原文链接。"],
      ["7", 82, 50, "查看提示", "显示当前为什么不能继续，或提示下一步操作。"],
      ["8", 84, 63, "生成文章骨架", "先生成导语、本周重点和栏目结构，再逐段完善正文。"],
      ["9", 38, 88, "段落生成方式", "可选择失败时本地兜底，或严格只使用 DeepSeek。"]
    ],
    steps: [
      "进入本页后，先看上方三项状态：已选素材、待确认、缺少链接。",
      "状态通过后，点击“生成文章骨架”。",
      "按段落生成方式逐段生成、编辑和保存。"
    ]
  },
  {
    title: "5. 周报成稿：逐段编辑和导出",
    lead: "骨架生成后，每一段都可以独立处理。运营人员可以直接修改文字，也可以让系统重新生成某一段。",
    image: "04-weekly-draft-sections.png",
    pins: [
      ["1", 25, 15, "当前模板", "显示本期已经选定的公众号样式。需要更换时回到模板选择页。"],
      ["2", 49, 43, "封面文案", "设置封面标题、副标题和日期备注。"],
      ["3", 88, 43, "保存封面", "保存封面文字。"],
      ["4", 48, 61, "段落标题", "可直接修改栏目或段落标题。"],
      ["5", 49, 75, "段落正文", "可直接编辑文字内容。"],
      ["6", 79, 92, "重新生成", "只重新生成当前段落，不影响其他段落。"],
      ["7", 85, 92, "保存", "保存当前段落的人工修改。"],
      ["8", 91, 92, "删除", "删除当前段落。"]
    ],
    steps: [
      "先用骨架确定文章结构，再逐段生成正文。",
      "某段内容不满意时，只点该段的“重新生成”，不要重新生成整篇文章。",
      "人工修改后点“保存”，最后再生成 HTML 和封面。"
    ]
  },
  {
    title: "6. 信息来源：维护网站和人工来源",
    lead: "信息来源页负责维护信源，不在这里写文章。遇到人工来源或需要客户补充的渠道，可在本页完成配置或跳转录入素材。",
    image: "05-sources.png",
    pins: [
      ["1", 78, 15, "新增信源", "添加新的公开网站、公众号或人工来源。"],
      ["2", 88, 15, "检测全部信源", "批量检测已启用来源是否还能正常读取。"],
      ["3", 32, 31, "筛选栏", "按信源类型、栏目和启用状态筛选。"],
      ["4", 55, 55, "获取方式", "区分自动采集、搜索补充和人工录入。"],
      ["5", 66, 55, "最近结果", "查看最近一次采集或检测结果。"],
      ["6", 84, 55, "编辑", "修改名称、网址、栏目和备注。"],
      ["7", 88, 55, "检测", "单独检测某一个信源。"],
      ["8", 92, 55, "停用/移除", "停用暂时不用的来源，或移除长期无效来源。"]
    ],
    steps: [
      "普通公开网站可配置为自动采集。",
      "会员单位动态、客户临时资料、内部转来的内容通常走人工录入。",
      "信源页只管来源配置；具体素材处理应进入行业周报或对应栏目。"
    ]
  },
  {
    title: "7. 审核处理：先处理风险素材",
    lead: "需要确认的素材会集中到审核处理页。处理完后，再回到周报成稿生成文章。",
    image: "06-review.png",
    pins: [
      ["1", 8, 31, "审核处理菜单", "进入集中确认页面。"],
      ["2", 42, 25, "待处理统计", "查看当前还有多少素材需要确认。"],
      ["3", 66, 44, "素材详情", "查看摘要、来源和原文链接。"],
      ["4", 75, 45, "确认可用", "确认这条素材可以进入本期文章。"],
      ["5", 82, 45, "驳回不用", "来源不清、内容不合适或不确定时驳回。"],
      ["6", 79, 18, "返回周报", "处理完成后返回周报继续成稿。"]
    ],
    steps: [
      "会员单位动态、项目线索、来源不完整的内容优先在这里处理。",
      "不能确认的素材不要勉强使用，可以驳回或回到选题页换素材。",
      "待处理数量归零后，再进入“周报成稿”。"
    ]
  },
  {
    title: "8. 成稿文件：预览和复制公众号源码",
    lead: "文章导出后，在成稿文件页查看最新 HTML，确认阅读效果，再复制源码到微信公众号后台。",
    image: "07-outputs.png",
    pins: [
      ["1", 8, 55, "成稿文件菜单", "查看所有已生成文章。"],
      ["2", 31, 28, "历史成稿", "切换查看过去生成的文章。"],
      ["3", 52, 24, "HTML 文件", "显示当前成稿文件名。"],
      ["4", 74, 24, "输出目录", "显示 HTML 文件保存位置。"],
      ["5", 87, 35, "检查结果", "提示是否可以复制使用。"],
      ["6", 87, 45, "复制源码", "复制公众号后台可用的 HTML 源码。"],
      ["7", 66, 66, "正文预览", "检查公众号阅读效果和段落层次。"]
    ],
    steps: [
      "导出后先点“查看最新输出”，确认打开的是最新文章。",
      "预览无误后，点击“复制公众号源码”。",
      "到微信公众号后台粘贴后，还需要人工预览再发布。"
    ]
  }
];

const updateItems = [
  ["新增独立“周报成稿”页面", "把文章骨架、逐段生成、模板和封面设置从选题页拆出来，页面更清晰。"],
  ["新增独立“模板选择”页面", "先选本期公众号 HTML 样式，再进入周报成稿，支持四套模板和颜色微调。"],
  ["成稿流程分阶段", "先选素材，再审核，再生成骨架，最后逐段编辑和导出。"],
  ["支持逐段生成和修改", "每段都有重新生成、保存、删除按钮，修改某一段不会影响整篇文章。"],
  ["新增失败处理模式", "可选择失败时使用本地兜底，或严格只使用 DeepSeek 生成。"],
  ["信息来源处理更清楚", "人工来源可以配置渠道，也可以跳转到对应栏目录入素材。"],
  ["成稿文件仍只输出 HTML", "最终交付给公众号后台的是桌面文件夹中的一个 HTML 文件。"]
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
  const pins = section.pins.map(([id, x, y]) => `<span class="pin" style="left:${x}%;top:${y}%;">${esc(id)}</span>`).join("\n");
  const legend = section.pins
    .map(([id, , , label, desc]) => `<li><b>${esc(id)}. ${esc(label)}</b><span>${esc(desc)}</span></li>`)
    .join("\n");
  const steps = section.steps.map((step) => `<li>${esc(step)}</li>`).join("\n");
  return `
    <section class="page guide-section">
      <header>
        <div>
          <p class="eyebrow">WindWorkflow V4 Update Guide</p>
          <h2>${esc(section.title)}</h2>
          <p>${esc(section.lead)}</p>
        </div>
        <span class="page-label">截图编号请对应下方说明</span>
      </header>
      <div class="shot-wrap">
        <img src="weekly-draft-guide-assets/${esc(section.image)}" alt="${esc(section.title)}截图">
        ${pins}
      </div>
      <div class="guide-grid">
        <div class="legend">
          <h3>按钮与区域说明</h3>
          <ol>${legend}</ol>
        </div>
        <div class="steps">
          <h3>操作顺序</h3>
          <ol>${steps}</ol>
        </div>
      </div>
    </section>`;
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

const updateList = updateItems
  .map(([title, desc]) => `<li><b>${esc(title)}</b><span>${esc(desc)}</span></li>`)
  .join("\n");

const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <title>周报成稿功能更新图文教程</title>
  <style>
    @page { size: A4 landscape; margin: 9mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: #eef4f8;
      color: #0f172a;
      font-family: "Microsoft YaHei", "PingFang SC", "Segoe UI", Arial, sans-serif;
      line-height: 1.56;
    }
    .page {
      page-break-after: always;
      min-height: 190mm;
      background: #fff;
      border: 1px solid #d8e3ee;
      border-radius: 18px;
      padding: 20px 22px;
      overflow: hidden;
    }
    .cover {
      display: grid;
      grid-template-columns: minmax(0, 1.05fr) minmax(0, .95fr);
      gap: 28px;
      align-items: center;
      background:
        radial-gradient(circle at 82% 18%, rgba(8, 145, 178, .14), transparent 32%),
        linear-gradient(145deg, #fff 0%, #f6fbff 100%);
    }
    .eyebrow {
      margin: 0 0 8px;
      color: #0891b2;
      font-size: 12px;
      font-weight: 800;
      letter-spacing: 1.5px;
      text-transform: uppercase;
    }
    h1 {
      margin: 0;
      font-size: 42px;
      line-height: 1.12;
      letter-spacing: 0;
    }
    h2 {
      margin: 0 0 8px;
      font-size: 25px;
      line-height: 1.2;
      letter-spacing: 0;
    }
    h3 {
      margin: 0 0 8px;
      font-size: 15px;
    }
    p {
      margin: 0;
      color: #475569;
      font-size: 14px;
    }
    .cover-lead {
      margin-top: 16px;
      max-width: 620px;
      font-size: 16px;
    }
    .update-card {
      margin-top: 22px;
      border: 1px solid #d8e3ee;
      border-left: 5px solid #0891b2;
      border-radius: 16px;
      padding: 16px 18px;
      background: rgba(255,255,255,.86);
    }
    .flow-list,
    .update-list {
      margin: 0;
      padding: 0;
      list-style: none;
      display: grid;
      gap: 10px;
    }
    .flow-list li,
    .update-list li {
      padding: 12px 14px;
      border: 1px solid #dbe7f1;
      border-radius: 14px;
      background: #fbfdff;
      color: #475569;
      font-size: 13px;
    }
    .flow-list b,
    .update-list b {
      display: block;
      color: #0f172a;
      margin-bottom: 3px;
      font-size: 15px;
    }
    .flow-list span,
    .update-list span {
      display: block;
    }
    header {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 260px;
      gap: 16px;
      align-items: end;
      margin-bottom: 12px;
    }
    header p:not(.eyebrow) {
      margin-bottom: 0;
    }
    .page-label {
      justify-self: end;
      border: 1px solid #cfe6f0;
      border-radius: 999px;
      padding: 8px 12px;
      color: #0b7897;
      background: #effafe;
      font-size: 12px;
      font-weight: 700;
    }
    .shot-wrap {
      position: relative;
      border: 1px solid #cad8e7;
      border-radius: 14px;
      overflow: hidden;
      background: #f3f7fb;
      box-shadow: 0 16px 30px rgba(15, 23, 42, .10);
    }
    .shot-wrap img {
      display: block;
      width: 100%;
      height: auto;
    }
    .pin {
      position: absolute;
      transform: translate(-50%, -50%);
      width: 27px;
      height: 27px;
      border-radius: 999px;
      background: #0891b2;
      color: #fff;
      border: 3px solid #fff;
      box-shadow: 0 7px 15px rgba(8, 145, 178, .36);
      font-size: 13px;
      font-weight: 800;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .guide-grid {
      display: grid;
      grid-template-columns: minmax(0, 1.1fr) minmax(0, .9fr);
      gap: 12px;
      margin-top: 12px;
    }
    .legend,
    .steps {
      padding: 12px 14px;
      border: 1px solid #dbe6f2;
      border-radius: 14px;
      background: #fbfdff;
    }
    .legend ol,
    .steps ol {
      margin: 0;
      padding-left: 0;
      list-style: none;
      display: grid;
      gap: 7px 12px;
    }
    .legend ol {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .legend li,
    .steps li {
      break-inside: avoid;
      font-size: 12px;
      color: #52637a;
    }
    .legend b {
      display: block;
      color: #0f172a;
      font-size: 13px;
      margin-bottom: 1px;
    }
    .steps li {
      position: relative;
      padding-left: 22px;
    }
    .steps li::before {
      content: "";
      position: absolute;
      left: 0;
      top: 7px;
      width: 9px;
      height: 9px;
      border-radius: 999px;
      background: #0891b2;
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
      <h1>周报成稿功能更新<br>客户图文教程</h1>
      <p class="cover-lead">本教程用于说明本次更新后的页面分工和日常操作方式。重点功能是新增“模板选择”和“周报成稿”页面：先在“行业周报”选好素材，再选择本期公众号模板，最后生成骨架、逐段编辑并导出 HTML。</p>
      <div class="update-card">
        <h3>本次更新重点</h3>
        <ol class="update-list">${updateList}</ol>
      </div>
    </div>
    <div>
      <h3>推荐操作顺序</h3>
      <ol class="flow-list">
        <li><b>1. 行业周报</b><span>采集公开信息，筛选并加入本期素材。</span></li>
        <li><b>2. 审核处理</b><span>确认需要人工判断的素材，驳回不适合内容。</span></li>
        <li><b>3. 模板选择</b><span>选择本次公众号 HTML 模板和基础颜色。</span></li>
        <li><b>4. 周报成稿</b><span>生成文章骨架，逐段生成、编辑和保存。</span></li>
        <li><b>5. 成稿文件</b><span>预览 HTML，复制公众号源码到微信后台。</span></li>
      </ol>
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

