import React, { useState } from 'react';
import { api } from '../api';
import { Badge } from './Badges';
import { Play, Copy, Check } from 'lucide-react';

const SAMPLE_CSV = `decision_id,timestamp,program_id,root_work_id,decider_id,decision_type,status,visibility,reverses_id,decision_text
J001,2026-10-11 09:00:00,P001,W002,E006,Reschedule,Approved,Internal,,Reschedule: Build for program 01; move milestone by 5 days.
J002,2026-10-11 10:00:00,P004,W040,E030,Suspend,Approved,Confidential,,Suspend: Security review for program 04; confidential audit hold.
J003,2026-10-11 11:00:00,P002,W011,E002,Cancel,Draft,Internal,,Cancel: Scope for program 02; draft only.
J004,2026-10-11 12:00:00,P001,W002,E006,Reverse,Approved,Internal,J001,Reverse: Build for program 01; reverse J001.`;

export function JuryTestBenchPage() {
  const [input, setInput] = useState(SAMPLE_CSV);
  const [format, setFormat] = useState('csv');
  const [includeBaseline, setIncludeBaseline] = useState(true);
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const handleRun = async () => {
    setError('');
    try {
      const payload = format === 'json' ? JSON.parse(input) : input;
      const res = await api.evaluateJury({ format, payload, includeBaseline });
      setResults(res.results);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleCopy = () => {
    if (!results) return;
    navigator.clipboard.writeText(JSON.stringify(results, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Jury Sequential Test Bench
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Paste the 12 unseen jury decisions (CSV or JSON). Evaluates sequentially so reversal references exist, returning exact affected work items, distinct recipient IDs, and R4 redactions.
        </p>
      </div>

      <div className="rounded-xl bg-white border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setFormat('csv')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                format === 'csv'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-700'
              }`}
            >
              CSV Input
            </button>
            <button
              onClick={() => setFormat('json')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                format === 'json'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-700'
              }`}
            >
              JSON Array
            </button>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={includeBaseline}
              onChange={(e) => setIncludeBaseline(e.target.checked)}
              className="rounded border-slate-300"
            />
            Include 60 baseline decisions (for reversals referencing B001–B060)
          </label>
        </div>

        <textarea
          rows={7}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          className="w-full rounded-lg border border-slate-300 p-3 font-mono text-xs bg-slate-50"
        />

        {error && (
          <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
            {error}
          </div>
        )}

        <div className="flex items-center gap-3">
          <button
            onClick={handleRun}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 cursor-pointer"
          >
            <Play className="w-4 h-4" />
            Run Sequential Evaluation
          </button>
          {results && (
            <button
              onClick={handleCopy}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-medium hover:bg-slate-50 cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
              {copied ? 'Copied JSON' : 'Copy Result JSON'}
            </button>
          )}
        </div>
      </div>

      {results && (
        <div className="rounded-xl bg-white border border-slate-200 overflow-hidden shadow-xs">
          <div className="px-5 py-3.5 border-b border-slate-200 font-semibold text-slate-900 text-sm">
            Evaluation Output ({results.length} decisions)
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5">Decision</th>
                  <th className="px-4 py-2.5">Status / Type</th>
                  <th className="px-4 py-2.5">Open Affected Work IDs</th>
                  <th className="px-4 py-2.5">Closed Traversed</th>
                  <th className="px-4 py-2.5">Distinct Recipient IDs</th>
                  <th className="px-4 py-2.5">Redacted (R4)</th>
                  <th className="px-4 py-2.5">Withdrawn (R5)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {results.map((r) => (
                  <tr key={r.decision_id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono font-bold">
                      {r.decision_id}
                      <div className="text-[10px] font-normal text-slate-500">
                        Root: {r.root_work_id}
                      </div>
                    </td>
                    <td className="px-4 py-3 space-x-1">
                      <Badge label={r.status} />
                      <Badge label={r.visibility} />
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-800">
                      {r.open_affected_work_ids.length > 0
                        ? r.open_affected_work_ids.join(', ')
                        : '—'}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-500">
                      {r.closed_traversed_work_ids.length > 0
                        ? r.closed_traversed_work_ids.join(', ')
                        : '—'}
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-indigo-700">
                      {r.recipient_ids.length > 0 ? r.recipient_ids.join(', ') : '—'}
                    </td>
                    <td className="px-4 py-3 font-mono text-rose-700">
                      {r.redacted_recipient_ids.length > 0
                        ? r.redacted_recipient_ids.join(', ')
                        : '—'}
                    </td>
                    <td className="px-4 py-3 font-mono">
                      {r.withdrawn_action_count > 0 ? `${r.withdrawn_action_count} actions` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
