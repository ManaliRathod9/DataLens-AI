export interface Dataset {
  id: string;
  name: string;
  filename: string;
  status: string;
  progress: number;
  rows?: number;
  columns?: number;
  with_data?: number;
  empty?: number;
  created_at: string;
  error?: string;
  sheet?: string;
  missing_rules?: string[];
  completeness?: number;
  categories?: number;
  waves?: string[];
  duplicate_records?: number;
}
export interface Variable {
  missing_rules?: string[];
  id: string;
  key: string;
  dataset_id: string;
  name: string;
  label: string | null;
  definition_source: string | null;
  description?: string;
  category: string;
  category_source: string;
  wave: string | null;
  wave_source: string | null;
  respondent: string | null;
  family: string;
  dtype: string;
  total: number;
  non_missing: number;
  missing: number;
  missing_percent: number;
  unique: number;
  empty: boolean;
  constant: boolean;
  status: string;
  source_file: string;
  sheet: string | null;
  position: number;
  excel_column: string;
  statistics: Record<string, number | null> | null;
  frequencies?: { value: string; count: number }[];
  related?: Variable[];
  match_type?: string;
  explanation?: string;
  score?: number;
}
export interface SearchResult {
  exact_name_found?: boolean;
  complete?: number;
  partial?: number;
  availability_groups?: {
    category: string;
    wave: string | null;
    respondent: string | null;
    total: number;
    with_data: number;
    empty: number;
  }[];
  searched: number;
  total: number;
  with_data: number;
  empty: number;
  waves: string[];
  categories: string[];
  groups: Record<string, number>;
  items: Variable[];
  applied_filters: Record<string, string>;
}
export interface Collection {
  id: string;
  name: string;
  dataset_id: string;
  variable_ids: string[];
  notes: string;
  tags: string[];
  query: string;
  created_at: string;
}
export interface Category {
  name: string;
  count: number;
  with_data: number;
  empty: number;
  missing_percent: number;
  sources: string[];
  waves?: string[];
}
export async function api<T>(
  path: string,
  body?: unknown,
  method?: string,
): Promise<T> {
  const response = await fetch("/api" + path, {
    method: method || (body ? "POST" : "GET"),
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(
      error.error?.message ||
        (typeof error.detail === "string"
          ? error.detail
          : "Request failed. Check your inputs and retry."),
    );
  }
  return response.json();
}
export async function download(body: unknown, name: string) {
  const r = await fetch("/api/export", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    const e = await r.json();
    throw new Error(e.error?.message || "Export failed");
  }
  saveBlob(await r.blob(), name);
}
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const number = (n: number | undefined) =>
  n === undefined ? "—" : n.toLocaleString();
