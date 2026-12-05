import { describe, expect, it } from "vitest";
import { filterPrometheusRaw, parsePrometheusMetrics } from "./prometheus";

const SAMPLE_METRICS = `# HELP turntf_requests_total Total HTTP requests
# TYPE turntf_requests_total counter
turntf_requests_total{method="GET",path="/api/health"} 42
turntf_requests_total{method="POST",path="/api/msg{test}"} 7

# HELP turntf_latency_seconds Request latency
# TYPE turntf_latency_seconds histogram
turntf_latency_seconds_bucket{le="0.1"} 10
turntf_latency_seconds_sum 1.25
turntf_latency_seconds_count 10

standalone_gauge 3.14
`;

describe("prometheus parser", () => {
  it("groups HELP, TYPE and related histogram samples into families", () => {
    const families = parsePrometheusMetrics(SAMPLE_METRICS);
    expect(families).toHaveLength(3);
    expect(families[0]).toMatchObject({
      name: "turntf_requests_total",
      type: "counter",
      help: "Total HTTP requests",
    });
    expect(families[0].samples).toHaveLength(2);
    expect(families[0].samples[1]).toMatchObject({
      metric: "turntf_requests_total",
      labels: 'method="POST",path="/api/msg{test}"',
      value: "7",
    });
    expect(families[1]).toMatchObject({
      name: "turntf_latency_seconds",
      type: "histogram",
    });
    expect(families[1].samples).toHaveLength(3);
    expect(families[2]).toMatchObject({
      name: "standalone_gauge",
      type: "untyped",
    });
  });

  it("filters raw prometheus text case-insensitively", () => {
    const filtered = filterPrometheusRaw(SAMPLE_METRICS, "LATENCY");
    expect(filtered).toContain("turntf_latency_seconds_sum 1.25");
    expect(filtered).not.toContain("standalone_gauge");
  });
});
