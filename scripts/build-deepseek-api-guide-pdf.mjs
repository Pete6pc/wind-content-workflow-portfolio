import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), "..");
const DOCS_DIR = path.join(ROOT, "docs");
const ASSET_DIR = path.join(DOCS_DIR, "deepseek-api-guide-assets");
const HTML_PATH = path.join(DOCS_DIR, "DeepSeek API 获取与配置图文教程.html");
const PDF_PATH = path.join(DOCS_DIR, "DeepSeek API 获取与配置图文教程.pdf");
const DOWNLOADS_PDF_PATH = path.join(
  process.env.USERPROFILE || "C:\\Users\\admin",
  "Downloads",
  "DeepSeek API 获取与配置图文教程.pdf",
);

const sections = [
  {
    title: "1. 打开 DeepSeek 官方入口",
    lead:
      "先进入 DeepSeek 官方 API 文档或开放平台。文档页用于确认模型名称和接口地址，开放平台用于登录、创建 API Key、充值和查看用量。",
    image: "00-quickstart.png",
    pins: [
      ["1", 83, 2.5, "DeepSeek Platform", "从官方文档右上角进入开放平台。"],
      ["2", 45, 25, "接口地址", "DeepSeek 兼容 OpenAI 调用方式；本系统配置页使用 https://api.deepseek.com/v1。"],
      ["3", 41, 37, "模型名称", "本项目当前使用 deepseek-v4-pro。"],
      ["4", 39, 35, "API Key 入口", "点击 API key 链接或开放平台侧边栏进入创建页面。"],
    ],
    steps: [
      "官方文档地址：https://api-docs.deepseek.com/zh-cn/api/deepseek-api",
      "开放平台地址：https://platform.deepseek.com",
      "客户电脑上只需要保存自己创建的 Key，不要使用别人的 Key。",
    ],
  },
  {
    title: "2. 登录 DeepSeek 开放平台",
    lead:
      "使用客户自己的手机号、邮箱或 Google 账号登录。若页面要求绑定邮箱或验证码，由客户按页面提示完成。",
    image: "02-platform-home.png",
    pins: [
      ["1", 50, 41, "账号输入框", "填写手机号或邮箱地址。"],
      ["2", 50, 47, "密码输入框", "填写 DeepSeek 账号密码。"],
      ["3", 50, 59, "登录按钮", "登录后进入开放平台后台。"],
      ["4", 27, 92, "Cookie 设置", "按客户习惯选择即可，不影响 API Key 创建流程。"],
    ],
    steps: [
      "不要让客户把账号密码发给任何人。",
      "如出现绑定邮箱弹窗，按 DeepSeek 页面要求绑定即可。",
      "登录成功后，进入左侧菜单的 API keys 页面。",
    ],
  },
  {
    title: "3. 创建 API Key",
    lead:
      "进入 API keys 页面后，点击“创建 API key”。生成后的完整 Key 只在创建时显示一次，复制后立即保存到客户本机或客户指定的密码管理方式里。",
    image: "02-api-keys-logged-in-redacted.png",
    pins: [
      ["1", 3.5, 11.5, "API keys 菜单", "左侧菜单进入 Key 管理页面。"],
      ["2", 39, 30, "Key 列表", "教程中已遮盖，客户页面会显示自己的 Key 列表。"],
      ["3", 39, 37, "创建 API key", "点击后按页面提示输入名称，例如 WindWorkflowV4。"],
    ],
    steps: [
      "创建名称建议填写：WindWorkflowV4，方便以后识别用途。",
      "复制完整 Key 后不要发到微信、邮件、群聊或截图里。",
      "如果 Key 丢失，不能再次查看明文，只能删除旧 Key 后重新创建。",
    ],
  },
  {
    title: "4. 检查余额和用量",
    lead:
      "API 调用需要账户有可用余额。余额不足时，公众号助手会出现模型连接失败、生成质量下降或切换本地模板兜底的情况。",
    image: "03-usage-logged-in-redacted.png",
    pins: [
      ["1", 3.5, 8.5, "用量信息", "查看当前余额、月度消耗和调用记录。"],
      ["2", 39, 20, "余额区域", "教程中已遮盖，客户以自己的页面金额为准。"],
      ["3", 73, 23, "导出", "需要内部留档时可导出用量。"],
      ["4", 50, 49, "调用记录", "可用来判断是否已经产生 API 调用。"],
    ],
    steps: [
      "首次配置前，建议先确认账户有余额。",
      "如果系统测试连接失败，先检查 Key 是否正确，再检查余额是否足够。",
      "用量页面的数据可能有几分钟延迟，这是平台正常现象。",
    ],
  },
  {
    title: "5. 充值 API 余额",
    lead:
      "进入“充值”页面，选择金额和支付方式完成充值。充值金额只用于 API 服务，不等同于 DeepSeek 网页或 App 对话会员。",
    image: "04-top-up-logged-in-redacted.png",
    pins: [
      ["1", 3.5, 14, "充值菜单", "左侧进入充值页面。"],
      ["2", 43, 18, "充值金额", "选择常用金额或自定义金额。"],
      ["3", 47, 25, "支付方式", "按客户实际情况选择支付宝或微信支付。"],
      ["4", 48, 35, "去支付", "确认金额后再点击。"],
    ],
    steps: [
      "充值前确认登录的是客户自己的 DeepSeek 账号。",
      "如果客户公司需要报销，先和客户确认充值金额、发票和付款主体。",
      "充值完成后回到用量信息页确认余额。",
    ],
  },
  {
    title: "6. 配置到公众号助手",
    lead:
      "在公众号助手左侧进入“系统配置”，把 DeepSeek 的 API Base、模型名和 API Key 填入模型连接区域，测试通过后保存配置。",
    image: "05-wind-settings-raw.png",
    pins: [
      ["1", 8, 92, "系统配置", "左侧菜单进入配置页。"],
      ["2", 68, 30, "API Base", "填写 https://api.deepseek.com/v1。"],
      ["3", 68, 36, "模型名", "填写 deepseek-v4-pro。"],
      ["4", 68, 42, "API Key", "粘贴刚刚创建的 Key；页面不会回显明文。"],
      ["5", 56, 53, "测试模型连接", "保存前后都可以测试连接是否正常。"],
      ["6", 74, 72, "保存配置", "修改后必须点击保存配置。"],
    ],
    steps: [
      "API Base：填 https://api.deepseek.com/v1",
      "模型名：填 deepseek-v4-pro",
      "API Key：粘贴 DeepSeek 开放平台新创建的完整 Key。",
      "点击“测试模型连接”，显示正常后点击“保存配置”。",
    ],
  },
  {
    title: "7. 交付前安全检查",
    lead:
      "API Key 属于客户账号的调用凭证。配置完成后，只确认系统能正常使用，不要在教程、聊天记录、截图或交付包里留下 Key 明文。",
    checklist: [
      "Key 只保存在客户电脑本地配置里。",
      "不要把含有 data/config.json 的真实配置打包发给外部人员。",
      "截图教程中不要出现完整 Key、余额截图或客户手机号。",
      "如果 Key 被泄露，立即在 DeepSeek API keys 页面删除旧 Key 并重新创建。",
      "交付前在公众号助手里运行一次“测试模型连接”，再生成一篇测试文章。",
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
        <p class="eyebrow">DeepSeek API Guide</p>
        <h2>${esc(section.title)}</h2>
        <p>${esc(section.lead)}</p>
      </header>
      <div class="shot-wrap">
        <img src="deepseek-api-guide-assets/${esc(section.image)}" alt="${esc(section.title)}截图">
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

function checklistSection(section) {
  const items = section.checklist.map((item) => `<li>${esc(item)}</li>`).join("\n");
  return `
    <section class="page checklist-page">
      <p class="eyebrow">DeepSeek API Guide</p>
      <h2>${esc(section.title)}</h2>
      <p>${esc(section.lead)}</p>
      <ol class="checklist">${items}</ol>
      <div class="safe-note">
        <b>交付边界</b>
        <span>本教程只说明如何由客户自行获取和配置 API Key。实际 Key 明文不进入教程、不进入交付包，也不需要发给实施人员。</span>
      </div>
    </section>`;
}

const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <title>DeepSeek API 获取与配置图文教程</title>
  <style>
    @page { size: A4; margin: 10mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: #eef4fb;
      color: #101828;
      font-family: "Microsoft YaHei", "PingFang SC", "Segoe UI", Arial, sans-serif;
      line-height: 1.62;
    }
    .page {
      page-break-after: always;
      min-height: 277mm;
      background: #fff;
      border: 1px solid #d9e4f0;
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
        radial-gradient(circle at 80% 15%, rgba(9, 150, 210, .16), transparent 32%),
        linear-gradient(145deg, #fff 0%, #f5faff 100%);
    }
    .eyebrow {
      margin: 0 0 8px;
      color: #0a77a8;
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
      color: #485b75;
      font-size: 15px;
    }
    .cover-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px;
      margin-top: 8px;
    }
    .cover-card {
      border: 1px solid #d6e5f4;
      border-left: 5px solid #0b87bd;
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
      border: 1px solid #c8d8e9;
      border-radius: 14px;
      overflow: hidden;
      background: #f1f6fb;
      box-shadow: 0 18px 34px rgba(22, 38, 54, .10);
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
      background: #0795d2;
      color: #fff;
      border: 3px solid #fff;
      box-shadow: 0 6px 14px rgba(7, 149, 210, .34);
      font-size: 14px;
      font-weight: 800;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .legend,
    .steps,
    .safe-note {
      margin-top: 14px;
      padding: 14px 16px;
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
    .checklist {
      margin: 22px 0 0;
      padding: 0;
      list-style: none;
      display: grid;
      gap: 14px;
    }
    .checklist li {
      padding: 15px 16px 15px 48px;
      border: 1px solid #d8e5f2;
      border-radius: 14px;
      background: #fbfdff;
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
      background: #e8f7ef;
      color: #0a8f4d;
      display: grid;
      place-items: center;
      font-weight: 800;
    }
    .safe-note {
      border-left: 5px solid #0b87bd;
      background: #f3f9fd;
      display: grid;
      gap: 6px;
    }
    .safe-note span {
      color: #52637a;
      font-size: 14px;
    }
    @media print {
      body { background: #fff; }
      .page { border-radius: 0; border: none; min-height: auto; }
    }
  </style>
</head>
<body>
  <section class="page cover">
    <p class="eyebrow">DeepSeek API Guide</p>
    <h1>DeepSeek API 获取与配置图文教程</h1>
    <p>本教程用于指导客户自行登录 DeepSeek 开放平台、创建 API Key、确认余额，并把 Key 配置到“风能公众号助手”的系统配置页中。</p>
    <div class="cover-grid">
      <div class="cover-card"><b>1. 登录平台</b><span>进入 DeepSeek 开放平台，使用客户自己的账号登录。</span></div>
      <div class="cover-card"><b>2. 创建 Key</b><span>在 API keys 页面创建新的 API Key，并只在创建时复制保存。</span></div>
      <div class="cover-card"><b>3. 充值检查</b><span>确认账户余额和调用记录，避免因余额不足导致生成失败。</span></div>
      <div class="cover-card"><b>4. 配置测试</b><span>在公众号助手中填写接口地址、模型名和 Key，测试通过后保存。</span></div>
    </div>
    <div class="safe-note">
      <b>安全提示</b>
      <span>API Key 不要截图、不要发群聊、不要放进交付包。教程截图中涉及账号信息的位置已遮盖。</span>
    </div>
  </section>
  ${sections.map((section) => section.checklist ? checklistSection(section) : screenshotSection(section)).join("\n")}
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

try {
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
} catch (error) {
  console.log(`HTML: ${HTML_PATH}`);
  throw error;
}

