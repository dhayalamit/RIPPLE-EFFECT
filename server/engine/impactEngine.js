/**
 * INNOVEDAM 2026 | PS-02: The Ripple Effect
 * Deterministic Impact Propagation, Governance, Redaction & Reversal Engine
 *
 * Implements Rules R1 - R5:
 *  R1: Only approved decisions trigger actions.
 *  R2: Follow prerequisite to dependent transitively; include root.
 *  R3: Notify distinct owners of open affected work; traverse closed work but do not notify its owner for that item.
 *  R4: Confidential decisions are redacted for Internal clearance; provide safe action context.
 *  R5: Reversals withdraw/review actions of referenced decision using same affected scope.
 */

export function buildAdjacencyMap(dependencies) {
  const adj = new Map();
  for (const dep of dependencies) {
    if (!adj.has(dep.prerequisite_work_id)) {
      adj.set(dep.prerequisite_work_id, []);
    }
    adj.get(dep.prerequisite_work_id).push({
      target: dep.dependent_work_id,
      relationship: dep.relationship || 'requires',
    });
  }
  for (const [, list] of adj) {
    list.sort((a, b) => a.target.localeCompare(b.target));
  }
  return adj;
}

/**
 * R2 & R3 Graph Traversal (BFS from root_work_id).
 * Visited set guarantees termination even if cycles exist.
 */
export function traverseAffectedWork(rootWorkId, workItemsById, adjacencyMap) {
  if (!rootWorkId || !workItemsById.has(rootWorkId)) {
    return {
      affectedNodes: [],
      edges: [],
      directIds: [],
      indirectIds: [],
      openIds: [],
      closedIds: [],
    };
  }

  const visited = new Map();
  const queue = [{ id: rootWorkId, depth: 0, path: [rootWorkId] }];
  visited.set(rootWorkId, {
    workItem: workItemsById.get(rootWorkId),
    depth: 0,
    path: [rootWorkId],
  });

  const edges = [];

  while (queue.length > 0) {
    const current = queue.shift();
    const neighbors = adjacencyMap.get(current.id) || [];

    for (const edge of neighbors) {
      const targetId = edge.target;
      if (!workItemsById.has(targetId)) continue;

      edges.push({
        source: current.id,
        target: targetId,
        relationship: edge.relationship,
      });

      if (!visited.has(targetId)) {
        const nextPath = [...current.path, targetId];
        visited.set(targetId, {
          workItem: workItemsById.get(targetId),
          depth: current.depth + 1,
          path: nextPath,
        });
        queue.push({
          id: targetId,
          depth: current.depth + 1,
          path: nextPath,
        });
      }
    }
  }

  const affectedNodes = Array.from(visited.values()).sort((a, b) =>
    a.workItem.work_id.localeCompare(b.workItem.work_id)
  );
  const directIds = affectedNodes
    .filter((n) => n.depth === 0)
    .map((n) => n.workItem.work_id);
  const indirectIds = affectedNodes
    .filter((n) => n.depth > 0)
    .map((n) => n.workItem.work_id);
  const openIds = affectedNodes
    .filter((n) => n.workItem.status === 'Open')
    .map((n) => n.workItem.work_id);
  const closedIds = affectedNodes
    .filter((n) => n.workItem.status !== 'Open')
    .map((n) => n.workItem.work_id);

  return {
    affectedNodes,
    edges,
    directIds,
    indirectIds,
    openIds,
    closedIds,
  };
}

export function buildWhyReceiving(ownedOpenNodes, rootWorkId) {
  return ownedOpenNodes
    .map((n) => {
      if (n.depth === 0 || n.path.length <= 1) {
        return `Your item ${n.workItem.work_id} (${n.workItem.deliverable}) is the direct root of this decision.`;
      }
      const chain = [...n.path].reverse();
      const steps = [];
      for (let i = 0; i < chain.length - 1; i++) {
        steps.push(`${chain[i]} depends on ${chain[i + 1]}`);
      }
      return `Your item ${steps.join(', which ')} (changed item ${rootWorkId}).`;
    })
    .join(' ');
}

const SAFE_ACTION_WORDING = {
  Reschedule: 'Update your dates and dependent commitments for this item.',
  Suspend: 'Pause work and hold external commitments for this item.',
  Cancel: 'Stop work; release resources and notify your own downstream contacts.',
  'Scope change': 'Review the revised scope and update your deliverable plan.',
  'Budget revision': 'Review allocated resources for this item (no figures shown if redacted).',
  Reverse: 'Withdraw the earlier instruction and restore your previous plan.',
};

/**
 * R4: Redact confidential decision details for Internal clearance employees
 * while providing safe, actionable context.
 */
