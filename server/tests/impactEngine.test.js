import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'url';
import { loadDatasetFromDir } from '../engine/csvParser.js';
import { runSequentialSimulation } from '../engine/impactEngine.js';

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
const byId = new Map(sim.evaluations.map((e) => [e.decision.decision_id, e]));

// R1: Draft decisions must NOT trigger actions
const draftIds = ['B009', 'B018', 'B027', 'B036', 'B045', 'B054'];
for (const id of draftIds) {
  const ev = byId.get(id);
  assert.equal(ev.triggered, false, `${id} is Draft and must not trigger`);
  assert.equal(ev.affectedWorkIds.length, 0, `${id} must have 0 affected work items`);
  assert.equal(ev.recipientIds.length, 0, `${id} must have 0 recipients`);
}

// R2: Transitive traversal from prerequisite -> dependent, including root
// B001: root W002 (P001). Graph from W002:
// W002 -> W003 -> W009
// W002 -> W006
// W002 -> W010 -> W004 -> W005, W004 -> W006
// Total affected = {W002, W003, W006, W010, W009, W004, W005} (7 items)
const b001 = byId.get('B001');
assert.equal(b001.triggered, true);
assert.deepEqual(b001.directWorkIds, ['W002']);
assert.deepEqual(
  new Set(b001.affectedWorkIds),
  new Set(['W002', 'W003', 'W004', 'W005', 'W006', 'W009', 'W010'])
);
// Distinct owners of W002(E006), W003(E006), W004(E012), W005(E014), W006(E017), W009(E026), W010(E029)
assert.deepEqual(
  b001.recipientIds,
  ['E006', 'E012', 'E014', 'E017', 'E026', 'E029']
);

// R3: Closed work is traversed, but its owner is NOT notified for that item
// B028: root W040 (Security review, Closed, owner E030).
// Outgoing from W040: W040 -> W034 (Launch assets, Open, E012) -> W035 (Open, E015) & W036 (Open, E017)
const b028 = byId.get('B028');
assert.deepEqual(b028.closedTraversedWorkIds, ['W040']);
assert.deepEqual(new Set(b028.openAffectedWorkIds), new Set(['W034', 'W035', 'W036']));
assert.equal(b028.recipientIds.includes('E030'), false, 'Owner of closed root W040 must NOT be notified');
assert.deepEqual(b028.recipientIds, ['E012', 'E015', 'E017']);

// B031: root W067 (Budget, Closed, owner E021) -> W068 (Contract, Open, E024) -> W069 (Delivery, Open, E026)
const b031 = byId.get('B031');
assert.deepEqual(b031.closedTraversedWorkIds, ['W067']);
assert.deepEqual(new Set(b031.openAffectedWorkIds), new Set(['W068', 'W069']));
assert.equal(b031.recipientIds.includes('E021'), false);
assert.deepEqual(b031.recipientIds, ['E024', 'E026']);

// R4: Confidential decisions redacted for Internal clearance, unredacted for Confidential clearance
// B031 is Confidential. E024 (Legal) has Confidential clearance; E026 (Operations) has Internal clearance.
assert.deepEqual(b031.redactedRecipientIds, ['E026']);
const notifE024 = b031.notifications.find((n) => n.recipient_id === 'E024');
const notifE026 = b031.notifications.find((n) => n.recipient_id === 'E026');
assert.equal(notifE024.redacted, false);
assert.equal(notifE026.redacted, true);
assert.ok(notifE026.visible_decision_text.includes('REDACTED'));

// R5: Reversals withdraw actions of referenced decision using same affected scope
// B010 reverses B008 (root W080)
const b008 = byId.get('B008');
const b010 = byId.get('B010');
assert.equal(b010.isReversal, true);
assert.deepEqual(b010.affectedWorkIds, b008.affectedWorkIds);
assert.deepEqual(b010.recipientIds, b008.recipientIds);
assert.equal(b010.withdrawnActionCount, b008.openAffectedWorkIds.length);

const b008ActionsAfter = sim.actions.filter((a) => a.decision_id === 'B008');
assert.ok(b008ActionsAfter.every((a) => a.status === 'Withdrawn'), 'All B008 actions must be Withdrawn after B010');

console.log('ALL R1-R5 ENGINE TESTS PASSED!');
console.log(`Dataset summary: ${dataset.employees.length} employees, ${dataset.workItems.length} work items, ${dataset.dependencies.length} dependencies, ${dataset.decisions.length} decisions.`);
console.log(`Total actions generated across 60 decisions: ${sim.actions.length}, notifications: ${sim.notifications.length}`);
