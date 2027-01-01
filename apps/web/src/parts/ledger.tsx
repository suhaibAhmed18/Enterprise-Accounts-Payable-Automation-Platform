'use client';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import { cx } from '@/lib/cx';
import { Button, Press } from '@/ui';
import s from './ledger.module.css';

export interface Column<T> {
  key: string;
  label: string;
  cell: (row: T) => ReactNode;
  /** Numbers stand on the right. */
  end?: boolean;
  /** When there is less room, columns with a higher number leave first: 3 below a laptop, 2 on a phone. */
  leave?: 2 | 3;
  /** Numbers and codes stay in one piece. */
  whole?: boolean;
}

interface LedgerProps<T> {
  /** What the list shows, for screen readers. */
  label: string;
  columns: Column<T>[];
  rows: T[];
  idOf: (row: T) => string;
  /** The row opens in place: the first column becomes its button. */
  open?: { id: string | null; onChange: (id: string | null) => void; content: (row: T) => ReactNode };
  /** Shown under the first column on a phone, where other columns have left. */
  small?: (row: T) => ReactNode;
  total?: { label: string; value: ReactNode };
  paging?: { page: number; size: number; total: number; onChange: (page: number) => void };
}

/** The dense list: banded like a ledger printout, and a row opens where it stands. */
export function Ledger<T>({ label, columns, rows, idOf, open, small, total, paging }: LedgerProps<T>) {
  const place = (c: Column<T>) => cx(c.end && s.end, c.whole && s.whole, c.leave && s[`leave${c.leave}`]);
  const pages = paging ? Math.max(1, Math.ceil(paging.total / paging.size)) : 1;
  return (
    <div>
      <table className={s.ledger}>
        <caption className="hidden-text">{label}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={place(c)}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, n) => {
            const id = idOf(row);
            const isOpen = open?.id === id;
            return (
              <Fragment key={id}>
                <tr className={cx(s.row, n % 2 === 0 && s.band, open && s.opens, isOpen && s.isOpen)} onClick={open && (() => open.onChange(isOpen ? null : id))}>
                  {columns.map((c, i) =>
                    i === 0 ? (
                      <th key={c.key} scope="row" className={place(c)}>
                        {open ? (
                          <Press
                            className={s.opener}
                            aria-expanded={isOpen}
                            onClick={(e) => {
                              e.stopPropagation();
                              open.onChange(isOpen ? null : id);
                            }}
                          >
                            {c.cell(row)}
                          </Press>
                        ) : (
                          c.cell(row)
                        )}
                        {small && <span className={s.small}>{small(row)}</span>}
                      </th>
                    ) : (
                      <td key={c.key} className={place(c)}>
                        {c.cell(row)}
                      </td>
                    ),
                  )}
                </tr>
                {isOpen && (
                  <tr className={cx(s.inside, n % 2 === 0 && s.band)}>
                    <td colSpan={columns.length}>{open.content(row)}</td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
      {(total || paging) && (
        <div className={s.foot}>
          {total && (
            <p className={s.total}>
              <span>{total.label}</span>
              <span>{total.value}</span>
            </p>
          )}
          {paging && pages > 1 && (
            <div className={s.paging}>
              <Button look="quiet" icon={<ChevronLeft size={20} />} disabled={paging.page <= 1} onClick={() => paging.onChange(paging.page - 1)}>
                Before
              </Button>
              <span>
                Page {paging.page} of {pages}
              </span>
              <Button look="quiet" disabled={paging.page >= pages} onClick={() => paging.onChange(paging.page + 1)}>
                Next <ChevronRight size={20} />
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
