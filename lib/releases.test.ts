import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getReleaseDeskState,
  inspectRelease,
  listServices,
  resetReleaseStore,
  triggerRollback,
} from './releases.ts';

test.beforeEach(() => {
  resetReleaseStore();
});

test('listServices returns all services and supports status and environment filters', () => {
  const all = listServices();
  assert.equal(all.length, 5);

  const incidents = listServices({ status: 'incident' });
  assert.deepEqual(incidents.map((s) => s.service), ['payments-api']);

  const staging = listServices({ environment: 'staging' });
  assert.deepEqual(staging.map((s) => s.service), ['notification-worker']);
});

test('inspectRelease returns full telemetry for a service and null for an unknown one', () => {
  const details = inspectRelease('PAYMENTS-API');
  assert.ok(details);
  assert.equal(details.currentVersion, 'v2.14.0');
  assert.equal(details.previousVersion, 'v2.13.4');
  assert.equal(details.incidents.length, 1);

  assert.equal(inspectRelease('does-not-exist'), null);
});

test('triggerRollback updates service state, clears incidents, and records an audit entry', () => {
  const outcome = triggerRollback({
    service: 'payments-api',
    reason: 'Revert DB connection pool exhaustion in v2.14.0',
  });

  assert.equal(outcome.ok, true);
  if (!outcome.ok) {
    return;
  }

  assert.equal(outcome.rollback.id, 'RB-001');
  assert.equal(outcome.rollback.fromVersion, 'v2.14.0');
  assert.equal(outcome.rollback.toVersion, 'v2.13.4');
  assert.equal(outcome.service.currentVersion, 'v2.13.4');
  assert.equal(outcome.service.status, 'rolled_back');
  assert.equal(outcome.service.incidents.length, 0);

  const state = getReleaseDeskState();
  assert.equal(state.auditLog.length, 1);
  assert.equal(state.services.find((s) => s.service === 'payments-api')?.currentVersion, 'v2.13.4');
});

test('triggerRollback validates service name, reason length, and duplicate target version', () => {
  const unknown = triggerRollback({ service: 'unknown-svc', reason: 'Valid rollback reason' });
  assert.equal(unknown.ok, false);

  const shortReason = triggerRollback({ service: 'payments-api', reason: 'bad' });
  assert.equal(shortReason.ok, false);

  const sameVersion = triggerRollback({
    service: 'payments-api',
    targetVersion: 'v2.14.0',
    reason: 'Trying to roll back to same version',
  });
  assert.equal(sameVersion.ok, false);
});
