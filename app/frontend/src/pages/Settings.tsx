import { FormEvent, useEffect, useState } from "react";
import { apiClient } from "../api/client";
import type { AppConfig } from "../api/types";
import { Button } from "../components/Button";
import { Notice } from "../components/Notice";
import { StatusBadge } from "../components/StatusBadge";

type ConfigForm = {
  organizationName: string;
  accountName: string;
  desktopOutputDir: string;
  apiBase: string;
  model: string;
  apiKey: string;
  temperature: number;
  tavilyEnabled: boolean;
  tavilyApiKey: string;
  tavilySearchDepth: "basic" | "advanced";
  tavilyMaxResults: number;
  tone: string;
  forbiddenWords: string;
  riskRules: string;
  lanAccess: boolean;
};

const emptyForm: ConfigForm = {
  organizationName: "",
  accountName: "",
  desktopOutputDir: "",
  apiBase: "",
  model: "",
  apiKey: "",
  temperature: 0.2,
  tavilyEnabled: true,
  tavilyApiKey: "",
  tavilySearchDepth: "advanced",
  tavilyMaxResults: 8,
  tone: "",
  forbiddenWords: "",
  riskRules: "",
  lanAccess: false
};

function configToForm(config: AppConfig): ConfigForm {
  return {
    organizationName: config.organizationName,
    accountName: config.accountName,
    desktopOutputDir: config.desktopOutputDir,
    apiBase: config.model.apiBase,
    model: config.model.model,
    apiKey: "",
    temperature: config.model.temperature,
    tavilyEnabled: config.research?.tavilyEnabled !== false,
    tavilyApiKey: "",
    tavilySearchDepth: config.research?.tavilySearchDepth || "advanced",
    tavilyMaxResults: config.research?.tavilyMaxResults || 8,
    tone: config.rules.tone,
    forbiddenWords: config.rules.forbiddenWords.join("\n"),
    riskRules: config.rules.riskRules.join("\n"),
    lanAccess: Boolean(config.network?.lanAccess)
  };
}

