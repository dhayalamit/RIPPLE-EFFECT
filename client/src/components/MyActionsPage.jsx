import React, { useEffect, useState } from 'react';
import { api } from '../api';
import { Badge } from './Badges';
import { Bell, CheckCircle, Lock, MessageSquare } from 'lucide-react';

export function MyActionsPage({ employees, onRefreshOverview }) {
  const [selectedEmp, setSelectedEmp] = useState('E006');
  const [actions, setActions] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [commentMap, setCommentMap] = useState({});

  const empObj = employees.find((e) => e.employee_id === selectedEmp);

  const loadData = async () => {
    const [acts, notifs] = await Promise.all([
      api.getActions({ owner_id: selectedEmp }),
      api.getNotifications({ recipient_id: selectedEmp }),
    ]);
    setActions(acts);
    setNotifications(notifs);
  };

  useEffect(() => {
    loadData();
  }, [selectedEmp]);

  const handleStatusChange = async (actionId, status) => {
    await api.updateAction(actionId, { status, author_id: selectedEmp });
    await loadData();
    await onRefreshOverview();
  };

  const handleAddComment = async (actionId) => {
    const text = commentMap[actionId];
    if (!text?.trim()) return;
    await api.updateAction(actionId, { comment: text, author_id: selectedEmp });
    setCommentMap((prev) => ({ ...prev, [actionId]: '' }));
    await loadData();
  };

  const handleAck = async (notifId) => {
    await api.ackNotification(notifId);
    await loadData();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            My Actions & Targeted Notifications
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Switch employee persona to verify targeted delivery (R3) and clearance-based redaction (R4).
          </p>
        </div>

        <div className="flex items-center gap-3 bg-white border border-slate-200 rounded-xl px-3 py-2 shadow-xs">
          <span className="text-xs font-medium text-slate-500">Acting as:</span>
          <select
            value={selectedEmp}
            onChange={(e) => setSelectedEmp(e.target.value)}
            className="text-sm font-medium text-slate-900 bg-transparent focus:outline-none"
          >
            {employees.map((e) => (
              <option key={e.employee_id} value={e.employee_id}>
                {e.employee_id} · {e.team} {e.role} ({e.clearance})
              </option>
            ))}
          </select>
          {empObj && <Badge label={empObj.clearance} />}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl bg-white border border-slate-200 overflow-hidden shadow-xs">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2 font-semibold text-slate-900 text-sm">
              <Bell className="w-4 h-4 text-indigo-600" />
              Targeted Notifications ({notifications.length})
            </div>
          </div>
          <div className="divide-y divide-slate-100 max-h-[600px] overflow-y-auto">
            {notifications.length === 0 && (
              <div className="p-6 text-center text-sm text-slate-500">
                No notifications routed to {selectedEmp}.
              </div>
            )}
            {notifications.map((n) => (
              <div key={n.notification_id} className="p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-indigo-700">
                      {n.decision_id}
                    </span>
                    {n.redacted && (
                      <span className="inline-flex items-center gap-1 text-[11px] bg-rose-50 text-rose-700 border border-rose-200 px-2 py-0.5 rounded-full">
                        <Lock className="w-3 h-3" /> Redacted
                      </span>
                    )}
                    {n.is_reversal && <Badge label="Reversal" variant="Reverse" />}
                  </div>
                  {n.acknowledged ? (
                    <span className="inline-flex items-center gap-1 text-xs text-emerald-700 font-medium">
                      <CheckCircle className="w-3.5 h-3.5" /> Acknowledged
                    </span>
                  ) : (
                    <button
                      onClick={() => handleAck(n.notification_id)}
                      className="px-2.5 py-1 rounded-md bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 cursor-pointer"
                    >
                      Acknowledge
                    </button>
                  )}
                </div>
                <div className="text-xs font-semibold text-slate-900">{n.title}</div>
                <p className="text-xs text-slate-600 leading-relaxed">{n.body}</p>
                {n.why_receiving && (
                  <div className="text-[11px] bg-indigo-50/70 border border-indigo-100 rounded-md px-2.5 py-1.5 text-indigo-800">
                    <span className="font-semibold">Why am I receiving this?</span> {n.why_receiving}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl bg-white border border-slate-200 overflow-hidden shadow-xs">
          <div className="px-5 py-3.5 border-b border-slate-200 font-semibold text-slate-900 text-sm">
            Assigned Actions ({actions.length})
          </div>
          <div className="divide-y divide-slate-100 max-h-[600px] overflow-y-auto">
            {actions.length === 0 && (
              <div className="p-6 text-center text-sm text-slate-500">
                No operational actions assigned to {selectedEmp}.
              </div>
            )}
            {actions.map((a) => (
              <div key={a.action_id} className="p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-slate-900">
                      {a.work_id} · {a.deliverable}
                    </span>
                    <Badge label={a.status} />
                    <Badge label={a.impact_type} />
                  </div>
                  <span className="text-xs text-slate-500">Due {a.due_date}</span>
                </div>

                <p className="text-xs text-slate-600">{a.instruction}</p>

                {a.withdrawn_by && (
                  <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-md px-2.5 py-1">
                    Withdrawn by reversal decision <span className="font-mono font-bold">{a.withdrawn_by}</span>
                  </div>
                )}

                {a.status !== 'Withdrawn' && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {['Acknowledged', 'In Progress', 'Completed'].map((st) => (
                      <button
                        key={st}
                        onClick={() => handleStatusChange(a.action_id, st)}
                        disabled={a.status === st}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium border cursor-pointer transition ${
                          a.status === st
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                )}

                {a.comments?.length > 0 && (
                  <div className="space-y-1 pt-1">
                    {a.comments.map((c, idx) => (
                      <div key={idx} className="text-xs bg-slate-50 rounded-md px-2.5 py-1.5 text-slate-700">
                        <span className="font-mono font-semibold">{c.author_id}:</span> {c.text}
                      </div>
                    ))}
                  </div>
                )}

                {a.status !== 'Withdrawn' && (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={commentMap[a.action_id] || ''}
                      onChange={(e) =>
                        setCommentMap((prev) => ({ ...prev, [a.action_id]: e.target.value }))
                      }
                      placeholder="Add coordination note..."
                      className="flex-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs"
                    />
                    <button
                      onClick={() => handleAddComment(a.action_id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 text-xs text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <MessageSquare className="w-3 h-3" />
                      Post
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
