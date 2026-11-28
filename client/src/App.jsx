import React, { useEffect, useState } from 'react';
import {
  Activity,
  PlusCircle,
  GitBranch,
  CheckSquare,
  History,
  FlaskConical,
  Database,
  Waves,
} from 'lucide-react';
import { api } from './api';
import { OverviewPage } from './components/OverviewPage';
import { CreateDecisionPage } from './components/CreateDecisionPage';
import { ImpactAnalysisPage } from './components/ImpactAnalysisPage';
import { MyActionsPage } from './components/MyActionsPage';
import { DecisionHistoryPage } from './components/DecisionHistoryPage';
import { JuryTestBenchPage } from './components/JuryTestBenchPage';
import { DatasetRulesPage } from './components/DatasetRulesPage';

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: Activity },
  { id: 'create', label: 'Create Decision', icon: PlusCircle },
  { id: 'impact', label: 'Impact & Graph', icon: GitBranch },
  { id: 'actions', label: 'My Actions', icon: CheckSquare },
  { id: 'history', label: 'Decision History', icon: History },
  { id: 'jury', label: 'Jury Test Bench', icon: FlaskConical },
  { id: 'dataset', label: 'Dataset & Rules', icon: Database },
];

export default function App() {
  const [page, setPage] = useState('overview');
  const [overview, setOverview] = useState(null);
  const [employees, setEmployees] = useState([]);
  const [workItems, setWorkItems] = useState([]);
  const [dependencies, setDependencies] = useState([]);
  const [rules, setRules] = useState([]);
  const [decisions, setDecisions] = useState([]);
  const [selectedDecisionId, setSelectedDecisionId] = useState('B001');
  const [error, setError] = useState('');

  const loadAll = async () => {
    try {
      setError('');
      const [ov, emps, wis, deps, rls, decs] = await Promise.all([
        api.getOverview(),
        api.getEmployees(),
        api.getWorkItems(),
        api.getDependencies(),
        api.getRules(),
        api.getDecisions(),
      ]);
      setOverview(ov);
      setEmployees(emps);
      setWorkItems(wis);
      setDependencies(deps);
      setRules(rls);
      setDecisions(decs);
    } catch (err) {
      setError(
        `Cannot reach RIPPLE API (${err.message}). Make sure the backend server is running on port 3001.`
      );
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleInspectDecision = (id) => {
    setSelectedDecisionId(id);
    setPage('impact');
  };

  const handleCreatedDecision = async (id) => {
    await loadAll();
    setSelectedDecisionId(id);
    setPage('impact');
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <aside className="w-64 shrink-0 bg-slate-900 text-slate-100 flex flex-col">
        <div className="px-5 py-5 border-b border-slate-800 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center shadow-sm">
            <Waves className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="font-bold tracking-wide text-white text-base leading-none">
              RIPPLE
            </div>
            <div className="text-[11px] text-slate-400 mt-1">
              PS-02 Decision Intelligence
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = page === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setPage(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition cursor-pointer ${
                  active
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 text-[11px] text-slate-400 space-y-1">
          <div className="font-semibold text-slate-300">INNOVEDAM 2026</div>
          <div>30 Employees · 120 Work Items</div>
          <div>132 Dependencies · Rules R1–R5</div>
        </div>
      </aside>

      <main className="flex-1 min-w-0 p-6 lg:p-8 overflow-y-auto">
        {error && (
          <div className="mb-6 rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        {page === 'overview' && (
          <OverviewPage
            overview={overview}
            onInspectDecision={handleInspectDecision}
            onNavigate={setPage}
          />
        )}
        {page === 'create' && (
          <CreateDecisionPage
            employees={employees}
            workItems={workItems}
            decisions={decisions}
            onCreated={handleCreatedDecision}
          />
        )}
        {page === 'impact' && (
          <ImpactAnalysisPage
            decisions={decisions}
            selectedId={selectedDecisionId}
            onSelectId={setSelectedDecisionId}
            onRefresh={loadAll}
          />
        )}
        {page === 'actions' && (
          <MyActionsPage employees={employees} onRefreshOverview={loadAll} />
        )}
        {page === 'history' && (
          <DecisionHistoryPage
            decisions={decisions}
            onInspect={handleInspectDecision}
            onRefresh={loadAll}
          />
        )}
        {page === 'jury' && <JuryTestBenchPage />}
        {page === 'dataset' && (
          <DatasetRulesPage
            employees={employees}
            workItems={workItems}
            dependencies={dependencies}
            rules={rules}
            onRefresh={loadAll}
          />
        )}
      </main>
    </div>
  );
}