export function Settings() {
  const [form, setForm] = useState<ConfigForm>(emptyForm);
  const [hasApiKey, setHasApiKey] = useState(false);
  const [hasTavilyApiKey, setHasTavilyApiKey] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testingTavily, setTestingTavily] = useState(false);
  const [clearingKey, setClearingKey] = useState(false);
  const [clearingTavilyKey, setClearingTavilyKey] = useState(false);
  const [folderLoading, setFolderLoading] = useState(false);
  const [notice, setNotice] = useState<{ tone: "success" | "danger" | "warning" | "info"; title: string; message: string } | null>(null);

  const load = async () => {
    setLoading(true);
    const result = await apiClient.getConfig();
    if (result.ok && result.data) {
      setForm(configToForm(result.data));
      setHasApiKey(result.data.model.hasApiKey);
      setHasTavilyApiKey(Boolean(result.data.research?.hasTavilyApiKey));
    } else {
      setNotice({ tone: "danger", title: "加载失败", message: result.error ?? "未知错误" });
    }
    setLoading(false);
  };

  useEffect(() => {
    void load();
  }, []);

  const save = async (event?: FormEvent, clearApiKey = false) => {
    event?.preventDefault();
    if (clearApiKey) setClearingKey(true);
    else setSaving(true);
    const result = await apiClient.saveConfig({
      config: {
        organizationName: form.organizationName,
        accountName: form.accountName,
        desktopOutputDir: form.desktopOutputDir,
        model: {
          apiBase: form.apiBase,
          model: form.model,
          apiKey: form.apiKey || undefined,
          temperature: Number(form.temperature)
        },
        research: {
          tavilyEnabled: form.tavilyEnabled,
          tavilyApiKey: form.tavilyApiKey || undefined,
          tavilySearchDepth: form.tavilySearchDepth,
          tavilyMaxResults: Number(form.tavilyMaxResults)
        },
        rules: {
          tone: form.tone,
          forbiddenWords: form.forbiddenWords.split("\n").map((item) => item.trim()).filter(Boolean),
          riskRules: form.riskRules.split("\n").map((item) => item.trim()).filter(Boolean)
        },
        network: {
          lanAccess: form.lanAccess,
          host: form.lanAccess ? "0.0.0.0" : "127.0.0.1"
        }
      },
      clearApiKey,
      clearTavilyKey: false
    });
    if (result.ok && result.data) {
      setNotice({ tone: "success", title: clearApiKey ? "API Key 已清除" : "配置已保存", message: result.data.config.model.model });
      setHasApiKey(result.data.config.model.hasApiKey);
      setHasTavilyApiKey(Boolean(result.data.config.research?.hasTavilyApiKey));
      setForm(configToForm(result.data.config));
    } else {
      setNotice({ tone: "danger", title: clearApiKey ? "清除失败" : "保存失败", message: result.error ?? "未知错误" });
    }
    setClearingKey(false);
    setSaving(false);
  };

  const clearTavilyKey = async () => {
    setClearingTavilyKey(true);
    const result = await apiClient.saveConfig({
      config: {
        research: {
          tavilyEnabled: form.tavilyEnabled,
          tavilySearchDepth: form.tavilySearchDepth,
          tavilyMaxResults: Number(form.tavilyMaxResults)
        }
      },
      clearApiKey: false,
      clearTavilyKey: true
    });
    if (result.ok && result.data) {
      setNotice({ tone: "success", title: "Tavily Key 已清除", message: "公开搜索补充会在未配置 Key 时自动跳过。" });
      setHasTavilyApiKey(Boolean(result.data.config.research?.hasTavilyApiKey));
      setForm(configToForm(result.data.config));
    } else {
      setNotice({ tone: "danger", title: "清除 Tavily Key 失败", message: result.error ?? "未知错误" });
    }
    setClearingTavilyKey(false);
  };

  const testModel = async () => {
    setTesting(true);
    const result = await apiClient.testModel({ apiBase: form.apiBase, model: form.model, apiKey: form.apiKey || undefined });
    if (result.ok && result.data) {
      setNotice({ tone: "success", title: "模型连接正常", message: result.data.message });
    } else {
      setNotice({ tone: "danger", title: "模型测试失败", message: result.error ?? "未知错误" });
    }
    setTesting(false);
  };

  const testTavily = async () => {
    setTestingTavily(true);
    const result = await apiClient.testTavily({
      tavilyApiKey: form.tavilyApiKey || undefined,
      tavilyEnabled: form.tavilyEnabled,
      tavilySearchDepth: form.tavilySearchDepth,
      tavilyMaxResults: Number(form.tavilyMaxResults)
    });
    if (result.ok && result.data) {
      setNotice({ tone: "success", title: "Tavily 连接正常", message: result.data.message });
    } else {
      setNotice({ tone: "danger", title: "Tavily 测试失败", message: result.error ?? "未知错误" });
    }
    setTestingTavily(false);
  };

  const openFolder = async () => {
    setFolderLoading(true);
    const result = await apiClient.openOutputFolder();
    if (result.ok && result.data) setNotice({ tone: "success", title: "已打开桌面输出文件夹", message: result.data.dir });
    else setNotice({ tone: "danger", title: "打开失败", message: result.error ?? "未知错误" });
    setFolderLoading(false);
  };

  if (loading) return <div className="hero-skeleton" />;

  return (
    <div className="page-stack settings-page">
      <section className="toolbar-row">
        <div>
          <p className="eyebrow">System settings</p>
          <h2>系统配置</h2>
          <p>配置组织、公众号、输出目录、模型连接与默认审核规则。API Key 由本地后端保存，前端只显示连接状态。</p>
        </div>
        <div className="toolbar-actions">
          <Button loading={folderLoading} variant="soft" onClick={openFolder}>{folderLoading ? "正在打开" : "打开桌面输出文件夹"}</Button>
        </div>
      </section>

      {notice ? <Notice tone={notice.tone} title={notice.title} message={notice.message} /> : null}

      <form className="settings-grid" onSubmit={(event) => save(event, false)}>
        <section className="panel-card form-panel">
          <div className="panel-title-row">
            <div>
              <p className="eyebrow">Organization</p>
              <h2>基础信息</h2>
            </div>
            <StatusBadge value="ok" />
          </div>
          <label className="form-field"><span>组织名称</span><input value={form.organizationName} onChange={(event) => setForm({ ...form, organizationName: event.target.value })} /></label>
          <label className="form-field"><span>公众号名称</span><input value={form.accountName} onChange={(event) => setForm({ ...form, accountName: event.target.value })} /></label>
          <label className="form-field"><span>输出目录</span><input value={form.desktopOutputDir} onChange={(event) => setForm({ ...form, desktopOutputDir: event.target.value })} /></label>
          <label className="switch-line"><input type="checkbox" checked={form.lanAccess} onChange={(event) => setForm({ ...form, lanAccess: event.target.checked })} /><span>允许局域网电脑访问（保存后重启生效）</span></label>
          <p className="muted-text">开启后，其他同一局域网电脑可访问 http://主机局域网IP:8773。首次启动时如 Windows 防火墙提示，请选择允许专用网络访问。</p>
        </section>

        <section className="panel-card form-panel">
          <div className="panel-title-row">
            <div>
              <p className="eyebrow">Model</p>
              <h2>模型连接</h2>
            </div>
            <StatusBadge value={hasApiKey ? "ok" : "warning"} />
          </div>
          <label className="form-field"><span>API Base</span><input value={form.apiBase} onChange={(event) => setForm({ ...form, apiBase: event.target.value })} /></label>
          <label className="form-field"><span>模型名</span><input value={form.model} onChange={(event) => setForm({ ...form, model: event.target.value })} /></label>
          <label className="form-field"><span>API Key</span><input type="password" value={form.apiKey} onChange={(event) => setForm({ ...form, apiKey: event.target.value })} placeholder={hasApiKey ? "已保存 Key，留空则继续使用" : "输入后保存"} /></label>
          <label className="form-field"><span>Temperature：{form.temperature}</span><input type="range" min="0" max="1" step="0.1" value={form.temperature} onChange={(event) => setForm({ ...form, temperature: Number(event.target.value) })} /></label>
          <div className="button-cluster">
            <Button type="button" loading={testing} onClick={testModel}>{testing ? "正在测试模型" : "测试模型连接"}</Button>
            <Button type="button" variant="danger" loading={clearingKey} onClick={() => save(undefined, true)}>{clearingKey ? "正在清除" : "清除 API Key"}</Button>
          </div>
        </section>

        <section className="panel-card form-panel">
          <div className="panel-title-row">
            <div>
              <p className="eyebrow">Search</p>
              <h2>Tavily 搜索补充</h2>
            </div>
            <StatusBadge value={hasTavilyApiKey ? "ok" : "warning"} />
          </div>
          <label className="switch-line"><input type="checkbox" checked={form.tavilyEnabled} onChange={(event) => setForm({ ...form, tavilyEnabled: event.target.checked })} /><span>启用 Tavily 公开搜索补充</span></label>
          <label className="form-field"><span>Tavily API Key</span><input type="password" value={form.tavilyApiKey} onChange={(event) => setForm({ ...form, tavilyApiKey: event.target.value })} placeholder={hasTavilyApiKey ? "已保存 Tavily Key，留空则继续使用" : "输入后保存"} /></label>
          <label className="form-field">
            <span>搜索强度</span>
            <select value={form.tavilySearchDepth} onChange={(event) => setForm({ ...form, tavilySearchDepth: event.target.value as "basic" | "advanced" })}>
              <option value="advanced">高级搜索</option>
              <option value="basic">基础搜索</option>
            </select>
          </label>
          <label className="form-field"><span>每组最多返回 {form.tavilyMaxResults} 条</span><input type="range" min="3" max="15" step="1" value={form.tavilyMaxResults} onChange={(event) => setForm({ ...form, tavilyMaxResults: Number(event.target.value) })} /></label>
          <div className="button-cluster">
            <Button type="button" loading={testingTavily} onClick={testTavily}>{testingTavily ? "正在测试 Tavily" : "测试 Tavily 连接"}</Button>
            <Button type="button" variant="danger" loading={clearingTavilyKey} onClick={clearTavilyKey}>{clearingTavilyKey ? "正在清除" : "清除 Tavily Key"}</Button>
          </div>
          <p className="muted-text">Tavily 只用于采集公开信息时补充搜索结果。未配置 Key 时，固定信源、手动添加素材和 DeepSeek 写作仍可继续使用。</p>
        </section>

        <section className="panel-card form-panel rules-panel">
          <div className="panel-title-row">
            <div>
              <p className="eyebrow">Rules</p>
              <h2>默认规则</h2>
            </div>
            <span className="tag">生成前检查会重复执行</span>
          </div>
          <label className="form-field"><span>文风口径</span><textarea rows={4} value={form.tone} onChange={(event) => setForm({ ...form, tone: event.target.value })} /></label>
          <label className="form-field"><span>禁用词（一行一个）</span><textarea rows={5} value={form.forbiddenWords} onChange={(event) => setForm({ ...form, forbiddenWords: event.target.value })} /></label>
          <label className="form-field"><span>审核规则（一行一个）</span><textarea rows={5} value={form.riskRules} onChange={(event) => setForm({ ...form, riskRules: event.target.value })} /></label>
        </section>

        <section className="panel-card save-panel">
          <p className="eyebrow">Save</p>
          <h2>保存配置</h2>
          <p>保存后会写入本地配置文件。留空 API Key 会继续使用已保存的 Key。</p>
          <Button variant="primary" loading={saving} type="submit">{saving ? "正在保存配置" : "保存配置"}</Button>
        </section>
      </form>
    </div>
  );
}
