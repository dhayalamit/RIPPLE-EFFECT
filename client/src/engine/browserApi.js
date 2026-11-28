import employeesCsv from '../data/employees.csv?raw';
import workItemsCsv from '../data/work_items.csv?raw';
import dependenciesCsv from '../data/dependencies.csv?raw';
import decisionsCsv from '../data/decisions.csv?raw';
import rulesCsv from '../data/rules.csv?raw';

function parseCSV(csvText) {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((line) => line.trim().length > 0);
  if (lines.length === 0) return [];

  const splitLine = (line) => {
    const result = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        result.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    result.push(current.trim());
    return result;
  };

  const headers = splitLine(lines[0]);
  return lines.slice(1).map((line) => {
    const values = splitLine(line);
    const row = {};
    headers.forEach((h, idx) => {
      row[h] = values[idx] !== undefined ? values[idx] : '';
    });
    return row;
  });
}

function buildAdjacencyMap(dependencies) {
  const adj = new Map();
  for (const dep of dependencies) {
    if (!adj.has(dep.prerequisite_work_id)) adj.set(dep.prerequisite_work_id, []);
    adj.get(dep.prerequisite_work_id).push({
      target: dep.dependent_work_id,
      relationship: dep.relationship || 'requires',
    });
  }
  return adj;
}

function traverseAffectedWork(rootWorkId, workItemsById, adjacencyMap) {
  if (!rootWorkId || !workItemsById.has(rootWorkId)) {
    return { affectedNodes: [], edges: [], directIds: [], indirectIds: [], openIds: [], closedIds: [] };
  }
  const visited = new Map();
  const queue = [{ id: rootWorkId, depth: 0, path: [rootWorkId] }];
  visited.set(rootWorkId, { workItem: workItemsById.get(rootWorkId), depth: 0, path: [rootWorkId] });
  const edges = [];

  while (queue.length > 0) {
    const current = queue.shift();
    for (const edge of adjacencyMap.get(current.id) || []) {
      const targetId = edge.target;
      if (!workItemsById.has(targetId)) continue;
      edges.push({ source: current.id, target: targetId, relationship: edge.relationship });
      if (!visited.has(targetId)) {
        const nextPath = [...current.path, targetId];
        visited.set(targetId, { workItem: workItemsById.get(targetId), depth: current.depth + 1, path: nextPath });
        queue.push({ id: targetId, depth: current.depth + 1, path: nextPath });
      }
    }
  }

  const affectedNodes = Array.from(visited.values());
  return {
    affectedNodes,
    edges,
    directIds: affectedNodes.filter((n) => n.depth === 0).map((n) => n.workItem.work_id),
    indirectIds: affectedNodes.filter((n) => n.depth > 0).map((n) => n.workItem.work_id),
    openIds: affectedNodes.filter((n) => n.workItem.status === 'Open').map((n) => n.workItem.work_id),
    closedIds: affectedNodes.filter((n) => n.workItem.status !== 'Open').map((n) => n.workItem.work_id),
  };
}

function formatNotificationForEmployee(decision, employee, ownedOpenNodes, isReversal = false) {
  const isConfidential = decision.visibility === 'Confidential';
  const redacted = isConfidential && employee.clearance !== 'Confidential';
  const workSummary = ownedOpenNodes
    .map((n) => `${n.workItem.work_id} (${n.workItem.deliverable}, ${n.workItem.program_id}, due ${n.workItem.due_date})`)
    .join('; ');
  const actionVerb = isReversal
    ? `Withdraw prior instructions from ${decision.reverses_id} and review impact on`
    : `Review ${decision.decision_type.toLowerCase()} impact on`;

  if (redacted) {
    return {
      redacted: true,
      title: isReversal
        ? `[Confidential Reversal] Action Review Required (${decision.decision_id})`
        : `[Confidential] Action Required: ${decision.decision_type} (${decision.decision_id})`,
      body: isReversal
        ? `A confidential reversal (${decision.decision_id}) has superseded an earlier decision. ${actionVerb}: ${workSummary}. Underlying confidential details are redacted for Internal clearance.`
        : `A confidential decision (${decision.decision_id}) affects your open deliverable(s). Safe action context: ${actionVerb} ${workSummary}. Underlying confidential details are redacted for Internal clearance.`,
      visibleDecisionText: '[REDACTED — Confidential clearance required]',
    };
  }

  return {
    redacted: false,
    title: isReversal
      ? `[Reversal] ${decision.decision_id} reverses ${decision.reverses_id}`
      : `[${decision.visibility}] ${decision.decision_type} (${decision.decision_id})`,
    body: `${decision.decision_text} — ${actionVerb}: ${workSummary}.`,
    visibleDecisionText: decision.decision_text,
  };
}

