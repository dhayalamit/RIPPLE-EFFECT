import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { loadDatasetFromDir, parseCSV } from './engine/csvParser.js';
import {
  evaluateDecision,
  runSequentialSimulation,
} from './engine/impactEngine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../data');

const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));

let state = null;

function initializeState() {
  const baseDataset = loadDatasetFromDir(DATA_DIR);
  const sim = runSequentialSimulation(baseDataset.decisions, baseDataset);
  state = {
    baseDataset,
    decisions: [...baseDataset.decisions],
    evaluations: sim.evaluationsById,
    actions: sim.actions,
    notifications: sim.notifications,
    auditLog: sim.auditLog,
    employeesById: sim.employeesById,
    workItemsById: sim.workItemsById,
    adjacencyMap: sim.adjacencyMap,
    decisionsById: sim.decisionsById,
  };
}

initializeState();

function getNowIST() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}

function summarizeEvaluation(ev) {
  return {
    decision: ev.decision,
    outcome: ev.outcome,
    lifecycle: ev.lifecycle,
    reversedBy: ev.reversedBy,
    triggered: ev.triggered,
    isReversal: ev.isReversal,
    reason: ev.reason,
    rootWorkId: ev.rootWorkId,
    affectedWorkIds: ev.affectedWorkIds,
    directWorkIds: ev.directWorkIds,
    indirectWorkIds: ev.indirectWorkIds,
    openAffectedWorkIds: ev.openAffectedWorkIds,
    closedTraversedWorkIds: ev.closedTraversedWorkIds,
    recipientIds: ev.recipientIds,
    redactedRecipientIds: ev.redactedRecipientIds,
    withdrawnDecisionId: ev.withdrawnDecisionId,
    withdrawnActionCount: ev.withdrawnActionCount || 0,
    affectedNodes: ev.affectedNodes.map((n) => ({
      ...n.workItem,
      depth: n.depth,
      impact_type: n.depth === 0 ? 'Direct' : 'Indirect',
      path: n.path,
      owner: state.employeesById.get(n.workItem.owner_id) || null,
    })),
    edges: ev.edges,
    notifications: ev.notifications,
  };
}

app.get('/api/overview', (req, res) => {
  const actionCounts = {
    total: state.actions.length,
    pending: state.actions.filter((a) => a.status === 'Pending').length,
    inProgress: state.actions.filter((a) => a.status === 'In Progress').length,
    completed: state.actions.filter((a) => a.status === 'Completed').length,
    withdrawn: state.actions.filter((a) => a.status === 'Withdrawn').length,
  };

  const approvedCount = state.decisions.filter((d) => d.status === 'Approved').length;
  const decisionCounts = {
    total: state.decisions.length,
    approved: approvedCount,
    draft: state.decisions.filter((d) => d.status === 'Draft').length,
    reversals: state.decisions.filter((d) => d.decision_type === 'Reverse' || d.reverses_id).length,
    confidential: state.decisions.filter((d) => d.visibility === 'Confidential').length,
  };

  const naiveBroadcastTotal = approvedCount * state.baseDataset.employees.length;
  const sentNotifications = state.notifications.length;
  const noiseReductionPct =
    naiveBroadcastTotal > 0
      ? Number((((naiveBroadcastTotal - sentNotifications) / naiveBroadcastTotal) * 100).toFixed(1))
      : 0;

  const recentDecisions = [...state.decisions]
    .reverse()
    .slice(0, 8)
    .map((d) => {
      const ev = state.evaluations.get(d.decision_id);
      return {
        ...d,
        outcome: ev?.outcome || 'PENDING',
        affectedCount: ev ? ev.affectedWorkIds.length : 0,
        recipientCount: ev ? ev.recipientIds.length : 0,
        redactedCount: ev ? ev.redactedRecipientIds.length : 0,
      };
    });

  res.json({
    counts: {
      employees: state.baseDataset.employees.length,
      workItems: state.baseDataset.workItems.length,
      dependencies: state.baseDataset.dependencies.length,
      rules: state.baseDataset.rules.length,
      decisions: decisionCounts,
      actions: actionCounts,
      notifications: sentNotifications,
      naiveBroadcastTotal,
      noiseReductionPct,
    },
    recentDecisions,
    rules: state.baseDataset.rules,
  });
});

