import { Avatar, Breadcrumb, Button, Dropdown, Layout, Space, Tag, Tooltip } from "antd";
import {
  MenuOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  UserOutlined,
  LogoutOutlined,
  SettingOutlined,
  SunOutlined,
  MoonOutlined,
} from "@ant-design/icons";
import { useAuth } from "@/hooks/useAuth";
import { useTheme } from "@/context/ThemeContext";
import { useLocation, useNavigate } from "react-router-dom";

interface BreadcrumbMeta {
  group: string;
  title: string;
  parentPath?: string;
  parentTitle?: string;
}

function resolveRouteMeta(pathname: string): BreadcrumbMeta {
  if (pathname === "/admin") return { group: "系统运维", title: "仪表盘" };
  if (pathname === "/admin/users") return { group: "系统运维", title: "用户管理" };
  if (pathname.startsWith("/admin/users/")) {
    return { group: "系统运维", parentPath: "/admin/users", parentTitle: "用户管理", title: "用户详情" };
  }
  if (pathname.startsWith("/admin/messages/")) {
    return { group: "系统运维", parentPath: "/admin/users", parentTitle: "用户管理", title: "消息记录" };
  }
  if (pathname === "/admin/events") return { group: "系统运维", title: "事件日志" };
  if (pathname === "/admin/cluster") return { group: "系统运维", title: "集群监控" };
  if (pathname === "/admin/metrics") return { group: "系统运维", title: "系统指标" };
  if (pathname.startsWith("/chat")) return { group: "工作空间", title: "聊天" };
  if (pathname === "/contacts") return { group: "工作空间", title: "联系人" };
  if (pathname.startsWith("/channels/")) {
    return { group: "工作空间", parentPath: "/contacts", parentTitle: "联系人", title: "频道管理" };
  }
  if (pathname === "/raft") return { group: "工作空间", title: "Raft 数据库" };
  if (pathname === "/settings") return { group: "账户", title: "个人设置" };
  return { group: "turntf", title: "控制台" };
}

const ROLE_LABELS: Record<string, string> = {
  super_admin: "超管",
  admin: "管理员",
  user: "用户",
  channel: "频道",
  broadcast: "广播",
  node: "节点",
};

export function Header({
  compact,
  collapsed,
  onToggleCollapsed,
  onOpenNavigation,
}: {
  compact: boolean;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onOpenNavigation: () => void;
}) {
  const { user, logout } = useAuth();
  const { isDark, toggleMode } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const meta = resolveRouteMeta(location.pathname);

  const breadcrumbItems = [
    { title: meta.group },
    ...(meta.parentTitle && meta.parentPath
      ? [{ title: <a onClick={() => navigate(meta.parentPath!)}>{meta.parentTitle}</a> }]
      : []),
    { title: meta.title },
  ];

  const menuItems = {
    items: [
      {
        key: "settings",
        icon: <SettingOutlined />,
        label: "个人设置",
        onClick: () => navigate("/settings"),
      },
      {
        key: "theme",
        icon: isDark ? <SunOutlined /> : <MoonOutlined />,
        label: isDark ? "切换浅色模式" : "切换暗色模式",
        onClick: toggleMode,
      },
      { type: "divider" as const },
      {
        key: "logout",
        icon: <LogoutOutlined />,
        label: "登出",
        danger: true,
        onClick: logout,
      },
    ],
  };

  const initial = user?.username?.trim()?.charAt(0)?.toUpperCase();

  return (
    <Layout.Header className={compact ? "app-header app-header-compact" : "app-header"}>
      <div className="app-header-left">
        {compact ? (
          <Tooltip title="打开导航">
            <Button type="text" icon={<MenuOutlined />} aria-label="打开导航" onClick={onOpenNavigation} />
          </Tooltip>
        ) : (
          <Tooltip title={collapsed ? "展开侧边栏" : "收起侧边栏"}>
            <Button
              type="text"
              icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
              aria-label={collapsed ? "展开侧边栏" : "收起侧边栏"}
              onClick={onToggleCollapsed}
            />
          </Tooltip>
        )}
        {compact ? (
          <span className="app-header-mobile-title">{meta.title}</span>
        ) : (
          <Breadcrumb items={breadcrumbItems} className="app-header-breadcrumb" />
        )}
      </div>

      <Space size={8} align="center" className="app-header-right">
        {!compact && user && (
          <Tag bordered={false} className="app-header-identity-tag">
            节点 {user.nodeId} · {ROLE_LABELS[user.role] ?? user.role}
          </Tag>
        )}
        <Tooltip title={isDark ? "切换为浅色模式" : "切换为暗色模式"}>
          <Button
            type="text"
            shape="circle"
            icon={isDark ? <SunOutlined /> : <MoonOutlined />}
            aria-label={isDark ? "切换为浅色模式" : "切换为暗色模式"}
            onClick={toggleMode}
          />
        </Tooltip>
        <Dropdown menu={menuItems} placement="bottomRight" trigger={["click"]}>
          <Button type="text" className="app-header-user-btn" aria-label="账户菜单">
            <Space size={8}>
              <Avatar size={26} className="app-header-avatar" icon={!initial ? <UserOutlined /> : undefined}>
                {initial}
              </Avatar>
              <span className="app-header-username">{user?.username ?? "用户"}</span>
            </Space>
          </Button>
        </Dropdown>
      </Space>
    </Layout.Header>
  );
}
