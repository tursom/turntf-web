import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Empty, Input, Space, Tooltip, Typography, message } from "antd";
import { AimOutlined, MinusOutlined, PlusOutlined } from "@ant-design/icons";
import cytoscape, { type Core, type StylesheetStyle } from "cytoscape";
import type { MeshRoute, TopologyStatus } from "@/api/topology";
import type { MessageTrace } from "@/api/traces";
import { useTheme } from "@/context/ThemeContext";
import { graphElements } from "./topologyModel";
import { observedGraphElements } from "./traceModel";

function buildGraphStyle(isDark: boolean): StylesheetStyle[] {
  const labelBg = isDark ? "#151c27" : "#ffffff";
  const textColor = isDark ? "#e2e8f0" : "#1e293b";
  const edgeTextColor = isDark ? "#94a3b8" : "#475569";

  return [
    {
      selector: "node",
      style: {
        width: 52,
        height: 52,
        "background-color": isDark ? "#1e293b" : "#ffffff",
        "border-width": 2,
        "border-color": isDark ? "#475569" : "#94a3b8",
        label: "data(label)",
        "font-size": 11,
        color: textColor,
        "text-valign": "bottom",
        "text-margin-y": 8,
        "text-background-color": labelBg,
        "text-background-opacity": 0.9,
        "text-background-padding": "3px",
        "text-max-width": "90px",
        "text-wrap": "ellipsis",
      },
    },
    {
      selector: "node.local",
      style: {
        width: 66,
        height: 66,
        "background-color": isDark ? "#0d3b2f" : "#d8f3e9",
        "border-color": isDark ? "#22c55e" : "#128568",
        "border-width": 3,
        "font-weight": "bold",
      },
    },
    {
      selector: "node.peer",
      style: {
        "background-color": isDark ? "#143533" : "#e4f3ef",
        "border-color": isDark ? "#2dd4bf" : "#3a9c85",
      },
    },
    {
      selector: "node.destination",
      style: {
        "background-color": isDark ? "#3b2c15" : "#fff2db",
        "border-color": isDark ? "#f59e0b" : "#bd812f",
      },
    },
    {
      selector: "node.offline",
      style: {
        "background-color": isDark ? "#1e2430" : "#f1f3f5",
        "border-color": isDark ? "#475569" : "#aab4bc",
        color: isDark ? "#64748b" : "#747c83",
      },
    },
    {
      selector: "node.observed",
      style: {
        "background-color": isDark ? "#172d4a" : "#e2effa",
        "border-color": isDark ? "#3b82f6" : "#1271ad",
      },
    },
    {
      selector: "node.trace-node",
      style: {
        "border-color": isDark ? "#3b82f6" : "#1271ad",
        "border-width": 4,
      },
    },
    {
      selector: "edge",
      style: {
        "curve-style": "bezier",
        "line-color": isDark ? "#2dd4bf" : "#2a9b7f",
        width: "mapData(weight, 0, 100, 2, 5)",
        "target-arrow-shape": "none",
        label: "data(costLabel)",
        "font-size": 10,
        color: edgeTextColor,
        "text-rotation": "autorotate",
        "text-margin-y": -9,
        "text-background-color": labelBg,
        "text-background-opacity": 0.9,
        "text-background-padding": "2px",
      },
    },
    {
      selector: "edge.route",
      style: {
        "line-color": isDark ? "#f59e0b" : "#c28531",
        "line-style": "dashed",
        "target-arrow-shape": "triangle",
        "target-arrow-color": isDark ? "#f59e0b" : "#c28531",
        "arrow-scale": 0.9,
      },
    },
    {
      selector: "edge.trace-confirmed, edge.trace-replica",
      style: {
        "line-color": isDark ? "#3b82f6" : "#1271ad",
        "target-arrow-shape": "triangle",
        "target-arrow-color": isDark ? "#3b82f6" : "#1271ad",
        width: 5,
        "z-index": 10,
        label: "data(label)",
      },
    },
    {
      selector: "edge.trace-unconfirmed",
      style: {
        "line-color": isDark ? "#d977a6" : "#92516e",
        "line-style": "dashed",
        "target-arrow-shape": "triangle",
        "target-arrow-color": isDark ? "#d977a6" : "#92516e",
        width: 4,
        "z-index": 10,
        label: "data(label)",
      },
    },
    {
      selector: ":selected",
      style: {
        "overlay-opacity": 0,
        "border-color": isDark ? "#60a5fa" : "#1776bd",
        "border-width": 4,
        "line-color": isDark ? "#60a5fa" : "#1776bd",
        "target-arrow-color": isDark ? "#60a5fa" : "#1776bd",
      },
    },
  ];
}

type GraphData = Record<string, unknown>;

