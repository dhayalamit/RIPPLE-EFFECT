import React, { useState } from 'react';
import { api } from '../api';
import { Badge } from './Badges';
import { DependencyGraph } from './DependencyGraph';
import { Eye, Send } from 'lucide-react';

export function CreateDecisionPage({ employees, workItems, decisions, onCreated }) {
  const [form, setForm] = useState({
    root_work_id: 'W002',
    decider_id: 'E006',
    decision_type: 'Reschedule',
    status: 'Approved',
    visibility: 'Internal',
    reverses_id: '',
    decision_text: 'Reschedule: Build for program 01; move milestone by 5 working days.',
  });
  const [preview, setPreview] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const approvedDecisions = decisions.filter((d) => d.status === 'Approved' && d.decision_type !== 'Reverse');

  const handlePreview = async () => {
    setError('');
    try {
      const res = await api.previewDecision(form);
      setPreview(res);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const created = await api.createDecision(form);
      onCreated(created.decision.decision_id);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Decision Intake</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Submit a Draft, Approved, or Reversal decision. Drafts never trigger operational actions (Rule R1).
        </p>
      </div>

      {error && (
        <div className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="rounded-xl bg-white border border-slate-200 p-6 shadow-xs space-y-5"
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Decision Type
            </label>
            <select
              value={form.decision_type}
              onChange={(e) => setForm({ ...form, decision_type: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="Reschedule">Reschedule</option>
              <option value="Budget revision">Budget revision</option>
              <option value="Scope change">Scope change</option>
              <option value="Suspend">Suspend</option>
              <option value="Cancel">Cancel</option>
              <option value="Reverse">Reverse</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Status (R1)
            </label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="Approved">Approved (Triggers Ripple)</option>
              <option value="Draft">Draft (No Action Triggered)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Visibility / Confidentiality (R4)
            </label>
            <select
              value={form.visibility}
              onChange={(e) => setForm({ ...form, visibility: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="Internal">Internal</option>
              <option value="Confidential">Confidential (Redacted for Internal)</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Root Work Item (R2)
            </label>
            <select
              value={form.root_work_id}
              onChange={(e) => setForm({ ...form, root_work_id: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white font-mono"
            >
              {workItems.map((w) => (
                <option key={w.work_id} value={w.work_id}>
                  {w.work_id} · {w.program_id} · {w.deliverable} ({w.status})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Decider
            </label>
            <select
              value={form.decider_id}
              onChange={(e) => setForm({ ...form, decider_id: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              {employees.map((emp) => (
                <option key={emp.employee_id} value={emp.employee_id}>
                  {emp.employee_id} · {emp.team} {emp.role} ({emp.clearance})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Reverses Decision ID (R5, optional)
            </label>
            <select
              value={form.reverses_id}
              onChange={(e) => setForm({ ...form, reverses_id: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white font-mono"
            >
              <option value="">None</option>
              {approvedDecisions.map((d) => (
                <option key={d.decision_id} value={d.decision_id}>
                  {d.decision_id} ({d.root_work_id} · {d.decision_type})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Decision Description
          </label>
          <textarea
            rows={2}
            value={form.decision_text}
            onChange={(e) => setForm({ ...form, decision_text: e.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            placeholder="Describe the business decision..."
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handlePreview}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 cursor-pointer"
          >
            <Eye className="w-4 h-4" />
            Dry-Run Impact Preview
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            {submitting ? 'Submitting...' : 'Submit Decision'}
          </button>
        </div>
      </form>

      {preview && (
        <div className="rounded-xl bg-white border border-slate-200 p-6 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold text-slate-900">
              Dry-Run Impact Preview
            </h2>
            <div className="flex items-center gap-2">
              <Badge label={preview.triggered ? 'Will Trigger' : 'No Action (R1)'} variant={preview.triggered ? 'Approved' : 'Draft'} />
              <span className="text-xs text-slate-600">
                {preview.affectedWorkIds.length} affected items · {preview.recipientIds.length} distinct recipients
                {preview.redactedRecipientIds.length > 0 &&
                  ` · ${preview.redactedRecipientIds.length} redacted`}
              </span>
            </div>
          </div>
          <DependencyGraph detail={preview} />
        </div>
      )}
    </div>
  );
}
