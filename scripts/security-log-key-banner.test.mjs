// The dashboard's "Security log is not accepting writes" banner must be in the
// admin view. Its query is skipped for non-admins, so a banner in the "Access
// Denied" branch can never render and a missing SECURITY_LOG_KEY stays silent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const page = fs.readFileSync(new URL('../app/dashboard/security/page.tsx', import.meta.url), 'utf8');

test('the missing SECURITY_LOG_KEY banner is rendered in the admin view', () => {
  const adminReturn = page.lastIndexOf('\n  return (');
  assert.ok(page.indexOf('if (!isAdmin)') !== -1 && page.indexOf('if (!isAdmin)') < adminReturn);

  const banner = 'logKeyConfigured === false &&';
  assert.equal(page.split(banner).length - 1, 1, 'exactly one banner');
  assert.ok(page.indexOf(banner) > adminReturn, 'banner is after the non-admin and loading returns');
});
