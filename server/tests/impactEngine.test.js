import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'url';
import { loadDatasetFromDir } from '../engine/csvParser.js';
import {
  buildAdjacencyMap,
  runSequentialSimulation,
  traverseAffectedWork,
} from '../engine/impactEngine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../../data');

const dataset = loadDatasetFromDir(DATA_DIR);

// Verify dataset row counts match official spec
assert.equal(dataset.employees.length, 30, 'Expected 30 employees');
assert.equal(dataset.workItems.length, 120, 'Expected 120 work items');
assert.equal(dataset.dependencies.length, 132, 'Expected 132 dependencies');
assert.equal(dataset.decisions.length, 60, 'Expected 60 decisions');
assert.equal(dataset.rules.length, 5, 'Expected 5 rules');

const sim = runSequentialSimulation(dataset.decisions, dataset);
const byId = sim.evaluationsById;

// Verify exact 60-decision outcome split: 48 NOTIFIED, 6 IGNORED_DRAFT, 6 WITHDRAWN_PRIOR
const counts = { NOTIFIED: 0, IGNORED_DRAFT: 0, WITHDRAWN_PRIOR: 0 };
for (const ev of sim.evaluations) {
  counts[ev.outcome] = (counts[ev.outcome] || 0) + 1;
}
assert.equal(counts.NOTIFIED, 48, 'Expected 48 NOTIFIED');
assert.equal(counts.IGNORED_DRAFT, 6, 'Expected 6 IGNORED_DRAFT');
assert.equal(counts.WITHDRAWN_PRIOR, 6, 'Expected 6 WITHDRAWN_PRIOR');

// Section 5 Worked Examples
// B001
const b001 = byId.get('B001');
assert.equal(b001.outcome, 'NOTIFIED');
assert.deepEqual(b001.affectedWorkIds, ['W002', 'W003', 'W004', 'W005', 'W006', 'W009', 'W010']);
assert.deepEqual(b001.recipientIds, ['E006', 'E012', 'E014', 'E017', 'E026', 'E029']);
assert.deepEqual(b001.redactedRecipientIds, []);

// B003
const b003 = byId.get('B003');
assert.equal(b003.outcome, 'NOTIFIED');
assert.deepEqual(b003.affectedWorkIds, ['W024', 'W025', 'W026', 'W030']);
assert.deepEqual(b003.recipientIds, ['E012', 'E015', 'E018', 'E030']);
assert.deepEqual(b003.redactedRecipientIds, ['E012', 'E015', 'E018']);
const b003E012 = b003.notifications.find((n) => n.recipient_id === 'E012');
assert.equal(b003E012.redacted, true);
assert.equal(b003E012.body.includes(b003.decision.decision_text), false, 'Redacted message must not leak decision_text');

// B008
const b008 = byId.get('B008');
assert.equal(b008.outcome, 'NOTIFIED');
assert.deepEqual(b008.affectedWorkIds, ['W074', 'W075', 'W076', 'W080']);
assert.deepEqual(b008.recipientIds, ['E012', 'E015', 'E030']);
assert.deepEqual(b008.redactedRecipientIds, ['E012', 'E015']);

// B009 (Draft)
const b009 = byId.get('B009');
assert.equal(b009.outcome, 'IGNORED_DRAFT');
assert.deepEqual(b009.affectedWorkIds, []);
assert.deepEqual(b009.recipientIds, []);

// B010 (Reverse of B008)
const b010 = byId.get('B010');
assert.equal(b010.outcome, 'WITHDRAWN_PRIOR');
assert.deepEqual(b010.affectedWorkIds, b008.affectedWorkIds);
assert.deepEqual(b010.recipientIds, b008.recipientIds);
assert.deepEqual(b010.redactedRecipientIds, ['E012', 'E015']);
assert.equal(b008.lifecycle, 'REVERSED');
assert.equal(b008.reversedBy, 'B010');
assert.ok(sim.actions.filter((a) => a.decision_id === 'B008').every((a) => a.status === 'Withdrawn'));

// B028 (Closed root W040)
const b028 = byId.get('B028');
assert.equal(b028.outcome, 'NOTIFIED');
assert.deepEqual(b028.affectedWorkIds, ['W034', 'W035', 'W036', 'W040']);
assert.deepEqual(b028.recipientIds, ['E012', 'E015', 'E017']);
assert.deepEqual(b028.redactedRecipientIds, ['E012', 'E015', 'E017']);

// Edge Case 1: Cycle termination (add W004 -> W001)
const cyclicDeps = [...dataset.dependencies, { dependent_work_id: 'W001', prerequisite_work_id: 'W004', relationship: 'requires' }];
const cyclicAdj = buildAdjacencyMap(cyclicDeps);
const workById = new Map(dataset.workItems.map((w) => [w.work_id, w]));
const cyclicTraversal = traverseAffectedWork('W002', workById, cyclicAdj);
assert.ok(cyclicTraversal.affectedNodes.length >= 7, 'Cyclic graph traversal must terminate cleanly');

// Edge Case 2: Unknown root, invalid reversals (draft, unknown, double), idempotency
const edgeSim = runSequentialSimulation(
  [
    ...dataset.decisions,
    { decision_id: 'E901', timestamp: '2026-10-11 09:00:00', root_work_id: 'W999', decider_id: 'E001', decision_type: 'Cancel', status: 'Approved', visibility: 'Internal', reverses_id: '', decision_text: 'Bad root' },
    { decision_id: 'E902', timestamp: '2026-10-11 09:05:00', root_work_id: 'W081', decider_id: 'E002', decision_type: 'Reverse', status: 'Approved', visibility: 'Internal', reverses_id: 'B009', decision_text: 'Rev draft' },
    { decision_id: 'E903', timestamp: '2026-10-11 09:10:00', root_work_id: 'W080', decider_id: 'E030', decision_type: 'Reverse', status: 'Approved', visibility: 'Confidential', reverses_id: 'B008', decision_text: 'Double rev' },
    { decision_id: 'E904', timestamp: '2026-10-11 09:15:00', root_work_id: 'W001', decider_id: 'E003', decision_type: 'Reverse', status: 'Approved', visibility: 'Internal', reverses_id: 'B999', decision_text: 'Unknown rev' },
    // Duplicate B001 for idempotency check
    { ...dataset.decisions[0] },
  ],
  dataset
);

assert.equal(edgeSim.evaluationsById.get('E901').outcome, 'ERROR_UNKNOWN_ROOT');
assert.equal(edgeSim.evaluationsById.get('E902').outcome, 'NOOP_INVALID_REVERSAL');
assert.equal(edgeSim.evaluationsById.get('E903').outcome, 'NOOP_INVALID_REVERSAL');
assert.equal(edgeSim.evaluationsById.get('E904').outcome, 'NOOP_INVALID_REVERSAL');
assert.equal(
  edgeSim.notifications.filter((n) => n.decision_id === 'B001').length,
  6,
  'Idempotency: duplicate B001 must not create extra notifications'
);

console.log('ALL 60 GOLDEN TESTS + SECTION 5 + EDGE CASES PASSED!');
