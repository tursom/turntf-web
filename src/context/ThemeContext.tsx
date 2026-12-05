import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { ConfigProvider, theme as antdTheme, type ThemeConfig } from "antd";
import zhCN from "antd/locale/zh_CN";

export type ThemeMode = "light" | "dark";

interface ThemeContextValue {
  mode: ThemeMode;
  isDark: boolean;
  setMode: (mode: ThemeMode) => void;
  toggleMode: () => void;
}

const STORAGE_KEY = "turntf-web:theme";

function readInitialMode(): ThemeMode {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // 浏览器禁用存储时回退浅色默认主题。
  }
  return "light";
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: "light",
  isDark: false,
  setMode: () => {},
  toggleMode: () => {},
});

export function buildAntdTheme(mode: ThemeMode): ThemeConfig {
  const isDark = mode === "dark";
  return {
    algorithm: isDark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
    token: {
      colorPrimary: isDark ? "#3b82f6" : "#2563eb",
      colorInfo: isDark ? "#3b82f6" : "#2563eb",
      colorSuccess: isDark ? "#22c55e" : "#16a34a",
      colorWarning: isDark ? "#f59e0b" : "#d97706",
      colorError: isDark ? "#ef4444" : "#dc2626",
      colorBgLayout: isDark ? "#0d121a" : "#f4f6f9",
      colorBgContainer: isDark ? "#151c27" : "#ffffff",
      colorBgElevated: isDark ? "#1b2432" : "#ffffff",
      colorBorder: isDark ? "#263244" : "#e2e8f0",
      colorBorderSecondary: isDark ? "#1f2937" : "#edf2f7",
      borderRadius: 8,
      borderRadiusLG: 12,
      borderRadiusSM: 6,
      fontFamily:
        '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif',
      fontFamilyCode:
        '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
    },
    components: {
      Layout: {
        headerBg: isDark ? "rgba(21, 28, 39, 0.88)" : "rgba(255, 255, 255, 0.88)",
        siderBg: isDark ? "#131924" : "#ffffff",
        bodyBg: isDark ? "#0d121a" : "#f4f6f9",
      },
      Card: {
        borderRadiusLG: 12,
        headerFontSize: 15,
      },
      Table: {
        borderRadius: 8,
        headerBg: isDark ? "#1a2230" : "#f8fafc",
        headerSplitColor: "transparent",
      },
      Menu: {
        itemBorderRadius: 8,
        itemMarginInline: 8,
        activeBarBorderWidth: 0,
      },
      Tabs: {
        inkBarColor: isDark ? "#3b82f6" : "#2563eb",
      },
    },
  };
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>(readInitialMode);

  useEffect(() => {
    document.documentElement.dataset.theme = mode;
    document.documentElement.style.colorScheme = mode;
    try {
      window.localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      // 忽略持久化失败，保持内存态可用。
    }
  }, [mode]);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
  }, []);

  const toggleMode = useCallback(() => {
    setModeState((prev) => (prev === "light" ? "dark" : "light"));
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({ mode, isDark: mode === "dark", setMode, toggleMode }),
    [mode, setMode, toggleMode],
  );

  const antdConfig = useMemo(() => buildAntdTheme(mode), [mode]);

  return (
    <ThemeContext.Provider value={value}>
      <ConfigProvider locale={zhCN} theme={antdConfig}>
        {children}
      </ConfigProvider>
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
