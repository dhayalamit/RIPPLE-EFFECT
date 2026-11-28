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
  // Edge direction: prerequisite_work_id -> dependent_work_id[]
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
  return adj;
}

/**
 * R2 & R3 Graph Traversal (BFS from root_work_id)
 * Traverses both Open and Closed work items, recording depth and shortest path.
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

  const visited = new Map(); // work_id -> { workItem, depth, path }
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

  const affectedNodes = Array.from(visited.values());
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

/**
 * Evaluate a single decision against the current dataset & state.
 * Can be used in dry-run preview mode or stateful execution mode.
 */
export function evaluateDecision(decision, context) {
  const { employeesById, workItemsById, adjacencyMap, decisionsById } = context;

  // R1: Only approved decisions trigger actions.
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

  // R5: Check if this is a reversal
  const isReversal = decision.decision_type === 'Reverse' || Boolean(decision.reverses_id);
  const referencedDecision = isReversal && decision.reverses_id
    ? decisionsById.get(decision.reverses_id)
    : null;

  const effectiveRootId = referencedDecision
    ? referencedDecision.root_work_id
    : decision.root_work_id;

  // R2 & R3: Traverse prerequisite -> dependent transitively, including root
  const traversal = traverseAffectedWork(effectiveRootId, workItemsById, adjacencyMap);

  // R3: Group OPEN affected work items by distinct owner_id
  const openNodesByOwner = new Map();
  for (const node of traversal.affectedNodes) {
    if (node.workItem.status !== 'Open') continue;
    const ownerId = node.workItem.owner_id;
    if (!openNodesByOwner.has(ownerId)) {
      openNodesByOwner.set(ownerId, []);
    }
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
    const msg = formatNotificationForEmployee(decision, employee, ownedOpenNodes, isReversal);

    if (msg.redacted) {
      redactedRecipientIds.push(ownerId);
    }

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
    reason: isReversal
      ? `R5: Reversal of ${decision.reverses_id || 'prior decision'} using same affected scope.`
      : 'R1-R4: Approved decision propagated through dependency graph.',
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
    withdrawnDecisionId: isReversal ? (decision.reverses_id || null) : null,
  };
}

/**
 * Run a sequence of decisions in order, maintaining state (including R5 withdrawals).
 */
export function runSequentialSimulation(decisions, baseDataset) {
  const employeesById = new Map(baseDataset.employees.map((e) => [e.employee_id, e]));
  const workItemsById = new Map(baseDataset.workItems.map((w) => [w.work_id, w]));
  const adjacencyMap = buildAdjacencyMap(baseDataset.dependencies);
  const decisionsById = new Map();

  const allActions = [];
  const allNotifications = [];
  const evaluations = [];

  for (const decision of decisions) {
    decisionsById.set(decision.decision_id, decision);
    const result = evaluateDecision(decision, {
      employeesById,
      workItemsById,
      adjacencyMap,
      decisionsById,
    });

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

  return {
    evaluations,
    actions: allActions,
    notifications: allNotifications,
    employeesById,
    workItemsById,
    adjacencyMap,
    decisionsById,
  };
}
