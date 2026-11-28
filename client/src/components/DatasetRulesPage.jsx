import React, { useState } from 'react';
import { api } from '../api';
import { Badge } from './Badges';
import { RotateCcw } from 'lucide-react';

export function DatasetRulesPage({
  employees,
  workItems,
  dependencies,
  rules,
  onRefresh,
}) {
  const [tab, setTab] = useState('employees');
  const [query, setQuery] = useState('');

  const handleReset = async () => {
    await api.resetBaseline();
    await onRefresh();
  };

  const q = query.toLowerCase();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Dataset & Governance Rules
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Official INNOVEDAM 2026 PS-02 dataset: 30 employees, 120 work items, 132 dependencies, 5 rules.
          </p>
        </div>

        <button
          onClick={handleReset}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset to Baseline Dataset
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg p-1">
          {[
            ['employees', `Employees (${employees.length})`],
            ['workItems', `Work Items (${workItems.length})`],
            ['dependencies', `Dependencies (${dependencies.length})`],
            ['rules', `Rules (${rules.length})`],
          ].map(([key, label]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                tab === key
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter records..."
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs w-64"
        />
      </div>

      <div className="rounded-xl bg-white border border-slate-200 overflow-hidden shadow-xs">
        {tab === 'employees' && (
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5">ID</th>
                <th className="px-4 py-2.5">Team</th>
                <th className="px-4 py-2.5">Role</th>
                <th className="px-4 py-2.5">Manager</th>
                <th className="px-4 py-2.5">Clearance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {employees
                .filter((e) => JSON.stringify(e).toLowerCase().includes(q))
                .map((e) => (
                  <tr key={e.employee_id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono font-bold">{e.employee_id}</td>
                    <td className="px-4 py-2.5">{e.team}</td>
                    <td className="px-4 py-2.5">{e.role}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-500">{e.manager_id || '—'}</td>
                    <td className="px-4 py-2.5">
                      <Badge label={e.clearance} />
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        )}

        {tab === 'workItems' && (
          <div className="max-h-[540px] overflow-y-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 sticky top-0">
                <tr>
                  <th className="px-4 py-2.5">Work ID</th>
                  <th className="px-4 py-2.5">Program</th>
                  <th className="px-4 py-2.5">Deliverable</th>
                  <th className="px-4 py-2.5">Owner</th>
                  <th className="px-4 py-2.5">Team</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Due Date</th>
                  <th className="px-4 py-2.5">Visibility</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {workItems
                  .filter((w) => JSON.stringify(w).toLowerCase().includes(q))
                  .map((w) => (
                    <tr key={w.work_id} className="hover:bg-slate-50">
                      <td className="px-4 py-2 font-mono font-bold">{w.work_id}</td>
                      <td className="px-4 py-2 font-mono">{w.program_id}</td>
                      <td className="px-4 py-2">{w.deliverable}</td>
                      <td className="px-4 py-2 font-mono">{w.owner_id}</td>
                      <td className="px-4 py-2">{w.team}</td>
                      <td className="px-4 py-2"><Badge label={w.status} /></td>
                      <td className="px-4 py-2 font-mono">{w.due_date}</td>
                      <td className="px-4 py-2"><Badge label={w.visibility} /></td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'dependencies' && (
          <div className="max-h-[540px] overflow-y-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 sticky top-0">
                <tr>
                  <th className="px-4 py-2.5">Prerequisite (Source)</th>
                  <th className="px-4 py-2.5">Dependent (Target)</th>
                  <th className="px-4 py-2.5">Relationship</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dependencies
                  .filter((d) => JSON.stringify(d).toLowerCase().includes(q))
                  .map((d, i) => (
                    <tr key={i} className="hover:bg-slate-50">
                      <td className="px-4 py-2 font-mono font-semibold">{d.prerequisite_work_id}</td>
                      <td className="px-4 py-2 font-mono font-semibold text-indigo-700">
                        → {d.dependent_work_id}
                      </td>
                      <td className="px-4 py-2">{d.relationship}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'rules' && (
          <div className="p-5 space-y-3">
            {rules.map((r) => (
              <div key={r.rule} className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                <div className="font-mono text-xs font-bold text-indigo-700">{r.rule}</div>
                <p className="text-sm text-slate-800 mt-1">{r.description}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
