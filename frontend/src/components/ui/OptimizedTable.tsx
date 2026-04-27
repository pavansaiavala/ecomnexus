import React, { memo, useCallback } from 'react';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';

export interface Column {
  key: string;
  title: string;
  width?: string;
  render?: (row: any) => React.ReactNode;
  sortable?: boolean;
}

interface OptimizedTableProps {
  columns: Column[];
  data: any[];
  keyExtractor: (row: any) => string | number;
  loading?: boolean;
  emptyText?: string;
  sortColumn?: string;
  sortDirection?: 'asc' | 'desc';
  onSort?: (column: string) => void;
  onRowClick?: (row: any) => void;
  selectedRows?: Set<string | number>;
  onSelectRow?: (id: string | number, selected: boolean) => void;
  onSelectAll?: (selected: boolean) => void;
  rowClassName?: (row: any) => string;
}

// Memoized row component for performance
interface TableRowProps {
  row: any;
  columns: Column[];
  rowKey: string | number;
  selected?: boolean;
  onSelect?: (id: string | number, checked: boolean) => void;
  onClick?: () => void;
  className?: string;
}

const TableRow = memo(function TableRow({
  row,
  columns,
  rowKey,
  selected,
  onSelect,
  onClick,
  className,
}: TableRowProps) {
  return (
    <tr
      onClick={onClick}
      className={className}
      style={{
        cursor: onClick ? 'pointer' : 'default',
        background: selected ? 'var(--cream2)' : 'transparent',
      }}
    >
      {onSelect && (
        <td style={{ padding: '12px 16px', width: '40px' }}>
          <input
            type="checkbox"
            checked={selected}
            onChange={(e) => onSelect(rowKey, e.target.checked)}
            onClick={(e) => e.stopPropagation()}
            style={{ cursor: 'pointer' }}
          />
        </td>
      )}
      {columns.map((col) => (
        <td
          key={col.key}
          style={{
            padding: '12px 16px',
            fontSize: '13px',
            color: 'var(--text-primary)',
            whiteSpace: 'nowrap',
            width: col.width,
          }}
        >
          {col.render ? col.render(row) : row[col.key]}
        </td>
      ))}
    </tr>
  );
});

// Main table component
export function OptimizedTable({
  columns,
  data,
  keyExtractor,
  loading,
  emptyText = 'No data found',
  sortColumn,
  sortDirection,
  onSort,
  onRowClick,
  selectedRows,
  onSelectRow,
  onSelectAll,
  rowClassName,
}: OptimizedTableProps) {
  const handleSelectAll = useCallback((checked: boolean) => {
    onSelectAll?.(checked);
  }, [onSelectAll]);

  const handleRowSelect = useCallback((id: string | number, checked: boolean) => {
    onSelectRow?.(id, checked);
  }, [onSelectRow]);

  const allSelected = data.length > 0 && data.every(row => selectedRows?.has(keyExtractor(row)));

  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr style={{ borderBottom: '1px solid var(--card-border)' }}>
            {onSelectRow && (
              <th style={{ padding: '12px 16px', width: '40px' }}>
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={(e) => handleSelectAll(e.target.checked)}
                  style={{ cursor: 'pointer' }}
                />
              </th>
            )}
            {columns.map((col) => (
              <th
                key={col.key}
                onClick={() => col.sortable && onSort?.(col.key)}
                style={{
                  padding: '12px 16px',
                  textAlign: 'left',
                  fontSize: '12px',
                  fontWeight: 600,
                  color: 'var(--text-secondary)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.5px',
                  cursor: col.sortable ? 'pointer' : 'default',
                  width: col.width,
                  whiteSpace: 'nowrap',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  {col.title}
                  {col.sortable && sortColumn === col.key && (
                    <span style={{ color: 'var(--accent)' }}>
                      {sortDirection === 'asc' ? '↑' : '↓'}
                    </span>
                  )}
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {loading ? (
            <tr>
              <td colSpan={columns.length + (onSelectRow ? 1 : 0)} style={{ padding: '48px', textAlign: 'center' }}>
                Loading...
              </td>
            </tr>
          ) : data.length === 0 ? (
            <tr>
              <td colSpan={columns.length + (onSelectRow ? 1 : 0)} style={{ padding: '48px', textAlign: 'center', color: 'var(--text-muted)' }}>
                {emptyText}
              </td>
            </tr>
          ) : (
            data.map((row) => {
              const rowKey = keyExtractor(row);
              return (
                <TableRow
                  key={rowKey}
                  row={row}
                  columns={columns}
                  rowKey={rowKey}
                  selected={selectedRows?.has(rowKey)}
                  onSelect={onSelectRow ? handleRowSelect : undefined}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={rowClassName?.(row)}
                />
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}

// Pagination component
interface PaginationProps {
  currentPage: number;
  totalPages: number;
  pageSize: number;
  totalItems: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
  pageSizeOptions?: number[];
}

export const Pagination = memo(function Pagination({
  currentPage,
  totalPages,
  pageSize,
  totalItems,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [20, 50, 100],
}: PaginationProps) {
  const startItem = (currentPage - 1) * pageSize + 1;
  const endItem = Math.min(currentPage * pageSize, totalItems);

  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '16px',
      borderTop: '1px solid var(--card-border)',
    }}>
      <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
        Showing {startItem}-{endItem} of {totalItems} items
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        {onPageSizeChange && (
          <select
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            style={{
              padding: '6px 10px',
              borderRadius: '6px',
              border: '1px solid var(--card-border)',
              fontSize: '13px',
              cursor: 'pointer',
            }}
          >
            {pageSizeOptions.map(size => (
              <option key={size} value={size}>{size} / page</option>
            ))}
          </select>
        )}

        <div style={{ display: 'flex', gap: '4px' }}>
          <button
            onClick={() => onPageChange(1)}
            disabled={currentPage === 1}
            style={paginationButtonStyle}
          >
            <ChevronsLeft size={16} />
          </button>
          <button
            onClick={() => onPageChange(currentPage - 1)}
            disabled={currentPage === 1}
            style={paginationButtonStyle}
          >
            <ChevronLeft size={16} />
          </button>
          
          <span style={{
            padding: '6px 12px',
            fontSize: '13px',
            color: 'var(--text-primary)',
          }}>
            Page {currentPage} of {totalPages}
          </span>

          <button
            onClick={() => onPageChange(currentPage + 1)}
            disabled={currentPage === totalPages}
            style={paginationButtonStyle}
          >
            <ChevronRight size={16} />
          </button>
          <button
            onClick={() => onPageChange(totalPages)}
            disabled={currentPage === totalPages}
            style={paginationButtonStyle}
          >
            <ChevronsRight size={16} />
          </button>
        </div>
      </div>
    </div>
  );
});

const paginationButtonStyle: React.CSSProperties = {
  padding: '6px',
  borderRadius: '6px',
  border: '1px solid var(--card-border)',
  background: 'var(--bg)',
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
};

export default OptimizedTable;