app.get('/api/employees', (req, res) => {
  res.json(state.baseDataset.employees);
});

app.get('/api/work-items', (req, res) => {
  res.json(state.baseDataset.workItems);
});

app.get('/api/dependencies', (req, res) => {
  res.json(state.baseDataset.dependencies);
});

app.get('/api/rules', (req, res) => {
  res.json(state.baseDataset.rules);
});

app.get('/api/decisions', (req, res) => {
  const list = state.decisions.map((d) => {
    const ev = state.evaluations.get(d.decision_id);
    return {
      ...d,
      outcome: ev?.outcome || 'PENDING',
      lifecycle: ev?.lifecycle || 'IGNORED',
      triggered: ev ? ev.triggered : false,
      affectedCount: ev ? ev.affectedWorkIds.length : 0,
      openAffectedCount: ev ? ev.openAffectedWorkIds.length : 0,
      closedTraversedCount: ev ? ev.closedTraversedWorkIds.length : 0,
      recipientCount: ev ? ev.recipientIds.length : 0,
      redactedCount: ev ? ev.redactedRecipientIds.length : 0,
      withdrawnActionCount: ev ? ev.withdrawnActionCount || 0 : 0,
    };
  });
  res.json(list);
});

app.get('/api/decisions/:id', (req, res) => {
  const ev = state.evaluations.get(req.params.id);
  if (!ev) {
    return res.status(404).json({ error: 'Decision not found' });
  }
  const decisionActions = state.actions.filter((a) => a.decision_id === req.params.id);
  res.json({
    ...summarizeEvaluation(ev),
    actions: decisionActions,
  });
});

app.post('/api/decisions/preview', (req, res) => {
  const payload = req.body;
  const previewDecision = {
    decision_id: payload.decision_id || 'PREVIEW',
    timestamp: payload.timestamp || getNowIST(),
    program_id: payload.program_id || (state.workItemsById.get(payload.root_work_id)?.program_id ?? ''),
    root_work_id: payload.root_work_id,
    decider_id: payload.decider_id || 'E001',
    decision_type: payload.decision_type || 'Reschedule',
    status: payload.status || 'Approved',
    visibility: payload.visibility || 'Internal',
    reverses_id: payload.reverses_id || '',
    decision_text: payload.decision_text || '',
  };

  const ev = evaluateDecision(previewDecision, {
    employeesById: state.employeesById,
    workItemsById: state.workItemsById,
    adjacencyMap: state.adjacencyMap,
    decisionsById: state.decisionsById,
    evaluationsById: state.evaluations,
  });

  res.json(summarizeEvaluation(ev));
});

