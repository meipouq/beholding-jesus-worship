import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

test('Registration Form: Password matching logic', () => {
  const checkPasswordMatch = (p1, p2) => {
    if (!p1 || !p2) return { match: false, error: 'Password required' };
    if (p1 !== p2) return { match: false, error: 'Passwords do not match. Please ensure both fields are identical.' };
    return { match: true, error: null };
  };

  assert.equal(checkPasswordMatch('secret123', 'secretABC').match, false);
  assert.equal(checkPasswordMatch('secret123', 'secretABC').error, 'Passwords do not match. Please ensure both fields are identical.');
  assert.equal(checkPasswordMatch('secret123', 'secret123').match, true);
  assert.equal(checkPasswordMatch('secret123', 'secret123').error, null);
});

test('Registration Form: Vocal Range visibility role rule', () => {
  const isVocalRole = (role) => role === 'Worship Leader' || role === 'Worship Team Vocalist' || role === 'Vocalist';

  // Allowed to see Vocal Range
  assert.equal(isVocalRole('Worship Leader'), true);
  assert.equal(isVocalRole('Worship Team Vocalist'), true);
  assert.equal(isVocalRole('Vocalist'), true);

  // Hidden for instrumentalists & other roles
  assert.equal(isVocalRole('Acoustic Guitarist'), false);
  assert.equal(isVocalRole('Keyboardist / Pianist'), false);
  assert.equal(isVocalRole('Electric Guitarist'), false);
  assert.equal(isVocalRole('Bass Guitarist'), false);
  assert.equal(isVocalRole('Drummer'), false);
  assert.equal(isVocalRole('Sound & Multimedia'), false);
});