function SelectionDetails({ data, status, routes }: { data: GraphData; status: TopologyStatus; routes: MeshRoute[] }) {
  const id = String(data.nodeId ?? "");
  const route = (data.route as MeshRoute | undefined) ?? routes.find((item) => item.destinationNodeId === id);
  const peer = status.peers.find((item) => item.nodeId === id);
  const edge = data.source !== undefined;
  const entries = edge
    ? [
        [
          "关系",
          data.kind === "connection"
            ? "已连接的对等节点"
            : data.kind === "trace-confirmed"
              ? "实际转发，两端均已观测"
              : data.kind === "trace-unconfirmed"
                ? "已尝试转发，下一跳未观测到"
                : data.kind === "trace-replica"
                  ? "复制对端已记录事件"
                  : "经下一跳的路由（非物理链路）",
        ],
        ["来源", String(data.source).replace(/^node:/, "")],
        ["目标", String(data.target).replace(/^node:/, "")],
      ]
    : [
        ["节点 ID", id],
        ["类型", id === status.nodeId ? "本节点" : peer ? "对等节点" : "路由目的节点"],
        ...(peer ? [["连接状态", peer.connected ? "已连接" : "未连接"], ["传输", peer.transport || "未知"]] : []),
      ];
  if (route) {
    entries.push(
      ["可达", route.reachable ? "是" : "否"],
      ["下一跳", route.reachable ? route.nextHopNodeId || "未知" : "-"],
      ["出站传输", route.reachable ? route.outboundTransport || "未知" : "-"],
      ["路径类型", route.reachable ? route.pathClass || "未知" : "-"],
      ["估算成本", route.reachable ? route.estimatedCost : "不可达"],
    );
  }
  return (
    <div className="topology-details">
      <Typography.Title level={5} style={{ marginTop: 0 }}>
        关系详情
      </Typography.Title>
      <dl>
        {entries.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function RouteGraph({ status, routes, trace }: { status: TopologyStatus; routes: MeshRoute[]; trace?: MessageTrace }) {
  const { isDark } = useTheme();
  const container = useRef<HTMLDivElement>(null);
  const cyRef = useRef<Core | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const graphStyle = useMemo(() => buildGraphStyle(isDark), [isDark]);

  const elements = useMemo(() => {
    const base = graphElements(status, routes);
    const ids = new Set(base.map((element) => element.data.id));
    const observed = observedGraphElements(trace);
    const traceNodeIds = new Set(observed.filter((element) => !element.data.source).map((element) => element.data.id));
    for (const element of base) {
      if (traceNodeIds.has(element.data.id)) element.classes = `${element.classes ?? ""} trace-node`;
    }
    return [...base, ...observed.filter((element) => !ids.has(element.data.id))];
  }, [status, routes, trace]);
  const selected = elements.find((element) => element.data.id === selectedId)?.data as GraphData | undefined;

  useEffect(() => {
    if (!container.current) return;
    const cy = cytoscape({
      container: container.current,
      elements: [],
      style: graphStyle,
      layout: { name: "preset" },
      minZoom: 0.25,
      maxZoom: 2.5,
      wheelSensitivity: 0.18,
    });
    cyRef.current = cy;
    cy.on("tap", "node, edge", (event) => setSelectedId(event.target.id()));
    cy.on("tap", (event) => {
      if (event.target === cy) setSelectedId(null);
    });
    const observer = new ResizeObserver(() => {
      cy.resize();
      if (cy.nodes().length) cy.fit(undefined, cy.width() < 500 ? 16 : 48);
    });
    observer.observe(container.current);
    return () => {
      observer.disconnect();
      cy.destroy();
      cyRef.current = null;
    };
  }, []);

  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.style(graphStyle);
  }, [graphStyle]);

  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    const ids = new Set(elements.map((item) => item.data.id));
    let changed = false;
    cy.batch(() => {
      cy.elements().forEach((element) => {
        if (!ids.has(element.id())) {
          element.remove();
          changed = true;
        }
      });
      for (const item of elements) {
        const existing = cy.getElementById(item.data.id!);
        if (existing.length) {
          existing.data(item.data);
          existing.classes(item.classes ?? "");
        } else {
          cy.add(item);
          changed = true;
        }
      }
    });
    if (changed) {
      cy.layout({
        name: "cose",
        animate: false,
        randomize: false,
        fit: true,
        padding: 65,
        nodeRepulsion: () => 320000,
        idealEdgeLength: () => 140,
        numIter: 400,
      }).run();
    }
  }, [elements]);

  const focus = () => {
    const cy = cyRef.current;
    const id = `node:${search.trim()}`;
    if (!cy) return;
    if (!cy.getElementById(id).length) {
      message.warning("未找到该节点");
      return;
    }
    const node = cy.getElementById(id);
    cy.elements().unselect();
    node.select();
    setSelectedId(id);
    cy.fit(node, 150);
  };
  const zoom = (factor: number) => {
    const cy = cyRef.current;
    if (cy) {
      cy.zoom({
        level: Math.min(2.5, Math.max(0.25, cy.zoom() * factor)),
        renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 },
      });
    }
  };

  return (
    <div className="topology-workspace">
      <div className="topology-canvas-area">
        <div className="topology-graph-tools">
          <Input.Search
            aria-label="搜索节点 ID"
            placeholder="搜索节点 ID"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onSearch={focus}
            style={{ maxWidth: 260 }}
          />
          <Space.Compact>
            <Tooltip title="放大">
              <Button aria-label="放大" icon={<PlusOutlined />} onClick={() => zoom(1.25)} />
            </Tooltip>
            <Tooltip title="缩小">
              <Button aria-label="缩小" icon={<MinusOutlined />} onClick={() => zoom(0.8)} />
            </Tooltip>
            <Tooltip title="适应视图">
              <Button aria-label="适应视图" icon={<AimOutlined />} onClick={() => cyRef.current?.fit(undefined, 65)} />
            </Tooltip>
          </Space.Compact>
        </div>
        <div ref={container} className="topology-canvas" aria-label="可缩放拖动的节点关系图" />
        <div className="topology-legend">
          <span className="topology-legend-link" />已连接
          <span className="topology-legend-route" />经下一跳可达（非物理链路）
          <span className="topology-legend-offline" />未连接 / 不可达
          {trace && (
            <>
              <span className="topology-legend-observed" />两端观测 / 复制对端已记录
              <span className="topology-legend-unconfirmed" />仅发送端观测
            </>
          )}
        </div>
      </div>
      {selected ? (
        <SelectionDetails data={selected} status={status} routes={routes} />
      ) : (
        <div className="topology-details">
          <Typography.Title level={5} style={{ marginTop: 0 }}>
            关系详情
          </Typography.Title>
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="选择节点或关系查看详情" />
        </div>
      )}
    </div>
  );
}