app.post('/api/decisions', (req, res) => {
  const payload = req.body;
  if (!payload.root_work_id && !payload.reverses_id) {
    return res.status(422).json({ error: 'root_work_id or reverses_id is required' });
  }

  if (payload.root_work_id && !state.workItemsById.has(payload.root_work_id)) {
    return res.status(422).json({
      error: `Unknown root work item "${payload.root_work_id}" — decision rejected.`,
    });
  }

  const nextNum = state.decisions.length + 1;
  const decisionId = payload.decision_id || `B${String(nextNum).padStart(3, '0')}`;
  if (state.decisionsById.has(decisionId)) {
    return res.status(422).json({ error: `Duplicate decision_id "${decisionId}".` });
  }

  const refDecision = payload.reverses_id ? state.decisionsById.get(payload.reverses_id) : null;
  const rootWorkId = payload.root_work_id || refDecision?.root_work_id;
  const workItem = state.workItemsById.get(rootWorkId);

  const newDecision = {
    decision_id: decisionId,
    timestamp: payload.timestamp || getNowIST(),
    program_id: payload.program_id || workItem?.program_id || refDecision?.program_id || '',
    root_work_id: rootWorkId,
    decider_id: payload.decider_id || refDecision?.decider_id || 'E001',
    decision_type: payload.decision_type || 'Reschedule',
    status: payload.status || 'Draft',
    visibility: payload.visibility || refDecision?.visibility || 'Internal',
    reverses_id: payload.reverses_id || '',
    decision_text:
      payload.decision_text ||
      `${payload.decision_type || 'Decision'}: ${workItem?.deliverable || rootWorkId} for ${workItem?.program_id || ''}`,
  };

  state.decisions.push(newDecision);
  state.decisionsById.set(newDecision.decision_id, newDecision);

  const ev = evaluateDecision(newDecision, {
    employeesById: state.employeesById,
    workItemsById: state.workItemsById,
    adjacencyMap: state.adjacencyMap,
    decisionsById: state.decisionsById,
    evaluationsById: state.evaluations,
  });

  let withdrawnCount = 0;
  if (ev.triggered && ev.isReversal && ev.withdrawnDecisionId) {
    const priorEval = state.evaluations.get(ev.withdrawnDecisionId);
    if (priorEval) {
      priorEval.lifecycle = 'REVERSED';
      priorEval.reversedBy = newDecision.decision_id;
    }
    for (const act of state.actions) {
      if (act.decision_id === ev.withdrawnDecisionId && act.status !== 'Withdrawn') {
        act.status = 'Withdrawn';
        act.withdrawn_by = newDecision.decision_id;
        act.updated_at = newDecision.timestamp;
        withdrawnCount++;
      }
    }
    for (const notif of state.notifications) {
      if (notif.decision_id === ev.withdrawnDecisionId) {
        notif.withdrawn = true;
        notif.withdrawn_by = newDecision.decision_id;
      }
    }
  }
  ev.withdrawnActionCount = withdrawnCount;

  state.evaluations.set(newDecision.decision_id, ev);
  state.actions.push(...ev.actions);
  state.notifications.push(...ev.notifications);
  state.auditLog.push({
    ts: newDecision.timestamp,
    actor: newDecision.decider_id,
    event: ev.outcome === 'IGNORED_DRAFT' ? 'DRAFT_IGNORED' : ev.isReversal ? 'WITHDRAWN' : 'NOTIFIED',
    decision_id: newDecision.decision_id,
    recipient_id: null,
    detail: ev.reason,
  });

  res.status(201).json(summarizeEvaluation(ev));
});

app.post('/api/decisions/:id/approve', (req, res) => {
  const decision = state.decisionsById.get(req.params.id);
  if (!decision) return res.status(404).json({ error: 'Decision not found' });
  if (decision.status === 'Approved') {
    return res.status(400).json({ error: 'Decision is already Approved' });
  }

  decision.status = 'Approved';
  const ev = evaluateDecision(decision, {
    employeesById: state.employeesById,
    workItemsById: state.workItemsById,
    adjacencyMap: state.adjacencyMap,
    decisionsById: state.decisionsById,
    evaluationsById: state.evaluations,
  });

  let withdrawnCount = 0;
  if (ev.triggered && ev.isReversal && ev.withdrawnDecisionId) {
    const priorEval = state.evaluations.get(ev.withdrawnDecisionId);
    if (priorEval) {
      priorEval.lifecycle = 'REVERSED';
      priorEval.reversedBy = decision.decision_id;
    }
    for (const act of state.actions) {
      if (act.decision_id === ev.withdrawnDecisionId && act.status !== 'Withdrawn') {
        act.status = 'Withdrawn';
        act.withdrawn_by = decision.decision_id;
        act.updated_at = getNowIST();
        withdrawnCount++;
      }
    }
  }
  ev.withdrawnActionCount = withdrawnCount;

  state.evaluations.set(decision.decision_id, ev);
  state.actions.push(...ev.actions);
  state.notifications.push(...ev.notifications);

  res.json(summarizeEvaluation(ev));
});

