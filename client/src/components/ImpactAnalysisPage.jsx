import React, { useEffect, useState } from 'react';
import { api } from '../api';
import { Badge } from './Badges';
import { DependencyGraph } from './DependencyGraph';
import { Lock, Unlock, RotateCcw, CheckCircle2 } from 'lucide-react';

export function ImpactAnalysisPage({
  decisions,
  selectedId,
  onSelectId,
  onRefresh,
}) {
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!selectedId) return;
    setLoading(true);
    api
      .getDecisionDetail(selectedId)
      .then(setDetail)
      .finally(() => setLoading(false));
  }, [selectedId, decisions]);

  const handleApprove = async () => {
    await api.approveDecision(selectedId);
    await onRefresh();
  };

  const handleReverse = async () => {
    const res = await api.reverseDecision(selectedId);
    await onRefresh();
    onSelectId(res.decision.decision_id);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Impact Analysis & Explainable Graph
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Inspect transitive dependency paths (R2), closed-item traversal (R3), and clearance redaction (R4).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={selectedId || ''}
            onChange={(e) => onSelectId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono"
          >
            {decisions.map((d) => (
              <option key={d.decision_id} value={d.decision_id}>
                {d.decision_id} · {d.status} · {d.decision_type} ({d.root_work_id})
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading && <div className="text-sm text-slate-500">Loading impact graph...</div>}

      {detail && !loading && (
        <>
          <div className="rounded-xl bg-white border border-slate-200 p-5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-lg font-bold text-slate-900">
                  {detail.decision.decision_id}
                </span>
                <Badge label={detail.decision.status} />
                <Badge
                  label={detail.decision.decision_type}
                  variant={detail.decision.decision_type === 'Reverse' ? 'Reverse' : undefined}
                />
                <Badge label={detail.decision.visibility} />
                {detail.decision.reverses_id && (
                  <span className="text-xs font-mono bg-purple-50 text-purple-700 border border-purple-200 px-2 py-0.5 rounded-full">
                    Reverses {detail.decision.reverses_id} ({detail.withdrawnActionCount} actions withdrawn)
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {detail.decision.status === 'Draft' && (
                  <button
                    onClick={handleApprove}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Approve Draft
                  </button>
                )}
                {detail.decision.status === 'Approved' &&
                  detail.decision.decision_type !== 'Reverse' && (
                    <button
                      onClick={handleReverse}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-600 text-white text-xs font-medium hover:bg-purple-700 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reverse Decision
                    </button>
                  )}
              </div>
            </div>

            <p className="text-sm text-slate-700">{detail.decision.decision_text}</p>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2 border-t border-slate-100 text-xs">
              <div>
                <div className="text-slate-500">Root Work Item</div>
                <div className="font-mono font-semibold text-slate-900">{detail.rootWorkId}</div>
              </div>
              <div>
                <div className="text-slate-500">Total Traversed</div>
                <div className="font-semibold text-slate-900">
                  {detail.affectedWorkIds.length} ({detail.directWorkIds.length} direct, {detail.indirectWorkIds.length} indirect)
                </div>
              </div>
              <div>
                <div className="text-slate-500">Open / Closed</div>
                <div className="font-semibold text-slate-900">
                  {detail.openAffectedWorkIds.length} Open · {detail.closedTraversedWorkIds.length} Closed
                </div>
              </div>
              <div>
                <div className="text-slate-500">Distinct Recipients</div>
                <div className="font-semibold text-indigo-700 font-mono">
                  {detail.recipientIds.length > 0 ? detail.recipientIds.join(', ') : 'None'}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Redacted (R4)</div>
                <div className="font-semibold text-rose-700 font-mono">
                  {detail.redactedRecipientIds.length > 0
                    ? detail.redactedRecipientIds.join(', ')
                    : 'None'}
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-white border border-slate-200 p-5 shadow-xs space-y-3">
            <h2 className="font-semibold text-slate-900">
              Explainable Dependency Graph (Click a node to trace its path)
            </h2>
            <DependencyGraph detail={detail} />
          </div>

          {detail.triggered && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="rounded-xl bg-white border border-slate-200 overflow-hidden shadow-xs">
                <div className="px-5 py-3.5 border-b border-slate-200 font-semibold text-slate-900 text-sm">
                  Affected Work Items ({detail.affectedNodes.length})
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-2.5">Work</th>
                        <th className="px-4 py-2.5">Deliverable</th>
                        <th className="px-4 py-2.5">Owner</th>
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-4 py-2.5">Impact</th>
                        <th className="px-4 py-2.5">Path</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {detail.affectedNodes.map((n) => (
                        <tr key={n.work_id} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5 font-mono font-semibold">{n.work_id}</td>
                          <td className="px-4 py-2.5">{n.deliverable}</td>
                          <td className="px-4 py-2.5 font-mono">
                            {n.owner_id} <span className="text-slate-400">({n.team})</span>
                          </td>
                          <td className="px-4 py-2.5">
                            <Badge label={n.status} />
                          </td>
                          <td className="px-4 py-2.5">
                            <Badge label={n.impact_type} />
                          </td>
                          <td className="px-4 py-2.5 font-mono text-slate-500">
                            {n.path.join('→')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="rounded-xl bg-white border border-slate-200 overflow-hidden shadow-xs">
                <div className="px-5 py-3.5 border-b border-slate-200 font-semibold text-slate-900 text-sm">
                  Targeted Notifications & R4 Redaction ({detail.notifications.length})
                </div>
                <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
                  {detail.notifications.map((n) => (
                    <div key={n.notification_id} className="p-4 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-slate-900">
                            {n.recipient_id}
                          </span>
                          <span className="text-xs text-slate-500">
                            {n.recipient_team} · {n.recipient_role}
                          </span>
                          <Badge label={n.recipient_clearance} />
                        </div>
                        {n.redacted ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-full">
                            <Lock className="w-3 h-3" /> Redacted (R4)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                            <Unlock className="w-3 h-3" /> Full Context
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-semibold text-slate-800">{n.title}</div>
                      <p className="text-xs text-slate-600 leading-relaxed">{n.body}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
