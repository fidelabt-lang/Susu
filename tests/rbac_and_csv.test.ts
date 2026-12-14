import assert from 'node:assert/strict';
import test from 'node:test';
import { csvEscape } from '../src/db/service.ts';
import { hasPermission } from '../src/lib/rbac.ts';

test('RBAC isolates owner, admin, treasurer, auditor, and member permissions', () => {
  assert.equal(hasPermission('owner', 'workspace:configure'), true);
  assert.equal(hasPermission('admin', 'workspace:configure'), false);
  assert.equal(hasPermission('admin', 'draw:conduct'), true);

  // Treasurer can verify payments and disburse payouts, but cannot conduct draws or configure groups
  assert.equal(hasPermission('treasurer', 'contribution:verify'), true);
  assert.equal(hasPermission('treasurer', 'payout:disburse'), true);
  assert.equal(hasPermission('treasurer', 'draw:conduct'), false);

  // Auditor has read-only audit/export/backup verification permissions
  assert.equal(hasPermission('auditor', 'audit:read'), true);
  assert.equal(hasPermission('auditor', 'export:csv'), true);
  assert.equal(hasPermission('auditor', 'payout:disburse'), false);

  // Member only has self-service access
  assert.equal(hasPermission('member', 'member:self'), true);
  assert.equal(hasPermission('member', 'audit:read'), false);
});

test('CSV export neutralizes spreadsheet formula injection', () => {
  assert.equal(csvEscape('=SUM(A1:A10)'), "'=SUM(A1:A10)");
  assert.equal(csvEscape('+1234'), "'+1234");
  assert.equal(csvEscape('Normal Name, Inc.'), '"Normal Name, Inc."');
});