app.post('/api/decisions/:id/reverse', (req, res) => {
  const target = state.decisionsById.get(req.params.id);
  if (!target) return res.status(404).json({ error: 'Decision not found' });
  if (target.status !== 'Approved') {
    return res.status(422).json({ error: 'Only Approved decisions can be reversed' });
  }
  const priorEval = state.evaluations.get(target.decision_id);
  if (priorEval?.reversedBy) {
    return res.status(422).json({ error: `Decision ${target.decision_id} was already reversed by ${priorEval.reversedBy}` });
  }

  const nextNum = state.decisions.length + 1;
  const revId = `B${String(nextNum).padStart(3, '0')}`;
  const workItem = state.workItemsById.get(target.root_work_id);

  const reversalDecision = {
    decision_id: revId,
    timestamp: getNowIST(),
    program_id: target.program_id,
    root_work_id: target.root_work_id,
    decider_id: req.body?.decider_id || target.decider_id,
    decision_type: 'Reverse',
    status: 'Approved',
    visibility: target.visibility,
    reverses_id: target.decision_id,
    decision_text:
      req.body?.decision_text ||
      `Reverse: ${workItem?.deliverable || target.root_work_id} for ${target.program_id}; reverse ${target.decision_id} and withdraw prior instructions.`,
  };

  state.decisions.push(reversalDecision);
  state.decisionsById.set(revId, reversalDecision);

  const ev = evaluateDecision(reversalDecision, {
    employeesById: state.employeesById,
    workItemsById: state.workItemsById,
    adjacencyMap: state.adjacencyMap,
    decisionsById: state.decisionsById,
    evaluationsById: state.evaluations,
  });

  let withdrawnCount = 0;
  if (priorEval) {
    priorEval.lifecycle = 'REVERSED';
    priorEval.reversedBy = revId;
  }
  for (const act of state.actions) {
    if (act.decision_id === target.decision_id && act.status !== 'Withdrawn') {
      act.status = 'Withdrawn';
      act.withdrawn_by = revId;
      act.updated_at = reversalDecision.timestamp;
      withdrawnCount++;
    }
  }
  for (const notif of state.notifications) {
    if (notif.decision_id === target.decision_id) {
      notif.withdrawn = true;
      notif.withdrawn_by = revId;
    }
  }
  ev.withdrawnActionCount = withdrawnCount;

  state.evaluations.set(revId, ev);
  state.actions.push(...ev.actions);
  state.notifications.push(...ev.notifications);
  state.auditLog.push({
    ts: reversalDecision.timestamp,
    actor: reversalDecision.decider_id,
    event: 'WITHDRAWN',
    decision_id: revId,
    recipient_id: null,
    detail: `Reversed ${target.decision_id}; withdrew ${withdrawnCount} actions`,
  });

  res.status(201).json(summarizeEvaluation(ev));
});

app.get('/api/actions', (req, res) => {
  const { owner_id, status, decision_id } = req.query;
  let items = state.actions;
  if (owner_id) items = items.filter((a) => a.owner_id === owner_id);
  if (status) items = items.filter((a) => a.status === status);
  if (decision_id) items = items.filter((a) => a.decision_id === decision_id);
  res.json([...items].reverse());
});

app.patch('/api/actions/:id', (req, res) => {
  const action = state.actions.find((a) => a.action_id === req.params.id);
  if (!action) return res.status(404).json({ error: 'Action not found' });

  if (action.status === 'Withdrawn') {
    return res.status(400).json({ error: 'Cannot modify a Withdrawn action' });
  }

  const { status, comment, author_id } = req.body;
  if (status && ['Pending', 'Acknowledged', 'In Progress', 'Completed'].includes(status)) {
    action.status = status;
  }
  if (comment && comment.trim()) {
    action.comments.push({
      author_id: author_id || action.owner_id,
      text: comment.trim(),
      timestamp: getNowIST(),
    });
  }
  action.updated_at = getNowIST();
  res.json(action);
});