function evaluateDecision(decision, context) {
  const { employeesById, workItemsById, adjacencyMap, decisionsById } = context;
  if (decision.status !== 'Approved') {
    return {
      decision,
      triggered: false,
      isReversal: false,
      reason: `R1: Decision status is "${decision.status}". Only Approved decisions trigger operational actions.`,
      rootWorkId: decision.root_work_id,
      affectedWorkIds: [],
      directWorkIds: [],
      indirectWorkIds: [],
      openAffectedWorkIds: [],
      closedTraversedWorkIds: [],
      recipientIds: [],
      redactedRecipientIds: [],
      affectedNodes: [],
      edges: [],
      notifications: [],
      actions: [],
      withdrawnDecisionId: null,
    };
  }

  const isReversal = decision.decision_type === 'Reverse' || Boolean(decision.reverses_id);
  const referencedDecision = isReversal && decision.reverses_id ? decisionsById.get(decision.reverses_id) : null;
  const effectiveRootId = referencedDecision ? referencedDecision.root_work_id : decision.root_work_id;
  const traversal = traverseAffectedWork(effectiveRootId, workItemsById, adjacencyMap);

  const openNodesByOwner = new Map();
  for (const node of traversal.affectedNodes) {
    if (node.workItem.status !== 'Open') continue;
    const ownerId = node.workItem.owner_id;
    if (!openNodesByOwner.has(ownerId)) openNodesByOwner.set(ownerId, []);
    openNodesByOwner.get(ownerId).push(node);
  }

  const recipientIds = Array.from(openNodesByOwner.keys()).sort();
  const redactedRecipientIds = [];
  const notifications = [];
  const actions = [];

  for (const ownerId of recipientIds) {
    const employee = employeesById.get(ownerId) || { employee_id: ownerId, team: 'Unknown', role: 'Unknown', clearance: 'Internal' };
    const ownedOpenNodes = openNodesByOwner.get(ownerId);
    const msg = formatNotificationForEmployee(decision, employee, ownedOpenNodes, isReversal);
    if (msg.redacted) redactedRecipientIds.push(ownerId);

    notifications.push({
      notification_id: `N-${decision.decision_id}-${ownerId}`,
      decision_id: decision.decision_id,
      recipient_id: ownerId,
      recipient_team: employee.team,
      recipient_role: employee.role,
      recipient_clearance: employee.clearance,
      redacted: msg.redacted,
      is_reversal: isReversal,
      reverses_id: decision.reverses_id || null,
      title: msg.title,
      body: msg.body,
      visible_decision_text: msg.visibleDecisionText,
      work_ids: ownedOpenNodes.map((n) => n.workItem.work_id),
      acknowledged: false,
      acknowledged_at: null,
      timestamp: decision.timestamp,
    });

    for (const node of ownedOpenNodes) {
      actions.push({
        action_id: `A-${decision.decision_id}-${node.workItem.work_id}`,
        decision_id: decision.decision_id,
        work_id: node.workItem.work_id,
        program_id: node.workItem.program_id,
        deliverable: node.workItem.deliverable,
        owner_id: ownerId,
        team: node.workItem.team,
        due_date: node.workItem.due_date,
        impact_type: node.depth === 0 ? 'Direct' : 'Indirect',
        depth: node.depth,
        path: node.path,
        action_type: isReversal ? 'Review Reversal' : decision.decision_type,
        status: 'Pending',
        redacted: msg.redacted,
        instruction: msg.body,
        comments: [],
        created_at: decision.timestamp,
        updated_at: decision.timestamp,
        withdrawn_by: null,
      });
    }
  }

  return {
    decision,
    triggered: true,
    isReversal,
    reason: isReversal ? `R5: Reversal of ${decision.reverses_id || 'prior decision'} using same affected scope.` : 'R1-R4: Approved decision propagated through dependency graph.',
    rootWorkId: effectiveRootId,
    affectedWorkIds: traversal.affectedNodes.map((n) => n.workItem.work_id),
    directWorkIds: traversal.directIds,
    indirectWorkIds: traversal.indirectIds,
    openAffectedWorkIds: traversal.openIds,
    closedTraversedWorkIds: traversal.closedIds,
    recipientIds,
    redactedRecipientIds,
    affectedNodes: traversal.affectedNodes,
    edges: traversal.edges,
    notifications,
    actions,
    withdrawnDecisionId: isReversal ? decision.reverses_id || null : null,
  };
}

