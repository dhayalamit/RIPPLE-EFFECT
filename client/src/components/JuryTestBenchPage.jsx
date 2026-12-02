import React, { useMemo, useState } from 'react';
import { api } from '../api';
import { parseCSV } from '../engine/browserApi';
import { Badge } from './Badges';
import { Play, Copy, Check, Download } from 'lucide-react';

const SAMPLE_CSV = `decision_id,timestamp,program_id,root_work_id,decider_id,decision_type,status,visibility,reverses_id,decision_text
J001,2026-10-11 09:00:00,P001,W002,E006,Reschedule,Approved,Internal,,Reschedule: Build for program 01; move milestone by 5 days.
J002,2026-10-11 10:00:00,P004,W040,E030,Suspend,Approved,Confidential,,Suspend: Security review for program 04; confidential audit hold.
J003,2026-10-11 11:00:00,P002,W011,E002,Cancel,Draft,Internal,,Cancel: Scope for program 02; draft only.
J004,2026-10-11 12:00:00,P001,W002,E006,Reverse,Approved,Internal,J001,Reverse: Build for program 01; reverse J001.`;

function computeSetF1(predArr, keyArr) {
  const pSet = new Set(predArr.filter(Boolean));
  const kSet = new Set(keyArr.filter(Boolean));
  if (pSet.size === 0 && kSet.size === 0) return { p: 1, r: 1, f1: 1 };
  if (pSet.size === 0 || kSet.size === 0) return { p: 0, r: 0, f1: 0 };
  let inter = 0;
  for (const x of pSet) if (kSet.has(x)) inter++;
  const p = inter / pSet.size;
  const r = inter / kSet.size;
  const f1 = p + r > 0 ? (2 * p * r) / (p + r) : 0;
  return { p, r, f1 };
}

export function JuryTestBenchPage() {
  const [input, setInput] = useState(SAMPLE_CSV);
  const [answerKeyCsv, setAnswerKeyCsv] = useState('');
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

  const juryCsv = useMemo(() => {
    if (!results) return '';
    const rows = results.map((r) =>
      [
        r.decision_id,
        r.outcome || 'NOTIFIED',
        (r.affected_work_ids || []).join(';'),
        (r.recipient_ids || []).join(';'),
        (r.redacted_for || r.redacted_recipient_ids || []).join(';'),
        r.reverses_id || '',
      ].join(',')
    );
    return ['decision_id,outcome,affected_work_ids,recipient_ids,redacted_for,reverses_id', ...rows].join('\n');
  }, [results]);

  const f1Scores = useMemo(() => {
    if (!results || !answerKeyCsv.trim()) return null;
    try {
      const keyRows = parseCSV(answerKeyCsv);
      const keyById = new Map(keyRows.map((k) => [k.decision_id, k]));
      const perRow = results
        .filter((r) => keyById.has(r.decision_id))
        .map((r) => {
          const k = keyById.get(r.decision_id);
          const keyWork = (k.affected_work_ids || '').split(';').filter(Boolean);
          const keyRecip = (k.recipient_ids || '').split(';').filter(Boolean);
          const workScore = computeSetF1(r.affected_work_ids || [], keyWork);
          const recipScore = computeSetF1(r.recipient_ids || [], keyRecip);
          return {
            decision_id: r.decision_id,
            workF1: workScore.f1,
            recipF1: recipScore.f1,
          };
        });
      if (perRow.length === 0) return null;
      const avgWorkF1 = perRow.reduce((s, x) => s + x.workF1, 0) / perRow.length;
      const avgRecipF1 = perRow.reduce((s, x) => s + x.recipF1, 0) / perRow.length;
      return { perRow, avgWorkF1, avgRecipF1 };
    } catch {
      return null;
    }
  }, [results, answerKeyCsv]);

  const handleCopy = () => {
    if (!results) return;
    navigator.clipboard.writeText(JSON.stringify(results, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleDownloadCsv = () => {
    if (!juryCsv) return;
    const blob = new Blob([juryCsv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ripple_jury_results.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Jury Sequential Test Bench & F1 Benchmark
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Paste the 12 unseen jury decisions (CSV or JSON). Evaluates in timestamp order, exports Jury CSV, and optionally scores F1 against an answer key.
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
          rows={6}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          className="w-full rounded-lg border border-slate-300 p-3 font-mono text-xs bg-slate-50"
        />

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Optional Answer Key CSV (for live Precision / Recall / F1 scoring)
          </label>
          <textarea
            rows={3}
            value={answerKeyCsv}
            onChange={(e) => setAnswerKeyCsv(e.target.value)}
            placeholder="decision_id,outcome,affected_work_ids,recipient_ids,redacted_for,reverses_id"
            className="w-full rounded-lg border border-slate-300 p-2.5 font-mono text-xs bg-slate-50"
          />
        </div>

        {error && (
          <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={handleRun}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 cursor-pointer"
          >
            <Play className="w-4 h-4" />
            Run Sequential Evaluation
          </button>
          {results && (
            <>
              <button
                onClick={handleDownloadCsv}
                className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Download Jury CSV
              </button>
              <button
                onClick={handleCopy}
                className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-medium hover:bg-slate-50 cursor-pointer"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                {copied ? 'Copied JSON' : 'Copy Result JSON'}
              </button>
            </>
          )}
        </div>
      </div>

      {f1Scores && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="text-sm font-semibold text-emerald-900">
            F1 Benchmark Score ({f1Scores.perRow.length} matched decisions)
          </div>
          <div className="flex items-center gap-6 text-sm font-mono">
            <span>
              Work Items Avg F1: <strong>{f1Scores.avgWorkF1.toFixed(3)}</strong>
            </span>
            <span>
              Recipients Avg F1: <strong>{f1Scores.avgRecipF1.toFixed(3)}</strong>
            </span>
          </div>
        </div>
      )}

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
                  <th className="px-4 py-2.5">Outcome</th>
                  <th className="px-4 py-2.5">Affected Work IDs (incl. Closed)</th>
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
                      <Badge label={r.outcome || r.status} />
                      <Badge label={r.visibility} />
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-800">
                      {r.affected_work_ids?.length > 0
                        ? r.affected_work_ids.join(', ')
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