app.get('/api/notifications', (req, res) => {
  const { recipient_id } = req.query;
  let items = state.notifications;
  if (recipient_id) items = items.filter((n) => n.recipient_id === recipient_id);
  res.json([...items].reverse());
});

app.patch('/api/notifications/:id/ack', (req, res) => {
  const notif = state.notifications.find((n) => n.notification_id === req.params.id);
  if (!notif) return res.status(404).json({ error: 'Notification not found' });
  notif.acknowledged = true;
  notif.acknowledged_at = getNowIST();
  state.auditLog.push({
    ts: notif.acknowledged_at,
    actor: notif.recipient_id,
    event: 'ACKNOWLEDGED',
    decision_id: notif.decision_id,
    recipient_id: notif.recipient_id,
    detail: `Acknowledged ${notif.notification_id}`,
  });
  res.json(notif);
});

app.get('/api/log', (req, res) => {
  res.json([...state.auditLog].reverse().slice(0, 200));
});

app.get('/api/export/results', (req, res) => {
  const rows = state.decisions.map((d) => {
    const ev = state.evaluations.get(d.decision_id);
    return [
      d.decision_id,
      ev?.outcome || 'IGNORED_DRAFT',
      (ev?.affectedWorkIds || []).join(';'),
      (ev?.recipientIds || []).join(';'),
      (ev?.redactedRecipientIds || []).join(';'),
      d.reverses_id || '',
    ].join(',');
  });
  const csv = [
    'decision_id,outcome,affected_work_ids,recipient_ids,redacted_for,reverses_id',
    ...rows,
  ].join('\n');
  res.setHeader('Content-Type', 'text/csv');
  res.send(csv);
});

app.post('/api/jury/evaluate', (req, res) => {
  const { format, payload, includeBaseline = true } = req.body;
  let unseenDecisions = [];

  try {
    if (format === 'csv' && typeof payload === 'string') {
      unseenDecisions = parseCSV(payload);
    } else if (Array.isArray(payload)) {
      unseenDecisions = payload;
    } else {
      return res.status(400).json({ error: 'Provide either format:"csv" with CSV string or an array of decisions.' });
    }
  } catch (err) {
    return res.status(400).json({ error: `Failed to parse input: ${err.message}` });
  }

  const combined = includeBaseline
    ? [...state.baseDataset.decisions, ...unseenDecisions]
    : unseenDecisions;

  const sim = runSequentialSimulation(combined, state.baseDataset);
  const unseenIds = new Set(unseenDecisions.map((d) => d.decision_id));

  const results = sim.evaluations
    .filter((ev) => unseenIds.has(ev.decision.decision_id))
    .map((ev) => ({
      decision_id: ev.decision.decision_id,
      outcome: ev.outcome,
      status: ev.decision.status,
      decision_type: ev.decision.decision_type,
      visibility: ev.decision.visibility,
      root_work_id: ev.rootWorkId,
      reverses_id: ev.decision.reverses_id || null,
      triggered: ev.triggered,
      affected_work_ids: ev.affectedWorkIds,
      direct_work_ids: ev.directWorkIds,
      indirect_work_ids: ev.indirectWorkIds,
      open_affected_work_ids: ev.openAffectedWorkIds,
      closed_traversed_work_ids: ev.closedTraversedWorkIds,
      recipient_ids: ev.recipientIds,
      redacted_for: ev.redactedRecipientIds,
      redacted_recipient_ids: ev.redactedRecipientIds,
      withdrawn_action_count: ev.withdrawnActionCount || 0,
      notifications: ev.notifications.map((n) => ({
        recipient_id: n.recipient_id,
        clearance: n.recipient_clearance,
        redacted: n.redacted,
        work_ids: n.work_ids,
        title: n.title,
        body: n.body,
        why_receiving: n.why_receiving,
      })),
    }));

  res.json({
    evaluatedCount: results.length,
    results,
  });
});

app.post('/api/reset', (req, res) => {
  initializeState();
  res.json({ ok: true, message: 'State reset to official 60-decision baseline dataset.' });
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`RIPPLE Effect API running on http://localhost:${PORT}`);
});