function runSequentialSimulation(decisions, baseDataset) {
  const employeesById = new Map(baseDataset.employees.map((e) => [e.employee_id, e]));
  const workItemsById = new Map(baseDataset.workItems.map((w) => [w.work_id, w]));
  const adjacencyMap = buildAdjacencyMap(baseDataset.dependencies);
  const decisionsById = new Map();
  const allActions = [];
  const allNotifications = [];
  const evaluations = [];

  for (const decision of decisions) {
    decisionsById.set(decision.decision_id, decision);
    const result = evaluateDecision(decision, { employeesById, workItemsById, adjacencyMap, decisionsById });
    let withdrawnCount = 0;
    if (result.triggered && result.isReversal && result.withdrawnDecisionId) {
      for (const act of allActions) {
        if (act.decision_id === result.withdrawnDecisionId && act.status !== 'Withdrawn') {
          act.status = 'Withdrawn';
          act.withdrawn_by = decision.decision_id;
          act.updated_at = decision.timestamp;
          withdrawnCount++;
        }
      }
    }
    result.withdrawnActionCount = withdrawnCount;
    allActions.push(...result.actions);
    allNotifications.push(...result.notifications);
    evaluations.push(result);
  }

  return { evaluations, actions: allActions, notifications: allNotifications, employeesById, workItemsById, adjacencyMap, decisionsById };
}

function getNowIST() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}

let state = null;
function initializeState() {
  const baseDataset = {
    employees: parseCSV(employeesCsv),
    workItems: parseCSV(workItemsCsv),
    dependencies: parseCSV(dependenciesCsv),
    decisions: parseCSV(decisionsCsv),
    rules: parseCSV(rulesCsv),
  };
  const sim = runSequentialSimulation(baseDataset.decisions, baseDataset);
  state = {
    baseDataset,
    decisions: [...baseDataset.decisions],
    evaluations: new Map(sim.evaluations.map((e) => [e.decision.decision_id, e])),
    actions: sim.actions,
    notifications: sim.notifications,
    employeesById: sim.employeesById,
    workItemsById: sim.workItemsById,
    adjacencyMap: sim.adjacencyMap,
    decisionsById: sim.decisionsById,
  };
}
initializeState();

