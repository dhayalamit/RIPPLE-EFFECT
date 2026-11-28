import React from 'react';
import {
  Users,
  ClipboardList,
  GitFork,
  CheckCircle2,
  Clock,
  RotateCcw,
  ShieldAlert,
  ArrowRight,
} from 'lucide-react';
import { Badge } from './Badges';

export function OverviewPage({ overview, onInspectDecision, onNavigate }) {
  if (!overview) return null;
  const { counts, recentDecisions, rules } = overview;

  const cards = [
    {
      label: 'Employees',
      value: counts.employees,
      sub: '10 teams · 2 clearance tiers',
      icon: Users,
      color: 'text-indigo-600 bg-indigo-50',
    },
    {
      label: 'Work Items',
      value: counts.workItems,
      sub: `${counts.dependencies} directed dependencies`,
      icon: ClipboardList,
      color: 'text-cyan-600 bg-cyan-50',
    },
    {
      label: 'Active Actions',
      value: counts.actions.pending + counts.actions.inProgress,
      sub: `${counts.actions.completed} completed · ${counts.actions.withdrawn} withdrawn`,
      icon: Clock,
      color: 'text-amber-600 bg-amber-50',
    },
    {
      label: 'Decisions Logged',
      value: counts.decisions.total,
      sub: `${counts.decisions.approved} approved · ${counts.decisions.draft} draft · ${counts.decisions.reversals} reversals`,
      icon: GitFork,
      color: 'text-emerald-600 bg-emerald-50',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Decision Intelligence Overview
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            One decision. Every consequence. Targeted, privacy-aware coordination across teams.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => onNavigate('create')}
            className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 transition cursor-pointer"
          >
            + New Decision
          </button>
          <button
            onClick={() => onNavigate('jury')}
            className="px-4 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 text-sm font-medium hover:bg-slate-50 transition cursor-pointer"
          >
            Jury Test Bench
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div
              key={c.label}
              className="rounded-xl bg-white border border-slate-200 p-5 shadow-xs"
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-slate-500">{c.label}</span>
                <span className={`p-2 rounded-lg ${c.color}`}>
                  <Icon className="w-4 h-4" />
                </span>
              </div>
              <div className="text-3xl font-bold text-slate-900 mt-2">{c.value}</div>
              <div className="text-xs text-slate-500 mt-1">{c.sub}</div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-xl bg-white border border-slate-200 overflow-hidden shadow-xs">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">Recent Decision Ripples</h2>
            <button
              onClick={() => onNavigate('history')}
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700 cursor-pointer"
            >
              View all {counts.decisions.total} →
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {recentDecisions.map((d) => (
              <div
                key={d.decision_id}
                className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70 transition"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-slate-900">
                      {d.decision_id}
                    </span>
                    <Badge label={d.status} />
                    <Badge label={d.decision_type} variant={d.decision_type === 'Reverse' ? 'Reverse' : undefined} />
                    <Badge label={d.visibility} />
                    <span className="text-xs text-slate-500">
                      Root: <span className="font-mono">{d.root_work_id}</span> ({d.program_id})
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 truncate mt-1">
                    {d.decision_text}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right text-xs">
                    <div className="font-semibold text-slate-900">
                      {d.recipientCount} recipients
                    </div>
                    <div className="text-slate-500">{d.affectedCount} work items</div>
                  </div>
                  <button
                    onClick={() => onInspectDecision(d.decision_id)}
                    className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-indigo-50 hover:text-indigo-600 hover:border-indigo-200 transition cursor-pointer"
                    title="Inspect Impact Graph"
                  >
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl bg-white border border-slate-200 p-5 shadow-xs space-y-4">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-indigo-600" />
            <h2 className="font-semibold text-slate-900">Active Governance Rules</h2>
          </div>
          <div className="space-y-3">
            {rules.map((r) => (
              <div
                key={r.rule}
                className="rounded-lg bg-slate-50 border border-slate-200 p-3"
              >
                <div className="text-xs font-bold text-indigo-700 font-mono">
                  {r.rule}
                </div>
                <p className="text-xs text-slate-700 mt-1 leading-relaxed">
                  {r.description}
                </p>
              </div>
            ))}
          </div>
          <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              Deterministic R1–R5 verified
            </span>
            <span className="inline-flex items-center gap-1">
              <RotateCcw className="w-3.5 h-3.5 text-purple-600" />
              Reversal audit enabled
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
