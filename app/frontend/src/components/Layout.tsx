import { useState, type ReactNode } from "react";
import {
  BarChart3,
  BookOpen,
  ClipboardCheck,
  ClipboardList,
  Download,
  FileCheck2,
  FileText,
  Gauge,
  Globe2,
  History,
  LayoutTemplate,
  Newspaper,
  Search,
  Settings,
  ShieldCheck,
  UsersRound
} from "lucide-react";
import type { Health } from "../api/types";
import { Button } from "./Button";
import { StatusBadge } from "./StatusBadge";

export type NavItem = {
  path: string;
  label: string;
  description: string;
  icon: typeof Gauge;
};

const groups: Array<{ title: string; items: NavItem[] }> = [
  {
    title: "工作流",
    items: [
      { path: "/", label: "首页", description: "工作台总览", icon: Gauge },
      { path: "/weekly", label: "行业周报", description: "周报流程", icon: ClipboardList },
      { path: "/weekly-template", label: "模板选择", description: "版式和封面", icon: LayoutTemplate },
      { path: "/weekly-draft", label: "周报成稿", description: "骨架与段落", icon: FileText },
      { path: "/review", label: "审核处理", description: "确认素材", icon: ClipboardCheck },
      { path: "/sources", label: "信息来源", description: "网站和公众号", icon: Globe2 },
      { path: "/search-keywords", label: "搜索关键词", description: "采集关键词", icon: Search },
      { path: "/members", label: "会员动态", description: "录入工单", icon: UsersRound },
      { path: "/policies", label: "政策标准", description: "政策和认证", icon: ShieldCheck },
      { path: "/projects", label: "项目招投标", description: "项目线索", icon: FileCheck2 },
      { path: "/reports", label: "技术报告", description: "论文和报告", icon: BookOpen },
      { path: "/tasks", label: "运行记录", description: "每一步结果", icon: History },
      { path: "/outputs", label: "成稿文件", description: "复制到公众号", icon: Download }
    ]
  }
];

const utilityItems: NavItem[] = [
  { path: "/settings", label: "系统配置", description: "模型和输出目录", icon: Settings }
];

export function getNavTitle(path: string) {
  return [...groups.flatMap((group) => group.items), ...utilityItems].find((item) => item.path === path)?.label ?? "总览";
}

export function Layout({ currentPath, onNavigate, health, children }: { currentPath: string; onNavigate: (path: string) => void; health?: Health; children: ReactNode }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const navigate = (path: string) => {
    onNavigate(path);
    setMobileMenuOpen(false);
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <button className="brand-block" onClick={() => navigate("/")}>
          <span className="brand-mark"><BarChart3 size={18} strokeWidth={1.9} /></span>
          <span>
            <strong>风能公众号助手</strong>
            <small>内容工作流控制台</small>
          </span>
        </button>
        <button className="mobile-menu-toggle" onClick={() => setMobileMenuOpen((open) => !open)}>
          {mobileMenuOpen ? "收起菜单" : `菜单：${getNavTitle(currentPath)}`}
        </button>

        <nav className={`nav-groups ${mobileMenuOpen ? "mobile-open" : ""}`} aria-label="主菜单">
          {groups.map((group) => (
            <section key={group.title} className="nav-group">
              <h3>{group.title}</h3>
              {group.items.map((item) => (
                <NavButton key={item.path} item={item} active={currentPath === item.path} onNavigate={navigate} />
              ))}
            </section>
          ))}
        </nav>

        <div className={`sidebar-bottom ${mobileMenuOpen ? "mobile-open" : ""}`}>
          {utilityItems.map((item) => (
            <NavButton key={item.path} item={item} active={currentPath === item.path} onNavigate={navigate} />
          ))}
          <div className="sidebar-footer">
            <div>
              <span>本地服务</span>
              <strong>{health?.port ?? 8773}</strong>
            </div>
            <StatusBadge value={health?.ok ? "ok" : "unknown"} />
          </div>
        </div>
      </aside>

      <main className="main-shell">
        <header className="topbar">
          <div>
            <p className="eyebrow">Wind Equipment Publishing Workflow</p>
            <h1>{getNavTitle(currentPath)}</h1>
          </div>
          <div className="topbar-actions">
            <div className="model-pill">
              <Newspaper size={16} />
              <div>
                <small>当前系统</small>
                <strong>本地后端 / DeepSeek</strong>
              </div>
            </div>
            <Button variant="soft" onClick={() => navigate("/weekly")}>进入周报</Button>
            <Button variant="secondary" onClick={() => navigate("/outputs")}>最新成稿</Button>
          </div>
        </header>
        {children}
      </main>
    </div>
  );
}

function NavButton({ item, active, onNavigate }: { item: NavItem; active: boolean; onNavigate: (path: string) => void }) {
  const Icon = item.icon;
  return (
    <button
      className={`nav-item ${active ? "active" : ""}`}
      onClick={() => onNavigate(item.path)}
    >
      <span className="nav-icon"><Icon size={17} strokeWidth={1.75} /></span>
      <span className="nav-copy">
        <strong>{item.label}</strong>
        <small>{item.description}</small>
      </span>
    </button>
  );
}