function summarizeEvaluation(ev) {
  return {
    decision: ev.decision,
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

export const browserApi = {
  async getOverview() {
    const actionCounts = {
      total: state.actions.length,
      pending: state.actions.filter((a) => a.status === 'Pending').length,
      inProgress: state.actions.filter((a) => a.status === 'In Progress').length,
      completed: state.actions.filter((a) => a.status === 'Completed').length,
      withdrawn: state.actions.filter((a) => a.status === 'Withdrawn').length,
    };
    const decisionCounts = {
      total: state.decisions.length,
      approved: state.decisions.filter((d) => d.status === 'Approved').length,
      draft: state.decisions.filter((d) => d.status === 'Draft').length,
      reversals: state.decisions.filter((d) => d.decision_type === 'Reverse' || d.reverses_id).length,
      confidential: state.decisions.filter((d) => d.visibility === 'Confidential').length,
    };
    const recentDecisions = [...state.decisions].reverse().slice(0, 8).map((d) => {
      const ev = state.evaluations.get(d.decision_id);
      return {
        ...d,
        affectedCount: ev ? ev.affectedWorkIds.length : 0,
        recipientCount: ev ? ev.recipientIds.length : 0,
        redactedCount: ev ? ev.redactedRecipientIds.length : 0,
      };
    });
    return {
      counts: {
        employees: state.baseDataset.employees.length,
        workItems: state.baseDataset.workItems.length,
        dependencies: state.baseDataset.dependencies.length,
        rules: state.baseDataset.rules.length,
        decisions: decisionCounts,
        actions: actionCounts,
        notifications: state.notifications.length,
      },
      recentDecisions,
      rules: state.baseDataset.rules,
    };
  },
  async getEmployees() { return state.baseDataset.employees; },
  async getWorkItems() { return state.baseDataset.workItems; },
  async getDependencies() { return state.baseDataset.dependencies; },
  async getRules() { return state.baseDataset.rules; },
  async getDecisions() {
    return state.decisions.map((d) => {
      const ev = state.evaluations.get(d.decision_id);
      return {
        ...d,
        triggered: ev ? ev.triggered : false,
        affectedCount: ev ? ev.affectedWorkIds.length : 0,
        openAffectedCount: ev ? ev.openAffectedWorkIds.length : 0,
        closedTraversedCount: ev ? ev.closedTraversedWorkIds.length : 0,
        recipientCount: ev ? ev.recipientIds.length : 0,
        redactedCount: ev ? ev.redactedRecipientIds.length : 0,
        withdrawnActionCount: ev ? ev.withdrawnActionCount || 0 : 0,
      };
    });
  },
  async getDecisionDetail(id) {
    const ev = state.evaluations.get(id);
    if (!ev) throw new Error('Decision not found');
    return { ...summarizeEvaluation(ev), actions: state.actions.filter((a) => a.decision_id === id) };
  },
  async previewDecision(payload) {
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
    return summarizeEvaluation(evaluateDecision(previewDecision, state));
  },
  async createDecision(payload) {
    const nextNum = state.decisions.length + 1;
    const decisionId = payload.decision_id || `B${String(nextNum).padStart(3, '0')}`;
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
      decision_text: payload.decision_text || `${payload.decision_type}: ${workItem?.deliverable || rootWorkId}`,
    };
    state.decisions.push(newDecision);
    state.decisionsById.set(decisionId, newDecision);
    const ev = evaluateDecision(newDecision, state);
    let withdrawnCount = 0;
    if (ev.triggered && ev.isReversal && ev.withdrawnDecisionId) {
      for (const act of state.actions) {
        if (act.decision_id === ev.withdrawnDecisionId && act.status !== 'Withdrawn') {
          act.status = 'Withdrawn';
          act.withdrawn_by = decisionId;
          act.updated_at = newDecision.timestamp;
          withdrawnCount++;
        }
      }
    }
    ev.withdrawnActionCount = withdrawnCount;
    state.evaluations.set(decisionId, ev);
    state.actions.push(...ev.actions);
    state.notifications.push(...ev.notifications);
    return summarizeEvaluation(ev);
  },
  async approveDecision(id) {
    const decision = state.decisionsById.get(id);
    if (!decision) throw new Error('Decision not found');
    decision.status = 'Approved';
    const ev = evaluateDecision(decision, state);
    ev.withdrawnActionCount = 0;
    state.evaluations.set(id, ev);
    state.actions.push(...ev.actions);
    state.notifications.push(...ev.notifications);
    return summarizeEvaluation(ev);
  },
  async reverseDecision(id, body = {}) {
    const target = state.decisionsById.get(id);
    if (!target) throw new Error('Decision not found');
    const revId = `B${String(state.decisions.length + 1).padStart(3, '0')}`;
    const workItem = state.workItemsById.get(target.root_work_id);
    const reversalDecision = {
      decision_id: revId,
      timestamp: getNowIST(),
      program_id: target.program_id,
      root_work_id: target.root_work_id,
      decider_id: body.decider_id || target.decider_id,
      decision_type: 'Reverse',
      status: 'Approved',
      visibility: target.visibility,
      reverses_id: target.decision_id,
      decision_text: body.decision_text || `Reverse: ${workItem?.deliverable || target.root_work_id} for ${target.program_id}; reverse ${target.decision_id} and withdraw prior instructions.`,
    };
    state.decisions.push(reversalDecision);
    state.decisionsById.set(revId, reversalDecision);
    const ev = evaluateDecision(reversalDecision, state);
    let withdrawnCount = 0;
    for (const act of state.actions) {
      if (act.decision_id === target.decision_id && act.status !== 'Withdrawn') {
        act.status = 'Withdrawn';
        act.withdrawn_by = revId;
        act.updated_at = reversalDecision.timestamp;
        withdrawnCount++;
      }
    }
    ev.withdrawnActionCount = withdrawnCount;
    state.evaluations.set(revId, ev);
    state.actions.push(...ev.actions);
    state.notifications.push(...ev.notifications);
    return summarizeEvaluation(ev);
  },
  async getActions(params = {}) {
    let items = state.actions;
    if (params.owner_id) items = items.filter((a) => a.owner_id === params.owner_id);
    if (params.status) items = items.filter((a) => a.status === params.status);
    if (params.decision_id) items = items.filter((a) => a.decision_id === params.decision_id);
    return [...items].reverse();
  },
  async updateAction(id, body) {
    const action = state.actions.find((a) => a.action_id === id);
    if (!action) throw new Error('Action not found');
    if (body.status) action.status = body.status;
    if (body.comment?.trim()) {
      action.comments.push({ author_id: body.author_id || action.owner_id, text: body.comment.trim(), timestamp: getNowIST() });
    }
    action.updated_at = getNowIST();
    return action;
  },
  async getNotifications(params = {}) {
    let items = state.notifications;
    if (params.recipient_id) items = items.filter((n) => n.recipient_id === params.recipient_id);
    return [...items].reverse();
  },
  async ackNotification(id) {
    const notif = state.notifications.find((n) => n.notification_id === id);
    if (!notif) throw new Error('Notification not found');
    notif.acknowledged = true;
    notif.acknowledged_at = getNowIST();
    return notif;
  },
  async evaluateJury({ format, payload, includeBaseline = true }) {
    const unseen = format === 'csv' ? parseCSV(payload) : payload;
    const combined = includeBaseline ? [...state.baseDataset.decisions, ...unseen] : unseen;
    const sim = runSequentialSimulation(combined, state.baseDataset);
    const unseenIds = new Set(unseen.map((d) => d.decision_id));
    const results = sim.evaluations
      .filter((ev) => unseenIds.has(ev.decision.decision_id))
      .map((ev) => ({
        decision_id: ev.decision.decision_id,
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
        redacted_recipient_ids: ev.redactedRecipientIds,
        withdrawn_action_count: ev.withdrawnActionCount || 0,
        notifications: ev.notifications.map((n) => ({
          recipient_id: n.recipient_id,
          clearance: n.recipient_clearance,
          redacted: n.redacted,
          work_ids: n.work_ids,
          title: n.title,
          body: n.body,
        })),
      }));
    return { evaluatedCount: results.length, results };
  },
  async resetBaseline() {
    initializeState();
    return { ok: true };
  },
};
