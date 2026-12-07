type RequestMessage = { file: File; missing?: string[] };

const missingDefault = new Set(["", "na", "n/a", "null"]);

function tokens(value: string) {
  return value
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

function parseChunk(text: string, state: { field: string; row: string[]; rows: string[][]; quoted: boolean }) {
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === '"') {
      if (state.quoted && text[i + 1] === '"') {
        state.field += '"';
        i += 1;
      } else state.quoted = !state.quoted;
    } else if (char === "," && !state.quoted) {
      state.row.push(state.field);
      state.field = "";
    } else if ((char === "\n" || char === "\r") && !state.quoted) {
      if (char === "\r" && text[i + 1] === "\n") i += 1;
      state.row.push(state.field);
      state.field = "";
      if (state.row.length || state.row.some(Boolean)) state.rows.push(state.row);
      state.row = [];
    } else state.field += char;
  }
}

function infer(name: string) {
  const ts = tokens(name);
  const waveMatch = name.match(/\b(age|year|month|wave|visit|time|t)\s*\d+\b|\b(baseline|follow[ -]?up)\b/i);
  const wave = waveMatch?.[0] || null;
  const respondent = ["primary caregiver", "secondary caregiver", "mother", "father", "teacher", "child", "self", "observer"]
    .find((candidate) => name.toLowerCase().includes(candidate));
  let category = ts.slice(0, 2).join(" ").replace(/\b\w/g, (letter) => letter.toUpperCase()) || "Uncategorized";
  if (ts.includes("teacher") && ts.some((t) => ["demographics", "education", "background", "gender", "experience"].includes(t))) category = "Teacher Demographics";
  else if (ts.includes("door") && ts.includes("opening")) category = "Door Opening";
  else if (ts.includes("cbcl")) category = "CBCL";
  else if (ts[0] === "id" || ts[0] === "identifier") category = "Identifiers";
  return { ts, wave, respondent: respondent || null, category };
}

function excelColumn(position: number) {
  let value = "";
  let n = position + 1;
  while (n) {
    const remainder = (n - 1) % 26;
    value = String.fromCharCode(65 + remainder) + value;
    n = Math.floor((n - 1) / 26);
  }
  return value;
}

self.onmessage = async (event: MessageEvent<RequestMessage>) => {
  try {
    const { file } = event.data;
    const missing = new Set([...missingDefault, ...(event.data.missing || []).map((value) => value.trim().toLowerCase())]);
    const state = { field: "", row: [] as string[], rows: [] as string[][], quoted: false };
    const chunkSize = 4 * 1024 * 1024;
    const decoder = new TextDecoder();
    for (let offset = 0; offset < file.size; offset += chunkSize) {
      const chunk = decoder.decode(await file.slice(offset, Math.min(offset + chunkSize, file.size)).arrayBuffer(), { stream: offset + chunkSize < file.size });
      parseChunk(chunk, state);
      (self as unknown as Worker).postMessage({ type: "progress", value: Math.min(30, Math.round(((offset + chunk.length) / Math.max(file.size, 1)) * 30)) });
    }
    if (state.field || state.row.length) {
      state.row.push(state.field);
      state.rows.push(state.row);
    }
    const names = (state.rows.shift() || []).map((name) => name.replace(/^\uFEFF/, ""));
    const profiles = names.map((name, position) => {
      const values = state.rows.map((row) => row[position] ?? "");
      const present = values.filter((value) => !missing.has(value.trim().toLowerCase()));
      const numeric = present.map(Number).filter(Number.isFinite);
      const inferred = infer(name);
      const frequencies = new Map<string, number>();
      present.forEach((value) => frequencies.set(value, (frequencies.get(value) || 0) + 1));
      const unique = frequencies.size;
      const total = values.length;
      (self as unknown as Worker).postMessage({ type: "progress", value: 30 + Math.round(((position + 1) / Math.max(names.length, 1)) * 70) });
      return {
        id: `browser:c${position}`,
        key: `c${position}`,
        dataset_id: "browser",
        name,
        label: null,
        definition_source: null,
        source_file: file.name,
        sheet: null,
        position: position + 1,
        excel_column: excelColumn(position),
        category: inferred.category,
        subcategory: inferred.ts.slice(2).join(" ") || null,
        category_source: "Inferred from naming pattern",
        wave: inferred.wave,
        assessment_age: inferred.wave,
        wave_source: inferred.wave ? "Inferred; age unit not established" : null,
        family: inferred.ts.join(" "),
        respondent: inferred.respondent,
        dtype: present.length && numeric.length === present.length ? "numeric" : "text",
        total,
        non_missing: present.length,
        missing: total - present.length,
        missing_percent: total ? Math.round(((total - present.length) * 10000) / total) / 100 : 0,
        unique,
        empty: total > 0 && present.length === 0,
        constant: unique === 1,
        status: !total ? "no_records" : !present.length ? "empty" : present.length === total ? "complete" : "partial",
        statistics: numeric.length ? { min: Math.min(...numeric), max: Math.max(...numeric), mean: numeric.reduce((a, b) => a + b, 0) / numeric.length } : null,
        frequencies: [...frequencies.entries()].slice(0, 20).map(([value, count]) => ({ value, count })),
        tokens: inferred.ts,
      };
    });
    (self as unknown as Worker).postMessage({ type: "done", result: { filename: file.name, rows: state.rows.length, columns: names.length, profiles } });
  } catch (error) {
    (self as unknown as Worker).postMessage({ type: "error", message: error instanceof Error ? error.message : "The CSV could not be read safely." });
  }
};

export {};