test('Self-Service Reset: Full name verification normalizes case and spacing', () => {
  const verifyRegisteredFullName = (storedName, inputName) => {
    const cleanStored = (storedName || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const cleanInput = (inputName || '').trim().toLowerCase().replace(/\s+/g, ' ');
    return cleanStored.length >= 2 && cleanStored === cleanInput;
  };

  assert.equal(verifyRegisteredFullName('John Miko Sarsalijo', 'john miko sarsalijo'), true);
  assert.equal(verifyRegisteredFullName('John Miko Sarsalijo', '  JOHN   MIKO   SARSALIJO '), true);
  assert.equal(verifyRegisteredFullName('John Miko Sarsalijo', 'John Miko'), false);
  assert.equal(verifyRegisteredFullName('John Miko Sarsalijo', ''), false);
});

test('Admin Permissions: Appointed admin role and zero-admin bootstrap rules', () => {
  const isAdminUser = (member, hasAnyAppointedAdmin = true) => {
    if (!member) return false;
    if (member.role === 'admin') return true;
    if (!hasAnyAppointedAdmin) {
      const roleTitle = (member.role_title || '').toLowerCase();
      return (
        roleTitle.includes('worship leader') ||
        roleTitle.includes('ministry head') ||
        roleTitle.includes('music director')
      );
    }
    return false;
  };

  // Explicit appointed admin always has admin access regardless of ministry role
  assert.equal(isAdminUser({ role: 'admin', role_title: 'Drummer' }, true), true);

  // Regular member without admin appointment
  assert.equal(isAdminUser({ role: 'ministry_member', role_title: 'Worship Team Vocalist' }, true), false);

  // Once at least one admin is appointed, non-appointed Worship Leaders are not auto-admins
  assert.equal(isAdminUser({ role: 'ministry_member', role_title: 'Worship Leader' }, true), false);

  // Bootstrap: when zero admins exist in DB yet, Worship Leader gets initial admin access
  assert.equal(isAdminUser({ role: 'ministry_member', role_title: 'Worship Leader' }, false), true);
  assert.equal(isAdminUser({ role: 'ministry_member', role_title: 'Drummer' }, false), false);
});

test('Admin Safety: Prevent removing the last remaining Admin', () => {
  const canRemoveAdmin = (adminIds, targetId) => {
    if (adminIds.length <= 1 && adminIds.includes(targetId)) {
      return false;
    }
    return true;
  };

  assert.equal(canRemoveAdmin(['usr-1'], 'usr-1'), false);
  assert.equal(canRemoveAdmin(['usr-1', 'usr-2'], 'usr-1'), true);
});

test('App Separation: BJC Church App accounts are strictly excluded from Worship Team App', () => {
  const filterWorshipAccounts = (authRows, teamMemberIds, dedicatedTable) => {
    const teamSet = new Set(teamMemberIds);
    return authRows
      .filter((row) => dedicatedTable || teamSet.has(row.id))
      .map((row) => ({
        ...row,
        role:
          row.role === 'worship_admin' || (dedicatedTable && row.role === 'admin')
            ? 'admin'
            : 'ministry_member'
      }));
  };

  const sampleAuthRows = [
    { id: 'user-kennedy-001', username: 'kennedy', role: 'regular_member' }, // BJC App
    { id: 'user-1794838963192', username: 'quopiem', role: 'church_admin' }, // BJC App
    { id: 'usr-owner-001', username: 'johnmiko', role: 'admin' }, // BJC App admin (not in team_members)
    { id: 'usr-1796864264180-321', username: 'miko', role: 'worship_admin' }, // Worship Team App
    { id: 'usr-1797642452085-49', username: 'cha', role: 'ministry_member' } // Worship Team App
  ];
  const worshipTeamMemberIds = ['usr-1796864264180-321', 'usr-1797642452085-49', 'm-1794998861065'];

  const isolated = filterWorshipAccounts(sampleAuthRows, worshipTeamMemberIds, false);
  assert.equal(isolated.length, 2);
  assert.deepEqual(isolated.map((a) => a.username), ['miko', 'cha']);
  assert.equal(isolated[0].role, 'admin');
  assert.equal(isolated[1].role, 'ministry_member');
});

test('Super Admin Hierarchy: Only @quopiem (super_admin) can appoint Admins or reset Admin passwords', () => {
  const canAppointOrRemoveAdmin = (actorRole, targetRole) => {
    if (actorRole !== 'super_admin') return false;
    if (targetRole === 'super_admin') return false;
    return true;
  };

  const canResetPassword = (actorRole, targetRole) => {
    if (actorRole === 'super_admin') return true;
    if (actorRole === 'admin') return targetRole === 'ministry_member';
    return false;
  };

  // Super Admin (@quopiem) can appoint/demote admins and reset anyone
  assert.equal(canAppointOrRemoveAdmin('super_admin', 'ministry_member'), true);
  assert.equal(canAppointOrRemoveAdmin('super_admin', 'admin'), true);
  assert.equal(canAppointOrRemoveAdmin('super_admin', 'super_admin'), false);
  assert.equal(canResetPassword('super_admin', 'admin'), true);
  assert.equal(canResetPassword('super_admin', 'ministry_member'), true);

  // Appointed Admin can reset regular members, but cannot appoint Admins or reset Admins/Super Admin
  assert.equal(canAppointOrRemoveAdmin('admin', 'ministry_member'), false);
  assert.equal(canResetPassword('admin', 'ministry_member'), true);
  assert.equal(canResetPassword('admin', 'admin'), false);
  assert.equal(canResetPassword('admin', 'super_admin'), false);
});

test('Gmail Recovery: Validates real recovery emails vs auto-generated placeholders', () => {
  const isRealRecoveryEmail = (email) => {
    if (!email) return false;
    const clean = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return false;
    if (clean.endsWith('@beholdingjesus.org')) return false;
    return true;
  };

  assert.equal(isRealRecoveryEmail('johnmiko@gmail.com'), true);
  assert.equal(isRealRecoveryEmail('manjaresjohneric@yahoo.com'), true);
  assert.equal(isRealRecoveryEmail('miko@beholdingjesus.org'), false);
  assert.equal(isRealRecoveryEmail('not-an-email'), false);
  assert.equal(isRealRecoveryEmail(''), false);
});

test('Gmail Recovery: Masks email address safely and invalidates OTP token once password hash changes', () => {
  const maskEmailAddress = (email) => {
    const clean = email.trim();
    const [local, domain] = clean.split('@');
    if (!local || !domain) return '***';
    if (local.length <= 2) return `${local[0] || '*'}***@${domain}`;
    return `${local.slice(0, 2)}***${local.slice(-1)}@${domain}`;
  };

  const computeOtpHmac = ({ secret, accountId, otp, expiresAt, currentPasswordHash }) =>
    crypto
      .createHmac('sha256', secret)
      .update(`${accountId}:${otp}:${expiresAt}:${currentPasswordHash}`, 'utf8')
      .digest('hex');

  assert.equal(maskEmailAddress('johnmiko@gmail.com'), 'jo***o@gmail.com');
  assert.equal(maskEmailAddress('jm@gmail.com'), 'j***@gmail.com');

  const secret = 'test-server-secret';
  const expiresAt = Date.now() + 600000;
  const sigOriginal = computeOtpHmac({
    secret,
    accountId: 'usr-1',
    otp: '482915',
    expiresAt,
    currentPasswordHash: 'old_hash_abc',
  });

  // Wrong OTP produces different HMAC
  const sigWrongOtp = computeOtpHmac({
    secret,
    accountId: 'usr-1',
    otp: '999999',
    expiresAt,
    currentPasswordHash: 'old_hash_abc',
  });
  assert.notEqual(sigOriginal, sigWrongOtp);

  // Once password is reset and hash rotates, the old OTP signature is automatically invalidated (one-time use)
  const sigAfterPasswordChange = computeOtpHmac({
    secret,
    accountId: 'usr-1',
    otp: '482915',
    expiresAt,
    currentPasswordHash: 'new_hash_xyz',
  });
  assert.notEqual(sigOriginal, sigAfterPasswordChange);
});

test('Gmail Recovery 3-Step: Verified resetToken signature is domain-separated from OTP challengeToken', () => {
  const computeOtpHmac = ({ secret, accountId, otp, expiresAt, currentPasswordHash }) =>
    crypto
      .createHmac('sha256', secret)
      .update(`${accountId}:${otp}:${expiresAt}:${currentPasswordHash}`, 'utf8')
      .digest('hex');

  const computeVerifiedResetHmac = ({ secret, accountId, expiresAt, currentPasswordHash }) =>
    crypto
      .createHmac('sha256', secret)
      .update(`verified:${accountId}:${expiresAt}:${currentPasswordHash}`, 'utf8')
      .digest('hex');

  const secret = 'test-server-secret';
  const expiresAt = Date.now() + 600000;
  const challengeSig = computeOtpHmac({
    secret,
    accountId: 'usr-1',
    otp: '482915',
    expiresAt,
    currentPasswordHash: 'hash_v1',
  });
  const verifiedSig = computeVerifiedResetHmac({
    secret,
    accountId: 'usr-1',
    expiresAt,
    currentPasswordHash: 'hash_v1',
  });
  const verifiedSigAfterChange = computeVerifiedResetHmac({
    secret,
    accountId: 'usr-1',
    expiresAt,
    currentPasswordHash: 'hash_v2',
  });

  // Cannot substitute an unverified challengeToken as a verified resetToken
  assert.notEqual(challengeSig, verifiedSig);
  // Once password hash rotates, the verified resetToken is automatically invalidated
  assert.notEqual(verifiedSig, verifiedSigAfterChange);
});
