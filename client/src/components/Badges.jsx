import React from 'react';

const STATUS_STYLES = {
  Approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Draft: 'bg-amber-50 text-amber-700 border-amber-200',
  Pending: 'bg-amber-50 text-amber-700 border-amber-200',
  Acknowledged: 'bg-sky-50 text-sky-700 border-sky-200',
  'In Progress': 'bg-indigo-50 text-indigo-700 border-indigo-200',
  Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Withdrawn: 'bg-rose-50 text-rose-700 border-rose-200 line-through',
  Open: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Closed: 'bg-slate-100 text-slate-600 border-slate-300',
  Reverse: 'bg-purple-50 text-purple-700 border-purple-200',
  Confidential: 'bg-rose-50 text-rose-700 border-rose-200',
  Internal: 'bg-slate-100 text-slate-700 border-slate-200',
  Direct: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  Indirect: 'bg-cyan-50 text-cyan-700 border-cyan-200',
};

export function Badge({ label, variant }) {
  const cls =
    STATUS_STYLES[variant || label] ||
    'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${cls}`}
    >
      {label}
    </span>
  );
}
