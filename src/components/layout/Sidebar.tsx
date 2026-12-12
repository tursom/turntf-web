import { Drawer, Layout, Menu } from "antd";
import {
  DatabaseOutlined,
  DashboardOutlined,
  UserOutlined,
  FileTextOutlined,
  ClusterOutlined,
  BarChartOutlined,
  CommentOutlined,
  ContactsOutlined,
  SettingOutlined,
} from "@ant-design/icons";
import { useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useTheme } from "@/context/ThemeContext";
import type { MenuProps } from "antd";

type MenuItem = Required<MenuProps>["items"][number];

function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
        <rect x="3" y="3" width="8" height="8" rx="2.2" fill="currentColor" opacity="0.95" />
        <rect x="13" y="3" width="8" height="8" rx="2.2" fill="currentColor" opacity="0.45" />
        <rect x="3" y="13" width="8" height="8" rx="2.2" fill="currentColor" opacity="0.45" />
        <rect x="13" y="13" width="8" height="8" rx="2.2" fill="currentColor" opacity="0.95" />
      </svg>
    </span>
  );
}

export function Sidebar({
  compact,
  collapsed,
  open,
  onClose,
}: {
  compact: boolean;
  collapsed: boolean;
  open: boolean;
  onClose: () => void;
}) {
  const { isAdmin } = useAuth();
  const { isDark } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const workspaceChildren: MenuItem[] = [
    { key: "/chat", icon: <CommentOutlined />, label: "聊天" },
    { key: "/contacts", icon: <ContactsOutlined />, label: "联系人" },
    { key: "/raft", icon: <DatabaseOutlined />, label: "Raft 数据库" },
  ];

  const opsChildren: MenuItem[] = [
    { key: "/admin", icon: <DashboardOutlined />, label: "仪表盘" },
    { key: "/admin/users", icon: <UserOutlined />, label: "用户管理" },
    { key: "/admin/events", icon: <FileTextOutlined />, label: "事件日志" },
    { key: "/admin/cluster", icon: <ClusterOutlined />, label: "集群监控" },
    { key: "/admin/metrics", icon: <BarChartOutlined />, label: "系统指标" },
  ];

  const nonAdminOpsChildren: MenuItem[] = [
    { key: "/admin/cluster", icon: <ClusterOutlined />, label: "集群监控" },
  ];

  const settingsItem: MenuItem = {
    key: "/settings",
    icon: <SettingOutlined />,
    label: "个人设置",
  };

  const showGroupHeaders = compact || !collapsed;

  const allItems: MenuItem[] = showGroupHeaders
    ? [
        { type: "group", label: "工作空间", children: workspaceChildren },
        { type: "group", label: isAdmin ? "系统运维" : "集群", children: isAdmin ? opsChildren : nonAdminOpsChildren },
        { type: "divider" },
        settingsItem,
      ]
    : [
        ...workspaceChildren,
        { type: "divider" },
        ...(isAdmin ? opsChildren : nonAdminOpsChildren),
        { type: "divider" },
        settingsItem,
      ];

  const selectedKey =
    location.pathname.startsWith("/admin/users") || location.pathname.startsWith("/admin/messages")
      ? "/admin/users"
      : location.pathname.startsWith("/channels/")
        ? "/contacts"
        : location.pathname.startsWith("/chat")
          ? "/chat"
          : location.pathname;

  const menu = (
    <Menu
      theme={isDark ? "dark" : "light"}
      mode="inline"
      inlineCollapsed={!compact && collapsed}
      selectedKeys={[selectedKey]}
      items={allItems}
      onClick={({ key }) => {
        navigate(key);
        onClose();
      }}
      className="app-sidebar-menu"
    />
  );

  if (compact) {
    return (
      <Drawer
        title={
          <div className="sidebar-brand-inline">
            <BrandMark />
            <span>turntf</span>
          </div>
        }
        placement="left"
        width={248}
        open={open}
        onClose={onClose}
        styles={{ body: { padding: "12px 0" } }}
      >
        {menu}
      </Drawer>
    );
  }

  return (
    <Layout.Sider
      width={228}
      collapsedWidth={68}
      collapsed={collapsed}
      trigger={null}
      theme={isDark ? "dark" : "light"}
      className="app-sidebar"
    >
      <div
        className={collapsed ? "sidebar-brand sidebar-brand-collapsed" : "sidebar-brand"}
        onClick={() => navigate(isAdmin ? "/admin" : "/chat")}
        role="button"
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            navigate(isAdmin ? "/admin" : "/chat");
          }
        }}
      >
        <BrandMark />
        {!collapsed && (
          <div className="sidebar-brand-text">
            <span className="sidebar-brand-name">turntf</span>
            <span className="sidebar-brand-tag">Console</span>
          </div>
        )}
      </div>
      <div className="sidebar-menu-scroll">{menu}</div>
    </Layout.Sider>
  );
}
