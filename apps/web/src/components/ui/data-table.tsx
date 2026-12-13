'use client';

import { ReactNode } from 'react';

export interface TableColumn<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  className?: string;
}

export function ResponsiveTable<T extends { id: string }>({
  rows,
  columns,
  caption,
}: {
  rows: T[];
  columns: TableColumn<T>[];
  caption: string;
}) {
  return (
    <div className="w-full overflow-x-auto rounded-[10px] border border-surface-border bg-surface-card">
      <table className="w-full min-w-[600px] border-collapse text-left text-xs">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-surface-border bg-surface-app text-ink-secondary">
            {columns.map((col) => (
              <th key={col.key} scope="col" className={`px-3 py-2.5 font-semibold ${col.className ?? ''}`}>
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-b border-surface-border last:border-b-0">
              {columns.map((col) => (
                <td key={col.key} className={`px-3 py-2.5 align-top text-ink-primary ${col.className ?? ''}`}>
                  {col.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
