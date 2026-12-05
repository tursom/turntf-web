export interface PrometheusSample {
  metric: string;
  labels: string;
  value: string;
  raw: string;
}

export interface PrometheusFamily {
  name: string;
  help: string;
  type: string;
  samples: PrometheusSample[];
}

function splitMetricName(line: string): { metric: string; labels: string; value: string } {
  const braceStart = line.indexOf("{");
  if (braceStart !== -1) {
    let inQuotes = false;
    let escaped = false;
    let braceEnd = -1;
    for (let i = braceStart + 1; i < line.length; i += 1) {
      const ch = line[i];
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === "\\") {
        escaped = true;
        continue;
      }
      if (ch === '"') {
        inQuotes = !inQuotes;
        continue;
      }
      if (ch === "}" && !inQuotes) {
        braceEnd = i;
        break;
      }
    }
    if (braceEnd !== -1) {
      const metric = line.slice(0, braceStart).trim();
      const labels = line.slice(braceStart + 1, braceEnd).trim();
      const value = line.slice(braceEnd + 1).trim();
      return { metric, labels, value };
    }
  }
  const spaceIdx = line.search(/\s/);
  if (spaceIdx === -1) return { metric: line.trim(), labels: "", value: "" };
  return {
    metric: line.slice(0, spaceIdx).trim(),
    labels: "",
    value: line.slice(spaceIdx).trim(),
  };
}

function resolveFamilyName(metric: string, knownFamilies: Map<string, PrometheusFamily>): string {
  if (knownFamilies.has(metric)) return metric;
  for (const suffix of ["_bucket", "_sum", "_count", "_total", "_created", "_info"]) {
    if (metric.endsWith(suffix)) {
      const base = metric.slice(0, -suffix.length);
      if (knownFamilies.has(base)) return base;
    }
  }
  return metric;
}

export function parsePrometheusMetrics(raw: string): PrometheusFamily[] {
  const families = new Map<string, PrometheusFamily>();
  const ensure = (name: string): PrometheusFamily => {
    let family = families.get(name);
    if (!family) {
      family = { name, help: "", type: "untyped", samples: [] };
      families.set(name, family);
    }
    return family;
  };

  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith("# HELP ")) {
      const rest = line.slice(7).trim();
      const idx = rest.search(/\s/);
      if (idx === -1) {
        ensure(rest);
      } else {
        const name = rest.slice(0, idx).trim();
        ensure(name).help = rest.slice(idx).trim();
      }
      continue;
    }
    if (line.startsWith("# TYPE ")) {
      const rest = line.slice(7).trim();
      const idx = rest.search(/\s/);
      if (idx !== -1) {
        const name = rest.slice(0, idx).trim();
        ensure(name).type = rest.slice(idx).trim().toLowerCase();
      }
      continue;
    }
    if (line.startsWith("#")) continue;

    const parsed = splitMetricName(line);
    if (!parsed.metric) continue;
    const familyName = resolveFamilyName(parsed.metric, families);
    ensure(familyName).samples.push({ ...parsed, raw: line });
  }

  return [...families.values()];
}

export function filterPrometheusRaw(raw: string, keyword: string): string {
  const term = keyword.trim().toLowerCase();
  if (!term) return raw;
  return raw
    .split(/\r?\n/)
    .filter((line) => line.toLowerCase().includes(term))
    .join("\n");
}
