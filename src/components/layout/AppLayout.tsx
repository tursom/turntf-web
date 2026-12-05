import { useState } from "react";
import { Grid, Layout } from "antd";
import { Outlet } from "react-router-dom";
import { Sidebar } from "./Sidebar";
import { Header } from "./Header";

const SIDEBAR_EXPANDED = 228;
const SIDEBAR_COLLAPSED = 68;

export function AppLayout() {
  const screens = Grid.useBreakpoint();
  const compact = !screens.lg;
  const [navigationOpen, setNavigationOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const siderWidth = compact ? 0 : collapsed ? SIDEBAR_COLLAPSED : SIDEBAR_EXPANDED;

  return (
    <Layout className="app-shell">
      <Sidebar
        compact={compact}
        collapsed={collapsed}
        open={navigationOpen}
        onClose={() => setNavigationOpen(false)}
      />
      <Layout
        className="app-main"
        style={{ marginLeft: siderWidth, transition: "margin-left 0.2s cubic-bezier(0.2, 0, 0, 1)" }}
      >
        <Header
          compact={compact}
          collapsed={collapsed}
          onToggleCollapsed={() => setCollapsed((prev) => !prev)}
          onOpenNavigation={() => setNavigationOpen(true)}
        />
        <Layout.Content className="app-content">
          <div className="app-content-inner">
            <Outlet />
          </div>
        </Layout.Content>
      </Layout>
    </Layout>
  );
}