export function formatNotificationForEmployee(decision, employee, ownedOpenNodes, isReversal = false) {
  const isConfidential = decision.visibility === 'Confidential';
  const isInternalClearance = employee.clearance !== 'Confidential';
  const redacted = isConfidential && isInternalClearance;

  const workSummary = ownedOpenNodes
    .map((n) => `${n.workItem.work_id} (${n.workItem.deliverable}, ${n.workItem.program_id}, due ${n.workItem.due_date})`)
    .join('; ');

  const safeWording =
    SAFE_ACTION_WORDING[decision.decision_type] ||
    'Review your deliverable timeline and adjust dependent handoffs.';

  if (redacted) {
    return {
      redacted: true,
      title: isReversal
        ? `[Confidential Reversal] Action Review Required (${decision.decision_id})`
        : `[Confidential] Action Required (${decision.decision_id})`,
      body: isReversal
        ? `Decision ${decision.reverses_id} has been reversed. Withdraw the earlier instruction for: ${workSummary}. Details are restricted.`
        : `A confidential decision approved on ${(decision.timestamp || '').slice(0, 10)} affects your work: ${workSummary}. ${safeWording} Details are restricted.`,
      visibleDecisionText: '[REDACTED — Confidential clearance required]',
    };
  }

  return {
    redacted: false,
    title: isReversal
      ? `[Reversal] ${decision.decision_id} reverses ${decision.reverses_id}`
      : `[${decision.visibility}] ${decision.decision_type} (${decision.decision_id})`,
    body: isReversal
      ? `Decision ${decision.reverses_id} has been reversed by ${decision.decision_id}: "${decision.decision_text}". Withdraw the earlier instruction for: ${workSummary}.`
      : `Decision ${decision.decision_id} (${decision.decision_type}) affects your work: ${workSummary}. Instruction: "${decision.decision_text}". Please acknowledge.`,
    visibleDecisionText: decision.decision_text,
  };
}

/**
 * Evaluate a single decision against the current dataset & prior stored evaluations.
 */
