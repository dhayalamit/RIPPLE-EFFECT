import React, { useState } from 'react';
import { api } from '../api';
import { Badge } from './Badges';
import { RotateCcw, CheckCircle2, ArrowRight } from 'lucide-react';

export function DecisionHistoryPage({ decisions, onInspect, onRefresh }) {
  const [filter, setFilter] = useState('All');

  const filtered = decisions.filter((d) => {
    if (filter === 'Approved') return d.status === 'Approved';
    if (filter === 'Draft') return d.status === 'Draft';
    if (filter === 'Reversals') return d.decision_type === 'Reverse' || d.reverses_id;
    if (filter === 'Confidential') return d.visibility === 'Confidential';
    return true;
  });

  const handleApprove = async (id) => {
    await api.approveDecision(id);
    await onRefresh();
  };

  const handleReverse = async (id) => {
    const res = await api.reverseDecision(id);
    await onRefresh();
    onInspect(res.decision.decision_id);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Decision History & Reversals
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Approve pending drafts (R1) or reverse approved decisions to withdraw downstream actions (R5).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 bg-white border border-slate-200 rounded-lg p-1">
          {['All', 'Approved', 'Draft', 'Reversals', 'Confidential'].map((tab) => (
            <button
              key={tab}
              onClick={() => setFilter(tab)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition ${
                filter === tab
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-xl bg-white border border-slate-200 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">ID</th>
                <th className="px-4 py-3">Program / Root</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Visibility</th>
                <th className="px-4 py-3">Impact</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {[...filtered].reverse().map((d) => (
                <tr key={d.decision_id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-mono font-bold text-slate-900">
                    {d.decision_id}
                    {d.reverses_id && (
                      <div className="text-[10px] text-purple-600 font-normal">
                        ↳ rev {d.reverses_id}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono">
                    {d.program_id} · {d.root_work_id}
                  </td>
                  <td className="px-4 py-3">
                    <Badge
                      label={d.decision_type}
                      variant={d.decision_type === 'Reverse' ? 'Reverse' : undefined}
                    />
                  </td>
                  <td className="px-4 py-3">
                    <Badge label={d.status} />
                  </td>
                  <td className="px-4 py-3">
                    <Badge label={d.visibility} />
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {d.triggered ? (
                      <span>
                        <strong>{d.recipientCount}</strong> recipients · {d.affectedCount} items
                        {d.redactedCount > 0 && ` (${d.redactedCount} redacted)`}
                      </span>
                    ) : (
                      <span className="text-amber-700">Suppressed (Draft)</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {d.status === 'Draft' && (
                        <button
                          onClick={() => handleApprove(d.decision_id)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3 h-3" /> Approve
                        </button>
                      )}
                      {d.status === 'Approved' && d.decision_type !== 'Reverse' && (
                        <button
                          onClick={() => handleReverse(d.decision_id)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-purple-600 text-white hover:bg-purple-700 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" /> Reverse
                        </button>
                      )}
                      <button
                        onClick={() => onInspect(d.decision_id)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        Inspect <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
