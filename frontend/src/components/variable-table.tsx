"use client";
import { useMemo, useRef } from "react";
import {
  useReactTable,
  getCoreRowModel,
  flexRender,
  type ColumnDef,
} from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Variable, number } from "@/lib/api";
import { useWorkspace } from "@/lib/store";
export function VariableTable({ variables }: { variables: Variable[] }) {
  const { selected, toggle, inspect } = useWorkspace();
  const columns = useMemo<ColumnDef<Variable>[]>(
    () => [
      {
        id: "select",
        header: "Add",
        cell: ({ row }) => (
          <input
            type="checkbox"
            aria-label={`Select ${row.original.name}, column ${row.original.position}`}
            checked={selected.includes(row.original.id)}
            onChange={() => toggle(row.original.id)}
          />
        ),
      },
      {
        accessorKey: "name",
        header: "Variable Name",
        cell: ({ row }) => (
          <button
            className="variable-name"
            onClick={() => inspect(row.original.id)}
          >
            <strong>{row.original.name}</strong>
            <small>
              {row.original.match_type === "related"
                ? "≈ Similar Variable — review meaning"
                : row.original.explanation || row.original.category}
            </small>
          </button>
        ),
      },
      {
        accessorKey: "wave",
        header: "Age",
        cell: ({ row }) => <span>{row.original.wave || "Not identified"}</span>,
      },
      {
        accessorKey: "status",
        header: "Data availability",
        cell: ({ row }) => (
          <span className={`badge ${row.original.status}`}>
            {row.original.total === 0
              ? "○ No Records"
              : row.original.empty
                ? "○ All NA"
                : "✓ With Data"}
          </span>
        ),
      },
      {
        accessorKey: "non_missing",
        header: "Available Values",
        cell: ({ row }) => number(row.original.non_missing),
      },
      {
        accessorKey: "missing_percent",
        header: "Missing Values",
        cell: ({ row }) => (
          <div className="missing-cell">
            <span>
              {number(row.original.missing)} of {number(row.original.total)} (
              {row.original.total ? `${row.original.missing_percent}%` : "N/A"})
            </span>
            <div className="availability-track">
              <i style={{ width: row.original.missing_percent + "%" }} />
            </div>
          </div>
        ),
      },
    ],
    [selected, toggle, inspect],
  );
  // TanStack Table intentionally returns callbacks; React Compiler safely skips this hook.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: variables,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });
  const parent = useRef<HTMLDivElement>(null);
  const rows = table.getRowModel().rows;
  const virtual = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parent.current,
    estimateSize: () => 68,
    overscan: 8,
  });
  const items = virtual.getVirtualItems();
  return (
    <div ref={parent} className="variable-table-scroll">
      <table className="variable-table">
        <thead>
          {table.getHeaderGroups().map((group) => (
            <tr key={group.id}>
              {group.headers.map((h) => (
                <th key={h.id}>
                  {flexRender(h.column.columnDef.header, h.getContext())}
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody>
          {items.length > 0 && (
            <tr aria-hidden="true">
              <td
                colSpan={columns.length}
                style={{ height: items[0].start, padding: 0, border: 0 }}
              />
            </tr>
          )}
          {items.map((item) => {
            const row = rows[item.index];
            return (
              <tr key={row.id} style={{ height: 68 }}>
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            );
          })}
          {items.length > 0 && (
            <tr aria-hidden="true">
              <td
                colSpan={columns.length}
                style={{
                  height: virtual.getTotalSize() - items[items.length - 1].end,
                  padding: 0,
                  border: 0,
                }}
              />
            </tr>
          )}
          {!variables.length && (
            <tr>
              <td colSpan={columns.length}>
                <div className="mini-empty">
                  <h3>No variables matched</h3>
                  <p>
                    Try fewer terms, correct a spelling, or reset the filters.
                    No variables were invented.
                  </p>
                </div>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