export function evaluateDecision(decision, context) {
  const { employeesById, workItemsById, adjacencyMap, evaluationsById } = context;

  // R1: Only approved decisions trigger actions.
  if (decision.status !== 'Approved') {
    return {
      decision,
      outcome: 'IGNORED_DRAFT',
      lifecycle: 'IGNORED',
      reversedBy: null,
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

  // R5: Reversal branch — must reference a prior NOTIFIED, non-reversed decision and reuse its scope
  const isReversal = decision.decision_type === 'Reverse' || Boolean(decision.reverses_id);
  if (isReversal) {
    const prior = decision.reverses_id ? evaluationsById?.get(decision.reverses_id) : null;
    if (!prior || prior.outcome !== 'NOTIFIED' || prior.reversedBy) {
      const reason = !prior
        ? `R5 No-op: Referenced decision "${decision.reverses_id || ''}" not found.`
        : prior.outcome !== 'NOTIFIED'
          ? `R5 No-op: Referenced decision "${decision.reverses_id}" was not NOTIFIED (${prior.outcome}).`
          : `R5 No-op: Referenced decision "${decision.reverses_id}" was already reversed by ${prior.reversedBy}.`;

      return {
        decision,
        outcome: 'NOOP_INVALID_REVERSAL',
        lifecycle: 'IGNORED',
        reversedBy: null,
        triggered: false,
        isReversal: true,
        reason,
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

    // Reuse exact same affected scope & recipient set without recomputing
    const openNodesByOwner = new Map();
    for (const node of prior.affectedNodes) {
      if (node.workItem.status !== 'Open') continue;
      const ownerId = node.workItem.owner_id;
      if (!openNodesByOwner.has(ownerId)) openNodesByOwner.set(ownerId, []);
      openNodesByOwner.get(ownerId).push(node);
    }

    const redactedRecipientIds = [];
    const notifications = [];
    const actions = [];

    for (const ownerId of prior.recipientIds) {
      const employee = employeesById.get(ownerId) || {
        employee_id: ownerId,
        team: 'Unknown',
        role: 'Unknown',
        clearance: 'Internal',
      };
      const ownedOpenNodes = openNodesByOwner.get(ownerId) || [];
      const msg = formatNotificationForEmployee(decision, employee, ownedOpenNodes, true);
      if (msg.redacted) redactedRecipientIds.push(ownerId);

      notifications.push({
        notification_id: `N-${decision.decision_id}-${ownerId}`,
        decision_id: decision.decision_id,
        recipient_id: ownerId,
        recipient_team: employee.team,
        recipient_role: employee.role,
        recipient_clearance: employee.clearance,
        manager_id: employee.manager_id || null,
        kind: 'WITHDRAW',
        redacted: msg.redacted,
        is_reversal: true,
        reverses_id: decision.reverses_id,
        title: msg.title,
        body: msg.body,
        why_receiving: `Reversal of ${decision.reverses_id} affects your previously notified item(s): ${ownedOpenNodes.map((n) => n.workItem.work_id).join(', ')}.`,
        visible_decision_text: msg.visibleDecisionText,
        work_ids: ownedOpenNodes.map((n) => n.workItem.work_id),
        acknowledged: false,
        acknowledged_at: null,
        due_by: ownedOpenNodes[0]?.workItem?.due_date || null,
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
          action_type: 'Review Reversal',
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
      outcome: 'WITHDRAWN_PRIOR',
      lifecycle: 'ACTIVE',
      reversedBy: null,
      triggered: true,
      isReversal: true,
      reason: `R5: Reversal of ${decision.reverses_id} using same affected scope (${prior.affectedWorkIds.length} items, ${prior.recipientIds.length} recipients).`,
      rootWorkId: prior.rootWorkId,
      affectedWorkIds: [...prior.affectedWorkIds],
      directWorkIds: [...prior.directWorkIds],
      indirectWorkIds: [...prior.indirectWorkIds],
      openAffectedWorkIds: [...prior.openAffectedWorkIds],
      closedTraversedWorkIds: [...prior.closedTraversedWorkIds],
      recipientIds: [...prior.recipientIds],
      redactedRecipientIds: redactedRecipientIds.sort(),
      affectedNodes: prior.affectedNodes,
      edges: prior.edges,
      notifications,
      actions,
      withdrawnDecisionId: decision.reverses_id,
    };
  }

  // Validate root_work_id
  if (!decision.root_work_id || !workItemsById.has(decision.root_work_id)) {
    return {
      decision,
      outcome: 'ERROR_UNKNOWN_ROOT',
      lifecycle: 'IGNORED',
      reversedBy: null,
      triggered: false,
      isReversal: false,
      reason: `Unknown root work item "${decision.root_work_id || ''}" — decision rejected.`,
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

  // R2 & R3: Traverse prerequisite -> dependent transitively, including root
  const traversal = traverseAffectedWork(decision.root_work_id, workItemsById, adjacencyMap);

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
    const employee = employeesById.get(ownerId) || {
      employee_id: ownerId,
      team: 'Unknown',
      role: 'Unknown',
      clearance: 'Internal',
    };
    const ownedOpenNodes = openNodesByOwner.get(ownerId);
    const msg = formatNotificationForEmployee(decision, employee, ownedOpenNodes, false);
    if (msg.redacted) redactedRecipientIds.push(ownerId);

    const earliestDue = ownedOpenNodes
      .map((n) => n.workItem.due_date)
      .filter(Boolean)
      .sort()[0] || null;

    notifications.push({
      notification_id: `N-${decision.decision_id}-${ownerId}`,
      decision_id: decision.decision_id,
      recipient_id: ownerId,
      recipient_team: employee.team,
      recipient_role: employee.role,
      recipient_clearance: employee.clearance,
      manager_id: employee.manager_id || null,
      kind: 'ACTION',
      redacted: msg.redacted,
      is_reversal: false,
      reverses_id: null,
      title: msg.title,
      body: msg.body,
      why_receiving: buildWhyReceiving(ownedOpenNodes, decision.root_work_id),
      visible_decision_text: msg.visibleDecisionText,
      work_ids: ownedOpenNodes.map((n) => n.workItem.work_id),
      acknowledged: false,
      acknowledged_at: null,
      due_by: earliestDue,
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
        action_type: decision.decision_type,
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
    outcome: 'NOTIFIED',
    lifecycle: 'ACTIVE',
    reversedBy: null,
    triggered: true,
    isReversal: false,
    reason: `Approved ${decision.visibility} decision on ${decision.root_work_id}; ${traversal.affectedNodes.length} items reached (${traversal.closedIds.length} closed); ${recipientIds.length} owners notified; ${employeesById.size - recipientIds.length} employees not notified.`,
    rootWorkId: decision.root_work_id,
    affectedWorkIds: traversal.affectedNodes.map((n) => n.workItem.work_id).sort(),
    directWorkIds: traversal.directIds.sort(),
    indirectWorkIds: traversal.indirectIds.sort(),
    openAffectedWorkIds: traversal.openIds.sort(),
    closedTraversedWorkIds: traversal.closedIds.sort(),
    recipientIds,
    redactedRecipientIds: redactedRecipientIds.sort(),
    affectedNodes: traversal.affectedNodes,
    edges: traversal.edges,
    notifications,
    actions,
    withdrawnDecisionId: null,
  };
}

/**
 * Run a sequence of decisions sorted by (timestamp, decision_id), maintaining state.
 */
export function runSequentialSimulation(decisions, baseDataset) {
  const employeesById = new Map(baseDataset.employees.map((e) => [e.employee_id, e]));
  const workItemsById = new Map(baseDataset.workItems.map((w) => [w.work_id, w]));
  const adjacencyMap = buildAdjacencyMap(baseDataset.dependencies);
  const decisionsById = new Map();
  const evaluationsById = new Map();

  const sorted = [...decisions].sort((a, b) => {
    const tCmp = (a.timestamp || '').localeCompare(b.timestamp || '');
    if (tCmp !== 0) return tCmp;
    return (a.decision_id || '').localeCompare(b.decision_id || '');
  });

  const allActions = [];
  const allNotifications = [];
  const evaluations = [];
  const auditLog = [];

  for (const decision of sorted) {
    // Idempotency: skip if already processed
    if (evaluationsById.has(decision.decision_id)) {
      continue;
    }

    decisionsById.set(decision.decision_id, decision);
    auditLog.push({
      ts: decision.timestamp,
      actor: decision.decider_id || 'SYSTEM',
      event: 'DECISION_RECEIVED',
      decision_id: decision.decision_id,
      recipient_id: null,
      detail: `${decision.decision_type} (${decision.status}, ${decision.visibility})`,
    });

    const result = evaluateDecision(decision, {
      employeesById,
      workItemsById,
      adjacencyMap,
      decisionsById,
      evaluationsById,
    });

    let withdrawnCount = 0;
    if (result.outcome === 'IGNORED_DRAFT') {
      auditLog.push({
        ts: decision.timestamp,
        actor: 'ENGINE',
        event: 'DRAFT_IGNORED',
        decision_id: decision.decision_id,
        recipient_id: null,
        detail: result.reason,
      });
    } else if (result.outcome === 'NOOP_INVALID_REVERSAL' || result.outcome === 'ERROR_UNKNOWN_ROOT') {
      auditLog.push({
        ts: decision.timestamp,
        actor: 'ENGINE',
        event: 'ERROR',
        decision_id: decision.decision_id,
        recipient_id: null,
        detail: result.reason,
      });
    } else if (result.triggered) {
      if (result.isReversal && result.withdrawnDecisionId) {
        const priorEval = evaluationsById.get(result.withdrawnDecisionId);
        if (priorEval) {
          priorEval.lifecycle = 'REVERSED';
          priorEval.reversedBy = decision.decision_id;
        }
        for (const act of allActions) {
          if (act.decision_id === result.withdrawnDecisionId && act.status !== 'Withdrawn') {
            act.status = 'Withdrawn';
            act.withdrawn_by = decision.decision_id;
            act.updated_at = decision.timestamp;
            withdrawnCount++;
          }
        }
        for (const notif of allNotifications) {
          if (notif.decision_id === result.withdrawnDecisionId) {
            notif.withdrawn = true;
            notif.withdrawn_by = decision.decision_id;
          }
        }
        auditLog.push({
          ts: decision.timestamp,
          actor: 'ENGINE',
          event: 'WITHDRAWN',
          decision_id: decision.decision_id,
          recipient_id: null,
          detail: `Reversed ${result.withdrawnDecisionId}; withdrew ${withdrawnCount} actions`,
        });
      } else {
        auditLog.push({
          ts: decision.timestamp,
          actor: 'ENGINE',
          event: 'IMPACT_COMPUTED',
          decision_id: decision.decision_id,
          recipient_id: null,
          detail: `${result.affectedWorkIds.length} work items, ${result.recipientIds.length} recipients`,
        });
      }
      for (const n of result.notifications) {
        auditLog.push({
          ts: decision.timestamp,
          actor: 'ENGINE',
          event: 'NOTIFIED',
          decision_id: decision.decision_id,
          recipient_id: n.recipient_id,
          detail: `kind=${n.kind} redacted=${n.redacted} items=${n.work_ids.join(';')}`,
        });
      }
    }

    result.withdrawnActionCount = withdrawnCount;
    evaluationsById.set(decision.decision_id, result);
    allActions.push(...result.actions);
    allNotifications.push(...result.notifications);
    evaluations.push(result);
  }

  return {
    evaluations,
    evaluationsById,
    actions: allActions,
    notifications: allNotifications,
    auditLog,
    employeesById,
    workItemsById,
    adjacencyMap,
    decisionsById,
  };
}
