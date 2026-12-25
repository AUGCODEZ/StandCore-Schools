import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

let server;
let permissionsMod;
let navigationMod;
let authServiceMod;
let provisioningMod;
let appMod;

test.before(async () => {
  server = await createServer({
    server: { middlewareMode: true },
    appType: 'custom',
  });
  permissionsMod = await server.ssrLoadModule('/src/config/permissions.ts');
  navigationMod = await server.ssrLoadModule('/src/config/navigation.ts');
  authServiceMod = await server.ssrLoadModule('/src/services/auth.service.ts');
  provisioningMod = await server.ssrLoadModule('/src/services/provisioning.service.ts');
  appMod = await server.ssrLoadModule('/src/App.tsx');
});

test.after(async () => {
  await server?.close();
});

function makeProfile(overrides = {}) {
  return {
    id: '00000000-0000-0000-0000-000000000001',
    school_id: '00000000-0000-0000-0000-000000000010',
    school_user_id: 'USR-001',
    full_name: 'Test Account',
    email: 'test@example.edu',
    role: 'student',
    account_status: 'active',
    can_access_grievances: false,
    is_super_admin: false,
    created_at: '2026-12-05T00:00:00Z',
    updated_at: '2026-12-05T00:00:00Z',
    ...overrides,
  };
}

test('buildPermissionContext rejects null, pending, suspended, and inactive profiles', () => {
  assert.equal(permissionsMod.buildPermissionContext(null), null);
  assert.equal(
    permissionsMod.buildPermissionContext(makeProfile({ account_status: 'pending' })),
    null,
  );
  assert.equal(
    permissionsMod.buildPermissionContext(makeProfile({ account_status: 'suspended' })),
    null,
  );
  assert.equal(
    permissionsMod.buildPermissionContext(makeProfile({ account_status: 'inactive' })),
    null,
  );

  const active = permissionsMod.buildPermissionContext(
    makeProfile({ role: 'administrator', can_access_grievances: true }),
  );
  assert.deepEqual(active, {
    role: 'administrator',
    canAccessGrievances: true,
    isSuperAdmin: false,
    isActive: true,
  });

  const superAdmin = permissionsMod.buildPermissionContext(
    makeProfile({ role: 'super_admin', school_id: null, is_super_admin: true }),
  );
  assert.equal(superAdmin?.isSuperAdmin, true);
  assert.equal(permissionsMod.canAccessRoute('feedback', superAdmin), true);
  assert.equal(permissionsMod.canAccessRoute('grievances', superAdmin), false);
});

test('role-based route access enforces strict isolation and explicit grievance permissions', () => {
  const studentPerms = permissionsMod.buildPermissionContext(
    makeProfile({ role: 'student' }),
  );
  assert.equal(permissionsMod.canAccessRoute('grievances', studentPerms), true);
  assert.equal(permissionsMod.canAccessRoute('users', studentPerms), false);
  assert.equal(permissionsMod.canAccessRoute('academic-years', studentPerms), false);
  assert.equal(permissionsMod.canAccessRoute('schools', studentPerms), false);

  const teacherPerms = permissionsMod.buildPermissionContext(
    makeProfile({ role: 'teacher', can_access_grievances: false }),
  );
  assert.equal(permissionsMod.canAccessRoute('grievances', teacherPerms), false);
  assert.equal(permissionsMod.canAccessRoute('announcements', teacherPerms), true);
  assert.equal(permissionsMod.canAccessRoute('users', teacherPerms), false);

  const adminWithoutGrievance = permissionsMod.buildPermissionContext(
    makeProfile({ role: 'administrator', can_access_grievances: false }),
  );
  assert.equal(permissionsMod.canAccessRoute('grievances', adminWithoutGrievance), false);
  assert.equal(permissionsMod.canAccessRoute('users', adminWithoutGrievance), true);
  assert.equal(permissionsMod.canAccessRoute('academic-years', adminWithoutGrievance), true);

  const adminWithGrievance = permissionsMod.buildPermissionContext(
    makeProfile({ role: 'administrator', can_access_grievances: true }),
  );
  assert.equal(permissionsMod.canAccessRoute('grievances', adminWithGrievance), true);

  const principalWithoutGrievance = permissionsMod.buildPermissionContext(
    makeProfile({ role: 'principal', can_access_grievances: false }),
  );
  assert.equal(
    permissionsMod.canAccessRoute('grievances', principalWithoutGrievance),
    false,
  );
  assert.equal(permissionsMod.canAccessRoute('insights', principalWithoutGrievance), true);
  assert.equal(permissionsMod.canAccessRoute('users', principalWithoutGrievance), true);
  const principalNavItems = navigationMod.getNavigationForPermissions(principalWithoutGrievance);
  const principalUsersNav = principalNavItems.find((item) => item.id === 'users');
  assert.ok(principalUsersNav, 'Authenticated principal must see School Directory in sidebar');
  assert.equal(principalUsersNav.label, 'School Directory');
  assert.equal(principalUsersNav.path, '/users');

  const counsellorWithoutGrievance = permissionsMod.buildPermissionContext(
    makeProfile({ role: 'counsellor', can_access_grievances: false }),
  );
  assert.equal(
    permissionsMod.canAccessRoute('grievances', counsellorWithoutGrievance),
    false,
  );
  assert.equal(
    permissionsMod.canAccessRoute('case-management', counsellorWithoutGrievance),
    false,
  );
  assert.equal(
    permissionsMod.canAccessRoute('support-sessions', counsellorWithoutGrievance),
    true,
  );

  const unflaggedSuperRolePerms = permissionsMod.buildPermissionContext(
    makeProfile({ role: 'super_admin', school_id: null, is_super_admin: false }),
  );
  assert.equal(permissionsMod.canAccessRoute('schools', unflaggedSuperRolePerms), false);

  const superAdminPerms = permissionsMod.buildPermissionContext(
    makeProfile({ role: 'super_admin', school_id: null, is_super_admin: true }),
  );
  assert.equal(permissionsMod.canAccessRoute('schools', superAdminPerms), true);
  assert.equal(permissionsMod.canAccessRoute('platform-insights', superAdminPerms), true);
  assert.equal(permissionsMod.canAccessRoute('grievances', superAdminPerms), false);
});

test('navigation filtering matches role permissions for all 6 roles', () => {
  const roles = [
    'student',
    'teacher',
    'administrator',
    'principal',
    'counsellor',
    'super_admin',
  ];

  for (const role of roles) {
    const perms = permissionsMod.buildPermissionContext(
      makeProfile({
        role,
        school_id: role === 'super_admin' ? null : '00000000-0000-0000-0000-000000000010',
        can_access_grievances: role === 'counsellor' || role === 'principal',
      }),
    );
    const items = navigationMod.getNavigationForPermissions(perms);
    assert.ok(items.length >= 4, `Expected navigation items for ${role}`);
    for (const item of items) {
      assert.equal(
        permissionsMod.canAccessRoute(item.id, perms),
        true,
        `Nav item ${item.id} must be permitted for ${role}`,
      );
    }
  }
});

test('password policy validation enforces length and character diversity', () => {
  assert.ok(authServiceMod.validatePasswordStrength('short1A'));
  assert.ok(authServiceMod.validatePasswordStrength('alllowercase12'));
  assert.ok(authServiceMod.validatePasswordStrength('ALLUPPERCASE12'));
  assert.ok(authServiceMod.validatePasswordStrength('NoDigitsHereAtAll'));
  assert.equal(authServiceMod.validatePasswordStrength('ValidPass2026!'), null);
});

test('authService rejects invalid signIn inputs and invalid reset email cleanly', async () => {
  const missingResult = await authServiceMod.signIn({
    schoolCode: 'SCH-001',
    userIdentifier: '',
    password: '',
    rememberSession: true,
  });
  assert.equal(missingResult.error?.code, 'VALIDATION_ERROR');

  const idWithoutSchool = await authServiceMod.signIn({
    schoolCode: '',
    userIdentifier: 'STU-1001',
    password: 'SomePassword123',
    rememberSession: false,
  });
  assert.equal(idWithoutSchool.error?.code, 'VALIDATION_ERROR');

  const invalidReset = await authServiceMod.requestPasswordReset('not-an-email');
  assert.equal(invalidReset.error?.code, 'VALIDATION_ERROR');
});

test('CSV bulk onboarding rejects administrative roles', () => {
  const result = provisioningMod.validateCsvOnboardingRows([
    { email: 'student@school.edu', full_name: 'Student One', role: 'student' },
    { email: 'bad@school.edu', full_name: 'Bad Admin', role: 'administrator' },
    { email: 'bad2@school.edu', full_name: 'Bad Super', role: 'super_admin' },
  ]);

  assert.equal(result.validRows.length, 1);
  assert.equal(result.validRows[0].role, 'student');
  assert.equal(result.errors.length, 2);
});

test('initial App render shows session loading gate and hides protected dashboard', () => {
  const html = renderToStaticMarkup(React.createElement(appMod.App));
  assert.equal(html.includes('Verifying StandCore Schools session'), true);
  assert.equal(html.includes('School Grievance Queue'), false);
  assert.equal(html.includes('School User Management'), false);
});

test('authentication and status gate pages render required fields and states', async () => {
  const themeMod = await server.ssrLoadModule('/src/context/ThemeContext.tsx');
  const authCtxMod = await server.ssrLoadModule('/src/context/AuthContext.tsx');
  const devCtxMod = await server.ssrLoadModule('/src/context/DevPreviewContext.tsx');
  const signInMod = await server.ssrLoadModule('/src/pages/auth/SignInPage.tsx');
  const forgotMod = await server.ssrLoadModule('/src/pages/auth/ForgotPasswordPage.tsx');
  const resetMod = await server.ssrLoadModule('/src/pages/auth/ResetPasswordPage.tsx');
  const statusMod = await server.ssrLoadModule('/src/pages/auth/AccountStatusGatePage.tsx');

  const wrap = (node) =>
    React.createElement(
      themeMod.ThemeProvider,
      null,
      React.createElement(
        authCtxMod.AuthProvider,
        null,
        React.createElement(devCtxMod.DevPreviewProvider, null, node),
      ),
    );

  const signInHtml = renderToStaticMarkup(
    wrap(React.createElement(signInMod.SignInPage, { onNavigateForgotPassword: () => {} })),
  );
  assert.equal(signInHtml.includes('Welcome back'), true);
  assert.equal(signInHtml.includes('Email'), true);
  assert.equal(signInHtml.includes('Sign in with School ID instead'), true);
  assert.equal(signInHtml.includes('Forgot password?'), true);
  assert.equal(signInHtml.includes('Remember this session'), true);

  const schoolIdSignInHtml = renderToStaticMarkup(
    wrap(
      React.createElement(signInMod.SignInPage, {
        onNavigateForgotPassword: () => {},
        initialUseSchoolId: true,
      }),
    ),
  );
  assert.equal(schoolIdSignInHtml.includes('School ID'), true);
  assert.equal(schoolIdSignInHtml.includes('User ID'), true);

  const forgotHtml = renderToStaticMarkup(
    wrap(React.createElement(forgotMod.ForgotPasswordPage, { onBackToSignIn: () => {} })),
  );
  assert.equal(forgotHtml.includes('Password recovery'), true);
  assert.equal(forgotHtml.includes('Send Recovery Link'), true);

  const resetHtml = renderToStaticMarkup(
    wrap(
      React.createElement(resetMod.ResetPasswordPage, {
        onBackToSignIn: () => {},
        onRequestNewLink: () => {},
      }),
    ),
  );
  assert.equal(resetHtml.includes('Recovery link invalid or expired'), true);

  const pendingHtml = renderToStaticMarkup(
    wrap(React.createElement(statusMod.AccountStatusGatePage, { status: 'pending_approval' })),
  );
  assert.equal(pendingHtml.includes('Account awaiting school approval'), true);

  const suspendedHtml = renderToStaticMarkup(
    wrap(React.createElement(statusMod.AccountStatusGatePage, { status: 'suspended' })),
  );
  assert.equal(suspendedHtml.includes('Account suspended'), true);

  const inactiveHtml = renderToStaticMarkup(
    wrap(React.createElement(statusMod.AccountStatusGatePage, { status: 'inactive' })),
  );
  assert.equal(inactiveHtml.includes('Account inactive'), true);
});

test('production bundle disables development role preview', () => {
  const distAssetsDir = path.resolve(process.cwd(), 'dist', 'assets');
  assert.equal(fs.existsSync(distAssetsDir), true, 'Run npm run build before tests');
  const jsFiles = fs
    .readdirSync(distAssetsDir)
    .filter((file) => file.endsWith('.js'));
  assert.ok(jsFiles.length > 0);
  const bundleContent = jsFiles
    .map((file) => fs.readFileSync(path.join(distAssetsDir, file), 'utf8'))
    .join('\n');
  assert.equal(
    bundleContent.includes('Development Role Preview'),
    false,
    'Development Role Preview UI must be tree-shaken out of production builds',
  );
});

test('RelayMessageContent renders structured items, clickable chips, and strips raw markdown', async () => {
  const relayMod = await server.ssrLoadModule('/src/components/relay/RelayMessageContent.tsx');
  const sample = [
    'Here are 3 concise poll questions:',
    '',
    '1. **Pacing:** "How was pacing?" *(Options: Too slow / Just right / Too fast)*',
    '2. **Clarity:** "How clear was it?" *(Options: Very confident / Somewhat confident / Need review)*',
    '',
    'Suggestions: Make shorter | Focus on math',
  ].join('\n');

  const html = renderToStaticMarkup(
    React.createElement(relayMod.RelayMessageContent, { content: sample }),
  );
  assert.equal(html.includes('**'), false);
  assert.equal(html.includes('*(Options'), false);
  assert.equal(html.includes('Too slow'), true);
  assert.equal(html.includes('Just right'), true);
  assert.equal(html.includes('Make shorter'), true);
  assert.equal(html.includes('Copy item'), true);
});

test('prepareRelayAttachment handles images, text/CSV files, size limits, and unsupported binaries', async () => {
  const filesMod = await server.ssrLoadModule('/src/lib/relayFiles.ts');

  const csvFile = new File(['name,score\nStudent A,95'], 'grades.csv', {
    type: 'text/csv',
  });
  const csvResult = await filesMod.prepareRelayAttachment(csvFile);
  assert.equal(csvResult.error, undefined);
  assert.equal(csvResult.attachment?.kind, 'text');
  assert.equal(csvResult.attachment?.category, 'document');
  assert.equal(csvResult.attachment?.data.includes('Student A,95'), true);

  const pngBytes = Uint8Array.from([
    137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82,
  ]);
  const imgFile = new File([pngBytes], 'diagram.png', { type: 'image/png' });
  const imgResult = await filesMod.prepareRelayAttachment(imgFile);
  assert.equal(imgResult.error, undefined);
  assert.equal(imgResult.attachment?.kind, 'inline');
  assert.equal(imgResult.attachment?.category, 'image');
  assert.equal(imgResult.attachment?.previewUrl?.startsWith('data:image/png;base64,'), true);

  const unsupportedFile = new File([new Uint8Array([1, 2, 3])], 'archive.bin', {
    type: 'application/octet-stream',
  });
  const unsupportedResult = await filesMod.prepareRelayAttachment(unsupportedFile);
  assert.ok(unsupportedResult.error?.includes('not supported'));

  const largeVideo = new File([new Uint8Array(4 * 1024 * 1024)], 'lesson.mp4', {
    type: 'video/mp4',
  });
  const largeResult = await filesMod.prepareRelayAttachment(largeVideo);
  assert.equal(largeResult.error, undefined);
  assert.equal(largeResult.attachment?.kind, 'upload');
  assert.equal(largeResult.attachment?.category, 'video');

  const oversized = {
    name: 'huge.mp4',
    type: 'video/mp4',
    size: 101 * 1024 * 1024,
  };
  const oversizedResult = await filesMod.prepareRelayAttachment(oversized);
  assert.ok(oversizedResult.error?.includes('100 MB'));
});

test('relayCommands handles slash triggers, role-scoped mentions, role chips, and draft detection', async () => {
  const cmdsMod = await server.ssrLoadModule('/src/lib/relayCommands.ts');

  const slashTrigger = cmdsMod.detectTriggerAtCursor('/rep', 4);
  assert.deepEqual(slashTrigger, {
    type: 'slash',
    query: 'rep',
    startIndex: 0,
    endIndex: 4,
  });
  const slashMatches = cmdsMod.filterSlashCommands(slashTrigger.query);
  assert.equal(slashMatches.some((c) => c.command === '/report'), true);

  const inserted = cmdsMod.applyTriggerInsertion('/rep', slashTrigger, '/report [Anonymous]');
  assert.equal(inserted.nextValue, '/report [Anonymous] ');

  const mentionTrigger = cmdsMod.detectTriggerAtCursor('check @sc-40', 12);
  assert.equal(mentionTrigger?.type, 'mention');
  assert.equal(mentionTrigger?.query, 'sc-40');

  const studentMentions = cmdsMod.getMentionCandidates({
    query: '',
    activeRole: 'student',
    canAccessGrievances: false,
    sessionTickets: [
      {
        code: 'SC-7712',
        title: 'Lab AC fault',
        category: 'Facilities',
        priority: 'High',
        privacyMode: 'Anonymous',
        status: 'Submitted',
      },
    ],
  });
  assert.equal(studentMentions.some((m) => m.tag === '@announcements'), true);
  assert.equal(studentMentions.some((m) => m.tag === '@SC-7712'), true);

  const teacherMentions = cmdsMod.getMentionCandidates({
    query: '',
    activeRole: 'teacher',
    canAccessGrievances: false,
  });
  assert.equal(teacherMentions.some((m) => m.tag === '@announcements'), true);
  assert.equal(teacherMentions.some((m) => m.kind === 'grievance'), false);

  const studentChips = cmdsMod.getRoleQuickChips('student', false);
  assert.equal(studentChips.some((c) => c.label === 'Report Anonymously'), true);
  assert.equal(studentChips.some((c) => c.label === 'Check Ticket Status'), true);

  const teacherChips = cmdsMod.getRoleQuickChips('teacher', false);
  assert.equal(teacherChips.some((c) => c.label === 'Create Quick Poll'), true);
  assert.equal(teacherChips.some((c) => c.label === 'Draft Class Notice'), true);

  const reportDraft = cmdsMod.analyzePromptForDraft({
    prompt: '/report [Anonymous] Urgent safety leak in lab 2 @SC-2041',
    role: 'student',
  });
  assert.equal(reportDraft?.kind, 'report');
  assert.equal(reportDraft?.priority, 'Urgent');
  assert.equal(reportDraft?.privacyMode, 'Anonymous');
  assert.equal(reportDraft?.mentions.includes('@SC-2041'), true);

  const parsed = cmdsMod.extractStructuredDraftFromReply(
    'Draft ready.\n[RELAY_DRAFT]{"kind":"notice","title":"Exam Schedule","category":"Academic","priority":"High","privacyMode":"School-Wide","summary":"Updated dates"}[/RELAY_DRAFT]',
  );
  assert.equal(parsed.cleanReply, 'Draft ready.');
  assert.equal(parsed.draftOverride?.category, 'Academic');
  assert.equal(parsed.draftOverride?.privacyMode, 'School-Wide');
});

test('RelayDraftCard, RelayCommandPalette, and RelayAiPage render interactive upgrade cleanly', async () => {
  const themeMod = await server.ssrLoadModule('/src/context/ThemeContext.tsx');
  const authCtxMod = await server.ssrLoadModule('/src/context/AuthContext.tsx');
  const devCtxMod = await server.ssrLoadModule('/src/context/DevPreviewContext.tsx');
  const draftCardMod = await server.ssrLoadModule('/src/components/relay/RelayDraftCard.tsx');
  const paletteMod = await server.ssrLoadModule('/src/components/relay/RelayCommandPalette.tsx');
  const relayPageMod = await server.ssrLoadModule('/src/pages/RelayAiPage.tsx');
  const cmdsMod = await server.ssrLoadModule('/src/lib/relayCommands.ts');

  const draftHtml = renderToStaticMarkup(
    React.createElement(draftCardMod.RelayDraftCard, {
      draft: {
        id: 'd-1',
        kind: 'report',
        title: 'Broken projector in Room 204',
        summary: 'Needs maintenance check before next lecture.',
        category: 'IT & Access',
        priority: 'High',
        privacyMode: 'Anonymous',
        mentions: ['@SC-2041'],
        slashCommand: '/report',
        status: 'draft',
      },
      onUpdateDraft: () => {},
      onConfirmSubmit: () => {},
    }),
  );
  assert.equal(draftHtml.includes('Category'), true);
  assert.equal(draftHtml.includes('School Facilities'), true);
  assert.equal(draftHtml.includes('Priority'), true);
  assert.equal(draftHtml.includes('High'), true);
  assert.equal(draftHtml.includes('Privacy Mode'), true);
  assert.equal(draftHtml.includes('Anonymous'), true);
  assert.equal(draftHtml.includes('Confirm &amp; Submit'), true);
  assert.equal(draftHtml.includes('Edit'), true);

  const paletteHtml = renderToStaticMarkup(
    React.createElement(paletteMod.RelayCommandPalette, {
      mode: { type: 'slash', items: cmdsMod.RELAY_SLASH_COMMANDS },
      activeIndex: 0,
      onHighlight: () => {},
      onSelectSlash: () => {},
      onSelectMention: () => {},
    }),
  );
  assert.equal(paletteHtml.includes('/report'), true);
  assert.equal(paletteHtml.includes('/notice'), true);
  assert.equal(paletteHtml.includes('/poll'), true);
  assert.equal(paletteHtml.includes('/summarize'), true);

  const pageHtml = renderToStaticMarkup(
    React.createElement(
      themeMod.ThemeProvider,
      null,
      React.createElement(
        authCtxMod.AuthProvider,
        null,
        React.createElement(
          devCtxMod.DevPreviewProvider,
          null,
          React.createElement(relayPageMod.RelayAiPage),
        ),
      ),
    ),
  );
  assert.equal(pageHtml.includes('Attach files'), true);
  assert.equal(pageHtml.includes('Role quick actions'), true);
  assert.equal(pageHtml.includes('Report Anonymously'), true);
  assert.equal(pageHtml.includes('Check Ticket Status'), true);
});

test('DashboardPage and SettingsPage omit DB:CONNECTED and Supabase Status indicators', async () => {
  const themeMod = await server.ssrLoadModule('/src/context/ThemeContext.tsx');
  const authCtxMod = await server.ssrLoadModule('/src/context/AuthContext.tsx');
  const devCtxMod = await server.ssrLoadModule('/src/context/DevPreviewContext.tsx');
  const dashboardMod = await server.ssrLoadModule('/src/pages/DashboardPage.tsx');
  const settingsMod = await server.ssrLoadModule('/src/pages/SettingsPage.tsx');

  const wrap = (node) =>
    React.createElement(
      themeMod.ThemeProvider,
      null,
      React.createElement(
        authCtxMod.AuthProvider,
        null,
        React.createElement(devCtxMod.DevPreviewProvider, null, node),
      ),
    );

  const dashboardHtml = renderToStaticMarkup(
    wrap(React.createElement(dashboardMod.DashboardPage, { onNavigate: () => {} })),
  );
  assert.equal(dashboardHtml.includes('DB:CONNECTED'), false);
  assert.equal(dashboardHtml.includes('DB:CHECKING'), false);

  const settingsHtml = renderToStaticMarkup(
    wrap(React.createElement(settingsMod.SettingsPage)),
  );
  assert.equal(settingsHtml.includes('Supabase Status'), false);
  assert.equal(settingsHtml.includes('Recheck Connection'), false);
});

test('grievance service computes SHA-256 reporter hash, auto-flags sensitivity, isolates roles, and logs history', async () => {
  const grvMod = await server.ssrLoadModule('/src/services/grievances.service.ts');

  assert.equal(grvMod.GRIEVANCE_CATEGORIES.length, 8);
  assert.equal(grvMod.isSensitiveGrievanceCategory('bullying_harassment'), true);
  assert.equal(grvMod.isSensitiveGrievanceCategory('teacher_related'), true);
  assert.equal(grvMod.isSensitiveGrievanceCategory('school_facilities'), false);

  const hashA = await grvMod.computeReporterHash({
    userId: 'user-1',
    schoolId: 'school-1',
  });
  const hashB = await grvMod.computeReporterHash({
    userId: 'user-1',
    schoolId: 'school-1',
  });
  assert.equal(hashA.length, 64);
  assert.equal(hashA, hashB);

  const anonRes = await grvMod.submitGrievance({
    title: 'Harassment near locker room',
    category: 'bullying_harassment',
    description: 'Repeated verbal intimidation reported after PE period.',
    isAnonymous: true,
    useDemoFallback: true,
  });
  assert.equal(anonRes.error, null);
  assert.match(anonRes.data.trackingCode, /^SC-\d{4}$/);
  assert.equal(anonRes.data.grievance.is_anonymous, true);
  assert.equal(anonRes.data.grievance.reporter_id, null);
  assert.equal(anonRes.data.grievance.is_sensitive, true);
  assert.equal(anonRes.data.historyEntry.new_status, 'submitted');

  const opsRes = await grvMod.submitGrievance({
    title: 'Broken drinking fountain',
    category: 'school_facilities',
    description: 'First floor drinking fountain valve is leaking continuously.',
    isAnonymous: false,
    userId: 'stu-test-1',
    useDemoFallback: true,
  });
  assert.equal(opsRes.error, null);
  assert.equal(opsRes.data.grievance.is_sensitive, false);
  assert.equal(opsRes.data.grievance.reporter_id, 'stu-test-1');

  const adminQueue = await grvMod.listGrievancesForRole({
    role: 'administrator',
    canAccessGrievances: true,
    useDemoFallback: true,
  });
  assert.equal(
    adminQueue.data.some((row) => row.grievance.id === anonRes.data.grievance.id),
    false,
  );
  assert.equal(
    adminQueue.data.some((row) => row.grievance.id === opsRes.data.grievance.id),
    true,
  );

  const principalQueue = await grvMod.listGrievancesForRole({
    role: 'principal',
    canAccessGrievances: true,
    useDemoFallback: true,
  });
  assert.equal(
    principalQueue.data.some((row) => row.grievance.id === anonRes.data.grievance.id),
    true,
  );

  const updated = await grvMod.updateGrievanceStatus({
    grievance: opsRes.data.grievance,
    nextStatus: 'in_progress',
    note: 'Facilities plumber scheduled for inspection.',
    useDemoFallback: true,
  });
  assert.equal(updated.error, null);
  assert.equal(updated.data.grievance.status, 'in_progress');
  assert.equal(updated.data.history.length, 2);
  assert.equal(updated.data.history[1].old_status, 'submitted');
  assert.equal(updated.data.history[1].new_status, 'in_progress');
});

test('GrievanceIntakeModal and GrievancesPage render all 8 categories and workflow controls', async () => {
  const themeMod = await server.ssrLoadModule('/src/context/ThemeContext.tsx');
  const authCtxMod = await server.ssrLoadModule('/src/context/AuthContext.tsx');
  const devCtxMod = await server.ssrLoadModule('/src/context/DevPreviewContext.tsx');
  const modalMod = await server.ssrLoadModule('/src/components/grievances/GrievanceIntakeModal.tsx');
  const pageMod = await server.ssrLoadModule('/src/pages/GrievancesPage.tsx');

  const wrap = (node) =>
    React.createElement(
      themeMod.ThemeProvider,
      null,
      React.createElement(
        authCtxMod.AuthProvider,
        null,
        React.createElement(devCtxMod.DevPreviewProvider, null, node),
      ),
    );

  const modalHtml = renderToStaticMarkup(
    wrap(
      React.createElement(modalMod.GrievanceIntakeModal, {
        isOpen: true,
        onClose: () => {},
        onSubmitted: () => {},
      }),
    ),
  );
  assert.equal(modalHtml.includes('bullying_harassment'), true);
  assert.equal(modalHtml.includes('teacher_related'), true);
  assert.equal(modalHtml.includes('suggestions_improvements'), true);
  assert.equal(modalHtml.includes('Anonymous submission'), true);

  const pageHtml = renderToStaticMarkup(
    wrap(React.createElement(pageMod.GrievancesPage)),
  );
  assert.equal(pageHtml.includes('New Grievance'), true);
  assert.equal(pageHtml.includes('My Grievances'), true);
  assert.equal(pageHtml.includes('In Progress'), true);
});

test('official StandCore logo renders in sidebar, login screen, loading gate, favicon, and PWA manifest', async () => {
  const themeMod = await server.ssrLoadModule('/src/context/ThemeContext.tsx');
  const authCtxMod = await server.ssrLoadModule('/src/context/AuthContext.tsx');
  const devCtxMod = await server.ssrLoadModule('/src/context/DevPreviewContext.tsx');
  const sidebarMod = await server.ssrLoadModule('/src/components/layout/Sidebar.tsx');
  const signInMod = await server.ssrLoadModule('/src/pages/auth/SignInPage.tsx');
  const loadingMod = await server.ssrLoadModule('/src/pages/auth/SessionLoadingScreen.tsx');

  for (const rel of [
    'public/standcore-logo.png',
    'public/favicon-16x16.png',
    'public/favicon-32x32.png',
    'public/favicon.png',
    'public/apple-touch-icon.png',
    'public/icons/icon-192.png',
    'public/icons/icon-512.png',
    'public/manifest.webmanifest',
  ]) {
    assert.equal(fs.existsSync(path.resolve(process.cwd(), rel)), true, `Missing ${rel}`);
  }

  const indexHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
  assert.equal(indexHtml.includes('/favicon-32x32.png'), true);
  assert.equal(indexHtml.includes('/apple-touch-icon.png'), true);
  assert.equal(indexHtml.includes('/manifest.webmanifest'), true);

  const wrap = (node) =>
    React.createElement(
      themeMod.ThemeProvider,
      null,
      React.createElement(
        authCtxMod.AuthProvider,
        null,
        React.createElement(devCtxMod.DevPreviewProvider, null, node),
      ),
    );

  const sidebarHtml = renderToStaticMarkup(
    wrap(
      React.createElement(sidebarMod.Sidebar, {
        activeRoute: 'dashboard',
        onNavigate: () => {},
        isCollapsed: false,
        onToggleCollapse: () => {},
        isMobileOpen: false,
        onCloseMobile: () => {},
      }),
    ),
  );
  assert.equal(sidebarHtml.includes('src="/standcore-logo.png"'), true);

  const signInHtml = renderToStaticMarkup(
    wrap(React.createElement(signInMod.SignInPage, { onNavigateForgotPassword: () => {} })),
  );
  assert.equal(signInHtml.includes('src="/standcore-logo.png"'), true);

  const loadingHtml = renderToStaticMarkup(
    wrap(React.createElement(loadingMod.SessionLoadingScreen)),
  );
  assert.equal(loadingHtml.includes('src="/standcore-logo.png"'), true);
});

test('feedback service enforces category visibility, cross-school privacy, screenshot security, votes, and Super Admin gating', async () => {
  const fbMod = await server.ssrLoadModule('/src/services/feedback.service.ts');
  fbMod.resetPreviewFeedbackStore();

  // 1. Screenshot MIME/size validation (rejects SVG XSS & >5 MB)
  assert.ok(
    fbMod.validateFeedbackScreenshot({
      name: 'xss.svg',
      type: 'image/svg+xml',
      size: 1200,
    })?.includes('PNG, JPEG, or WebP'),
  );
  assert.ok(
    fbMod.validateFeedbackScreenshot({
      name: 'huge.png',
      type: 'image/png',
      size: 6 * 1024 * 1024,
    })?.includes('5 MB'),
  );
  assert.equal(
    fbMod.validateFeedbackScreenshot({
      name: 'ok.png',
      type: 'image/png',
      size: 2048,
    }),
    null,
  );
  assert.equal(
    fbMod.buildFeedbackStoragePath('user-abc', 'fb-123', 'capture.webp').startsWith('user-abc/fb-123/'),
    true,
  );

  // 2. Rating & title validation
  const badRating = await fbMod.submitAppFeedback({
    category: 'feature_request',
    title: 'Invalid rating test',
    description: 'Testing bounds check cleanly.',
    rating: 6,
    role: 'student',
    userId: 'stu-school-a',
    usePreviewMode: true,
  });
  assert.equal(badRating.error?.code, 'VALIDATION_ERROR');

  // 3. Submit private bug report & public feature request from School A student
  const bugRes = await fbMod.submitAppFeedback({
    category: 'bug_report',
    title: 'Sidebar alignment overlap on tablet',
    description: 'Right margin clips text on 768px viewport.',
    rating: 3,
    role: 'student',
    userId: 'stu-school-a',
    schoolCode: 'SCH-A',
    usePreviewMode: true,
  });
  assert.equal(bugRes.error, null);
  assert.equal(bugRes.data.item.tracking_code, 'FB-1001');

  const featureRes = await fbMod.submitAppFeedback({
    category: 'feature_request',
    title: 'Keyboard shortcut to open Relay AI',
    description: 'Allow Cmd+J anywhere in dashboard.',
    rating: 5,
    role: 'student',
    userId: 'stu-school-a',
    schoolCode: 'SCH-A',
    usePreviewMode: true,
  });
  assert.equal(featureRes.error, null);
  assert.equal(featureRes.data.item.tracking_code, 'FB-1002');

  // 4. Student / Admin from School B cannot see School A private bug report or School A school_code
  const schoolBFeed = await fbMod.listFeedbackFeed({
    userId: 'admin-school-b',
    role: 'administrator',
    isSuperAdmin: false,
    usePreviewMode: true,
  });
  assert.equal(
    schoolBFeed.data.some((b) => b.item.id === bugRes.data.item.id),
    false,
  );
  const sharedFeature = schoolBFeed.data.find((b) => b.item.id === featureRes.data.item.id);
  assert.ok(sharedFeature);
  assert.equal(sharedFeature.item.school_code, null);
  assert.equal(sharedFeature.item.is_mine, false);

  // 5. School Admin is blocked from triage & official replies (isSuperAdmin: false)
  const adminTriageAttempt = await fbMod.updateFeedbackTriage({
    feedbackId: featureRes.data.item.id,
    status: 'planned',
    priority: 'high',
    isSuperAdmin: false,
    usePreviewMode: true,
  });
  assert.equal(adminTriageAttempt.error?.code, 'FORBIDDEN');

  const adminReplyAttempt = await fbMod.postOfficialFeedbackReply({
    feedbackId: featureRes.data.item.id,
    body: 'Unauthorized reply attempt',
    responderId: 'admin-school-b',
    isSuperAdmin: false,
    usePreviewMode: true,
  });
  assert.equal(adminReplyAttempt.error?.code, 'FORBIDDEN');

  // 6. Platform Super Admin (isSuperAdmin: true) sees private bug, updates triage, and replies
  const superFeed = await fbMod.listFeedbackFeed({
    userId: 'platform-sa-1',
    role: 'super_admin',
    isSuperAdmin: true,
    usePreviewMode: true,
  });
  assert.equal(superFeed.data.some((b) => b.item.id === bugRes.data.item.id), true);

  const saTriage = await fbMod.updateFeedbackTriage({
    feedbackId: featureRes.data.item.id,
    status: 'planned',
    priority: 'high',
    isSuperAdmin: true,
    usePreviewMode: true,
  });
  assert.equal(saTriage.error, null);
  assert.equal(saTriage.data.status, 'planned');

  const saReply = await fbMod.postOfficialFeedbackReply({
    feedbackId: featureRes.data.item.id,
    body: 'Scheduled for next release cycle.',
    responderId: 'platform-sa-1',
    isSuperAdmin: true,
    usePreviewMode: true,
  });
  assert.equal(saReply.error, null);
  assert.equal(saReply.data.is_official, true);

  // 7. Single-vote toggle
  const voteOn = await fbMod.toggleFeedbackVote({
    feedbackId: featureRes.data.item.id,
    currentlyVoted: false,
    userId: 'admin-school-b',
    role: 'administrator',
    usePreviewMode: true,
  });
  assert.deepEqual(voteOn.data, { hasVoted: true, delta: 1 });

  fbMod.resetPreviewFeedbackStore();
});

test('Feedback migration SQL preserves grievance RLS, blocks escalation, and secures private storage', () => {
  const sql = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/202612070006_feedback_centre.sql'),
    'utf8',
  );
  assert.equal(sql.includes('is_platform_super_admin()'), true);
  assert.equal(sql.includes('NEW.is_super_admin IS DISTINCT FROM OLD.is_super_admin'), true);
  assert.equal(sql.includes('DROP POLICY IF EXISTS grievances_'), false);
  assert.equal(sql.includes('DROP FUNCTION IF EXISTS public.has_grievance_queue_access'), false);
  assert.equal(sql.includes("'feedback-attachments'"), true);
  assert.equal(sql.includes('get_app_feedback_feed()'), true);
  assert.equal(sql.includes('app_feedback_tracking_seq'), true);
  assert.equal(sql.includes('NEW.tracking_code IS DISTINCT FROM OLD.tracking_code'), true);
});

test('FeedbackPage, FeedbackSubmitModal, and FeedbackDetailDrawer gate triage controls strictly to isSuperAdmin', async () => {
  const themeMod = await server.ssrLoadModule('/src/context/ThemeContext.tsx');
  const authCtxMod = await server.ssrLoadModule('/src/context/AuthContext.tsx');
  const devCtxMod = await server.ssrLoadModule('/src/context/DevPreviewContext.tsx');
  const fbPageMod = await server.ssrLoadModule('/src/pages/FeedbackPage.tsx');
  const modalMod = await server.ssrLoadModule('/src/components/feedback/FeedbackSubmitModal.tsx');
  const drawerMod = await server.ssrLoadModule('/src/components/feedback/FeedbackDetailDrawer.tsx');

  const wrap = (node) =>
    React.createElement(
      themeMod.ThemeProvider,
      null,
      React.createElement(
        authCtxMod.AuthProvider,
        null,
        React.createElement(devCtxMod.DevPreviewProvider, null, node),
      ),
    );

  const pageHtml = renderToStaticMarkup(wrap(React.createElement(fbPageMod.FeedbackPage)));
  assert.equal(pageHtml.includes('Central App Feedback Centre'), true);
  assert.equal(pageHtml.includes('Submit Feedback'), true);

  const modalHtml = renderToStaticMarkup(
    wrap(
      React.createElement(modalMod.FeedbackSubmitModal, {
        isOpen: true,
        onClose: () => {},
        onCreated: () => {},
      }),
    ),
  );
  assert.equal(modalHtml.includes('Bug Report'), true);
  assert.equal(modalHtml.includes('Feature Request'), true);
  assert.equal(modalHtml.includes('UI Improvement'), true);
  assert.equal(modalHtml.includes('General Feedback'), true);
  assert.equal(modalHtml.includes('Attach screenshot'), true);

  const drawerNonAdminHtml = renderToStaticMarkup(
    wrap(
      React.createElement(drawerMod.FeedbackDetailDrawer, {
        bundle: {
          item: {
            id: 'fb-test',
            tracking_code: 'FB-1001',
            category: 'feature_request',
            title: 'Dark mode polish',
            description: 'Add contrast boost to borders.',
            rating: 5,
            status: 'open',
            priority: 'medium',
            upvote_count: 1,
            submitter_role: 'Student',
            is_mine: true,
            has_voted: true,
            school_code: null,
            created_at: '2026-12-07T00:00:00Z',
            updated_at: '2026-12-07T00:00:00Z',
          },
          replies: [],
          attachments: [],
        },
        onClose: () => {},
        onToggleVote: () => {},
        onTriageUpdated: () => {},
        onReplyPosted: () => {},
      }),
    ),
  );
  assert.equal(drawerNonAdminHtml.includes('FB-1001'), true);
  assert.equal(drawerNonAdminHtml.includes('Platform Super Admin Triage'), false);
  assert.equal(drawerNonAdminHtml.includes('Post Official Reply'), false);
});

test('Sidebar renders Feedback nav item and maps every route ID without undefined icon crash', async () => {
  const themeMod = await server.ssrLoadModule('/src/context/ThemeContext.tsx');
  const authCtxMod = await server.ssrLoadModule('/src/context/AuthContext.tsx');
  const devCtxMod = await server.ssrLoadModule('/src/context/DevPreviewContext.tsx');
  const sidebarMod = await server.ssrLoadModule('/src/components/layout/Sidebar.tsx');

  for (const role of [
    'student',
    'teacher',
    'administrator',
    'principal',
    'counsellor',
    'super_admin',
  ]) {
    const perms = permissionsMod.buildPermissionContext(
      makeProfile({
        role,
        school_id: role === 'super_admin' ? null : '00000000-0000-0000-0000-000000000010',
        can_access_grievances: true,
        is_super_admin: role === 'super_admin',
      }),
    );
    const items = navigationMod.getNavigationForPermissions(perms);
    assert.equal(
      items.some((item) => item.id === 'feedback'),
      true,
      `Expected feedback nav item for ${role}`,
    );
  }

  const wrap = (node) =>
    React.createElement(
      themeMod.ThemeProvider,
      null,
      React.createElement(
        authCtxMod.AuthProvider,
        null,
        React.createElement(devCtxMod.DevPreviewProvider, null, node),
      ),
    );

  const sidebarHtml = renderToStaticMarkup(
    wrap(
      React.createElement(sidebarMod.Sidebar, {
        activeRoute: 'feedback',
        onNavigate: () => {},
        isCollapsed: false,
        onToggleCollapse: () => {},
        isMobileOpen: false,
        onCloseMobile: () => {},
      }),
    ),
  );
  assert.equal(sidebarHtml.includes('Primary navigation'), true);
});

test('self-serve registration validation, optional school code email login, and SQL trigger hardening', async () => {
  const emailWithoutSchool = await authServiceMod.signIn({
    schoolCode: '',
    userIdentifier: 'nonexistent.user@example.invalid',
    password: 'ValidPassword123',
    rememberSession: false,
  });
  assert.notEqual(
    emailWithoutSchool.error?.code,
    'VALIDATION_ERROR',
    'Email sign-in must not require a schoolCode',
  );

  const missingName = await authServiceMod.signUp({
    fullName: 'A',
    email: 'newuser@example.com',
    password: 'ValidPassword123',
    role: 'student',
    schoolCode: '',
  });
  assert.equal(missingName.error?.code, 'VALIDATION_ERROR');

  const badEmail = await authServiceMod.signUp({
    fullName: 'Aarav Sharma',
    email: 'not-an-email',
    password: 'ValidPassword123',
    role: 'student',
    schoolCode: '',
  });
  assert.equal(badEmail.error?.code, 'VALIDATION_ERROR');

  const weakPass = await authServiceMod.signUp({
    fullName: 'Aarav Sharma',
    email: 'aarav@example.com',
    password: 'weak',
    role: 'student',
    schoolCode: '',
  });
  assert.equal(weakPass.error?.code, 'VALIDATION_ERROR');

  const studentOnlySql = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/202612070009_student_only_self_signup.sql'),
    'utf8',
  );
  assert.equal(studentOnlySql.includes('CREATE OR REPLACE FUNCTION public.handle_new_auth_user()'), true);
  assert.equal(studentOnlySql.includes('public.student_user_id_seq'), true);
  assert.equal(studentOnlySql.includes("'STU-'"), true);
  assert.equal(studentOnlySql.includes("'active'::public.account_status"), true);
  assert.equal(studentOnlySql.includes("'student'::public.user_role"), true);
  assert.equal(studentOnlySql.includes("'teacher'::public.user_role"), false);
  assert.equal(studentOnlySql.includes('false,\n    false'), true);

  const signInSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/pages/auth/SignInPage.tsx'),
    'utf8',
  );
  assert.equal(signInSource.includes('role="radiogroup"'), false);
  assert.equal(
    signInSource.includes('provisioned by the school Principal or Administrator'),
    true,
  );

  const themeMod = await server.ssrLoadModule('/src/context/ThemeContext.tsx');
  const authCtxMod = await server.ssrLoadModule('/src/context/AuthContext.tsx');
  const devCtxMod = await server.ssrLoadModule('/src/context/DevPreviewContext.tsx');
  const signInMod = await server.ssrLoadModule('/src/pages/auth/SignInPage.tsx');

  const signInHtml = renderToStaticMarkup(
    React.createElement(
      themeMod.ThemeProvider,
      null,
      React.createElement(
        authCtxMod.AuthProvider,
        null,
        React.createElement(
          devCtxMod.DevPreviewProvider,
          null,
          React.createElement(signInMod.SignInPage, { onNavigateForgotPassword: () => {} }),
        ),
      ),
    ),
  );
  assert.equal(signInHtml.includes('Sign In'), true);
  assert.equal(signInHtml.includes('Sign Up'), true);
  assert.equal(signInHtml.includes('Sign in with School ID instead'), true);
});

test('Phase 2 multi-tenant schools migration, edge functions, suspension gate, and Super Admin console', async () => {
  const schoolsSql = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/202612070008_multi_tenant_schools.sql'),
    'utf8',
  );
  assert.equal(schoolsSql.includes("CREATE TYPE public.school_status AS ENUM ('pilot', 'active', 'suspended')"), true);
  assert.equal(schoolsSql.includes('guard_school_sensitive_fields()'), true);
  assert.equal(schoolsSql.includes('public.is_platform_super_admin()'), true);
  assert.equal(schoolsSql.includes('CREATE OR REPLACE FUNCTION public.get_platform_schools_overview()'), true);
  assert.equal(schoolsSql.includes('FROM public.grievances'), false);
  assert.equal(schoolsSql.includes('JOIN public.grievances'), false);
  assert.equal(schoolsSql.includes('FROM public.grievance_history'), false);
  assert.equal(schoolsSql.includes('CREATE POLICY grievances_'), false);
  assert.equal(schoolsSql.includes('target_school_status = \'suspended\'::public.school_status'), true);

  const loginFn = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/functions/school-auth-login/index.ts'),
    'utf8',
  );
  assert.equal(loginFn.includes("school.status === 'suspended'"), true);
  assert.equal(loginFn.includes('SCHOOL_SUSPENDED'), true);

  const provisionFn = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/functions/admin-provision-user/index.ts'),
    'utf8',
  );
  assert.equal(provisionFn.includes('actorProfile?.is_super_admin'), true);
  assert.equal(provisionFn.includes("principal: 'PRI'"), true);
  assert.equal(provisionFn.includes("administrator: 'ADM'"), true);
  assert.equal(provisionFn.includes('is_super_admin: false'), true);

  const schoolsSvc = await server.ssrLoadModule('/src/services/schools.service.ts');
  const badName = await schoolsSvc.createSchool({
    name: '   ',
    schoolCode: 'SCH-OK',
    preferredLanguage: 'en',
  });
  assert.equal(badName.error?.code, 'VALIDATION_ERROR');

  const badCode = await schoolsSvc.createSchool({
    name: 'Valid School',
    schoolCode: 'BAD CODE!',
    preferredLanguage: 'en',
  });
  assert.equal(badCode.error?.code, 'VALIDATION_ERROR');

  const themeMod = await server.ssrLoadModule('/src/context/ThemeContext.tsx');
  const authCtxMod = await server.ssrLoadModule('/src/context/AuthContext.tsx');
  const devCtxMod = await server.ssrLoadModule('/src/context/DevPreviewContext.tsx');
  const statusMod = await server.ssrLoadModule('/src/pages/auth/AccountStatusGatePage.tsx');
  const schoolsPageMod = await server.ssrLoadModule('/src/pages/SchoolsManagementPage.tsx');

  const wrap = (node) =>
    React.createElement(
      themeMod.ThemeProvider,
      null,
      React.createElement(
        authCtxMod.AuthProvider,
        null,
        React.createElement(devCtxMod.DevPreviewProvider, null, node),
      ),
    );

  const schoolSuspendedHtml = renderToStaticMarkup(
    wrap(React.createElement(statusMod.AccountStatusGatePage, { status: 'school_suspended' })),
  );
  assert.equal(schoolSuspendedHtml.includes('SCHOOL SUSPENDED'), true);
  assert.equal(schoolSuspendedHtml.includes('School access suspended'), true);

  const nonAdminSchoolsHtml = renderToStaticMarkup(
    wrap(React.createElement(schoolsPageMod.SchoolsManagementPage)),
  );
  assert.equal(nonAdminSchoolsHtml.includes('Platform Super Admin Only'), true);
  assert.equal(nonAdminSchoolsHtml.includes('Onboard School'), false);

  const baseSvc = await server.ssrLoadModule('/src/services/base.ts');
  const duplicateEmailResp = new Response(
    JSON.stringify({
      error: 'A user with this email address has already been registered',
    }),
    { status: 400, headers: { 'Content-Type': 'application/json' } },
  );
  const dupErr = await baseSvc.extractEdgeFunctionError(
    {
      name: 'FunctionsHttpError',
      message: 'Edge Function returned a non-2xx status code',
      context: duplicateEmailResp,
    },
    'Fallback message',
  );
  assert.equal(dupErr.status, 400);
  assert.equal(dupErr.message, 'An account with this email already exists.');

  const customErrResp = new Response(
    JSON.stringify({
      error: 'Only an active principal or Platform Super Admin can provision a principal account.',
    }),
    { status: 403, headers: { 'Content-Type': 'application/json' } },
  );
  const customErr = await baseSvc.extractEdgeFunctionError(
    {
      name: 'FunctionsHttpError',
      message: 'Edge Function returned a non-2xx status code',
      context: customErrResp,
    },
    'Fallback message',
  );
  assert.equal(customErr.status, 403);
  assert.equal(
    customErr.message,
    'Only an active principal or Platform Super Admin can provision a principal account.',
  );
});

test('School Community migration, dynamic channels, slow-mode, moderation gating, empty state, and locked thread UI', async () => {
  const communitySvc = await server.ssrLoadModule('/src/services/community.service.ts');

  assert.equal(communitySvc.canModerateCommunity('student', false), false);
  assert.equal(communitySvc.canModerateCommunity('counsellor', false), false);
  assert.equal(communitySvc.canModerateCommunity('teacher', false), true);
  assert.equal(communitySvc.canModerateCommunity('administrator', false), true);
  assert.equal(communitySvc.canModerateCommunity('principal', false), true);
  assert.equal(communitySvc.canModerateCommunity('super_admin', false), true);

  assert.equal(communitySvc.slugifyChannelName('Class 6A ICT!'), 'class-6a-ict');
  assert.equal(communitySvc.formatCommunityRoleLabel('principal'), 'Principal');
  assert.ok(communitySvc.validateCommunityChannelInput({ name: 'x' }));
  assert.equal(
    communitySvc.validateCommunityChannelInput({
      name: 'Class 6A ICT',
      category: 'Classes & Clubs',
      slowModeSeconds: 30,
    }),
    null,
  );

  assert.ok(
    communitySvc.validateCommunityThreadInput({
      channelId: '',
      title: 'Test',
      body: 'Body text',
    }),
  );
  assert.ok(
    communitySvc.validateCommunityThreadInput({
      channelId: 'ch-1',
      title: 'A',
      body: 'Body text',
    }),
  );
  assert.equal(
    communitySvc.validateCommunityThreadInput({
      channelId: 'ch-1',
      title: 'Math Study Group',
      body: 'Meet in Library Room 2 on Thursday.',
    }),
    null,
  );
  assert.ok(communitySvc.validateCommunityReplyBody('   '));
  assert.equal(communitySvc.validateCommunityReplyBody('Count me in.'), null);

  const sorted = communitySvc.sortCommunityThreads([
    {
      id: '1',
      school_id: 's1',
      channel_id: 'ch-1',
      author_id: 'u1',
      author_name: 'Student One',
      author_school_user_id: 'STU-1001',
      author_role: 'student',
      title: 'Older unpinned',
      body: 'Text',
      is_pinned: false,
      is_locked: false,
      is_hidden: false,
      support_count: 5,
      reply_count: 1,
      created_at: '2026-12-08T08:00:00Z',
      updated_at: '2026-12-08T08:00:00Z',
      has_supported: false,
    },
    {
      id: '2',
      school_id: 's1',
      channel_id: 'ch-1',
      author_id: 'u2',
      author_name: 'Principal Two',
      author_school_user_id: 'PRI-1001',
      author_role: 'principal',
      title: 'Pinned notice',
      body: 'Text',
      is_pinned: true,
      is_locked: true,
      is_hidden: false,
      support_count: 1,
      reply_count: 0,
      created_at: '2026-12-07T08:00:00Z',
      updated_at: '2026-12-07T08:00:00Z',
      has_supported: true,
    },
  ]);
  assert.equal(sorted[0].id, '2');

  const sql = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/202612080010_school_community.sql'),
    'utf8',
  );
  assert.equal(sql.includes('CREATE TABLE IF NOT EXISTS public.community_channels'), true);
  assert.equal(sql.includes('CREATE TABLE IF NOT EXISTS public.community_threads'), true);
  assert.equal(sql.includes('CREATE TABLE IF NOT EXISTS public.community_thread_supports'), true);
  assert.equal(sql.includes('CREATE TABLE IF NOT EXISTS public.community_replies'), true);
  assert.equal(sql.includes('provision_default_community_channels('), true);
  assert.equal(sql.includes('can_post_in_community_channel('), true);
  assert.equal(sql.includes('ALTER PUBLICATION supabase_realtime ADD TABLE'), true);
  assert.equal(sql.includes('sync_community_support_count()'), true);
  assert.equal(sql.includes('sync_community_reply_count()'), true);
  assert.equal(sql.includes('INSERT INTO public.community_threads'), false);
  assert.equal(sql.includes('ON public.grievances'), false);

  const themeMod = await server.ssrLoadModule('/src/context/ThemeContext.tsx');
  const authCtxMod = await server.ssrLoadModule('/src/context/AuthContext.tsx');
  const devCtxMod = await server.ssrLoadModule('/src/context/DevPreviewContext.tsx');
  const communityMod = await server.ssrLoadModule('/src/pages/CommunityPage.tsx');
  const threadViewMod = await server.ssrLoadModule('/src/components/community/CommunityThreadView.tsx');

  const wrap = (node) =>
    React.createElement(
      themeMod.ThemeProvider,
      null,
      React.createElement(
        authCtxMod.AuthProvider,
        null,
        React.createElement(devCtxMod.DevPreviewProvider, null, node),
      ),
    );

  const communityHtml = renderToStaticMarkup(
    wrap(React.createElement(communityMod.CommunityPage)),
  );
  assert.equal(communityHtml.includes('School Community'), true);
  assert.equal(communityHtml.includes('Campus'), true);
  assert.equal(communityHtml.includes('Classes &amp; Clubs'), true);
  assert.equal(communityHtml.includes('Isolated per school'), false);
  assert.equal(communityHtml.includes('0 threads'), true);
  assert.equal(
    communityHtml.includes('No threads in #general yet. Start the first discussion with New Post.'),
    true,
  );
  assert.equal(
    communityHtml.includes('Channel threads will appear here once Community tables are added.'),
    false,
  );

  const communitySource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/pages/CommunityPage.tsx'),
    'utf8',
  );
  assert.equal(communitySource.includes('xl:grid-cols-2'), true);
  assert.equal(communitySource.includes('break-words [overflow-wrap:anywhere]'), true);

  const fullViewHtml = renderToStaticMarkup(
    wrap(
      React.createElement(threadViewMod.CommunityThreadView, {
        thread: sorted[0],
        channelSlug: 'general',
        currentUserId: 'u1',
        canModerate: false,
        canMutateRealData: true,
        onBack: () => {},
        onThreadUpdated: () => {},
        onThreadDeleted: () => {},
      }),
    ),
  );
  assert.equal(fullViewHtml.includes('Back to #general'), true);
  assert.equal(fullViewHtml.includes('Thread locked by staff'), true);
  assert.equal(fullViewHtml.includes('Principal'), true);
  assert.equal(fullViewHtml.includes('PRI-1001'), true);
  assert.equal(fullViewHtml.includes('Unpin'), false);
  assert.equal(fullViewHtml.includes('[overflow-wrap:anywhere]'), true);
});

test('Campus modules migration 0011, campus.service validation, wired pages, and Dashboard widgets work cleanly', async () => {
  const migrationSql = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/202612080011_campus_modules_wiring.sql'),
    'utf8',
  );
  for (const table of [
    'announcements',
    'announcement_reads',
    'polls',
    'poll_options',
    'poll_votes',
    'events',
    'event_rsvps',
    'support_sessions',
  ]) {
    assert.equal(
      migrationSql.includes(`CREATE TABLE IF NOT EXISTS public.${table}`),
      true,
      `Missing table ${table} in migration 0011`,
    );
  }
  assert.equal(migrationSql.includes('ON public.grievances'), false);
  assert.equal(migrationSql.includes('INSERT INTO public.announcements'), false);
  assert.equal(migrationSql.includes('INSERT INTO public.polls'), false);
  assert.equal(migrationSql.includes('INSERT INTO public.events'), false);

  const campusService = await server.ssrLoadModule('/src/services/campus.service.ts');
  const invalidAnnouncement = await campusService.createAnnouncement({
    schoolId: 'school-1',
    category: 'Academic',
    title: 'A',
    body: 'Hello',
  });
  assert.equal(Boolean(invalidAnnouncement.error), true);

  const invalidPoll = await campusService.createPoll({
    schoolId: 'school-1',
    question: 'Pick one',
    options: ['Only one'],
  });
  assert.equal(Boolean(invalidPoll.error), true);

  const invalidEvent = await campusService.createEvent({
    schoolId: 'school-1',
    title: 'X',
    startsAt: '2026-12-20T09:00:00Z',
  });
  assert.equal(Boolean(invalidEvent.error), true);

  const themeMod = await server.ssrLoadModule('/src/context/ThemeContext.tsx');
  const authCtxMod = await server.ssrLoadModule('/src/context/AuthContext.tsx');
  const devCtxMod = await server.ssrLoadModule('/src/context/DevPreviewContext.tsx');
  const announcementsMod = await server.ssrLoadModule('/src/pages/AnnouncementsPage.tsx');
  const pollsMod = await server.ssrLoadModule('/src/pages/PollsPage.tsx');
  const eventsMod = await server.ssrLoadModule('/src/pages/EventsPage.tsx');
  const insightsMod = await server.ssrLoadModule('/src/pages/InsightsPage.tsx');
  const sessionsMod = await server.ssrLoadModule('/src/pages/SupportSessionsPage.tsx');
  const widgetsMod = await server.ssrLoadModule('/src/components/dashboard/DashboardWidgets.tsx');

  const wrap = (node) =>
    React.createElement(
      themeMod.ThemeProvider,
      null,
      React.createElement(
        authCtxMod.AuthProvider,
        null,
        React.createElement(devCtxMod.DevPreviewProvider, null, node),
      ),
    );

  const annHtml = renderToStaticMarkup(wrap(React.createElement(announcementsMod.AnnouncementsPage)));
  assert.equal(annHtml.includes('Announcements'), true);
  assert.equal(annHtml.includes('No notices'), true);

  const pollsHtml = renderToStaticMarkup(wrap(React.createElement(pollsMod.PollsPage)));
  assert.equal(pollsHtml.includes('Polls &amp; Surveys'), true);
  assert.equal(pollsHtml.includes('No active polls'), true);

  const eventsHtml = renderToStaticMarkup(wrap(React.createElement(eventsMod.EventsPage)));
  assert.equal(eventsHtml.includes('Events'), true);
  assert.equal(eventsHtml.includes('No upcoming events'), true);

  const insightsHtml = renderToStaticMarkup(wrap(React.createElement(insightsMod.InsightsPage)));
  assert.equal(insightsHtml.includes('Campus Insights'), true);

  const sessionsHtml = renderToStaticMarkup(wrap(React.createElement(sessionsMod.SupportSessionsPage)));
  assert.equal(sessionsHtml.includes('Support Sessions'), true);
  assert.equal(sessionsHtml.includes('No scheduled sessions'), true);

  const annWidgetHtml = renderToStaticMarkup(
    wrap(
      React.createElement(widgetsMod.AnnouncementsCard, {
        onNavigate: () => {},
        notices: [
          {
            id: 'a1',
            school_id: 's1',
            author_id: 'u1',
            author_name: 'Principal',
            author_role: 'principal',
            category: 'Academic',
            title: 'Term Schedule Published',
            body: 'Check dates.',
            is_pinned: true,
            read_count: 5,
            created_at: '2026-12-08T10:00:00Z',
            updated_at: '2026-12-08T10:00:00Z',
          },
        ],
      }),
    ),
  );
  assert.equal(annWidgetHtml.includes('Term Schedule Published'), true);
  assert.equal(annWidgetHtml.includes('Pinned'), true);

  const eventsWidgetHtml = renderToStaticMarkup(
    wrap(
      React.createElement(widgetsMod.UpcomingEventsCard, {
        onNavigate: () => {},
        events: [
          {
            id: 'e1',
            school_id: 's1',
            academic_year_id: null,
            author_id: 'u1',
            author_name: 'Principal',
            title: 'Science Fair',
            description: 'Main Hall',
            location: 'Auditorium',
            starts_at: '2026-12-15T09:00:00Z',
            ends_at: null,
            rsvp_count: 14,
            created_at: '2026-12-08T10:00:00Z',
          },
        ],
      }),
    ),
  );
  assert.equal(eventsWidgetHtml.includes('Science Fair'), true);
  assert.equal(eventsWidgetHtml.includes('14 RSVPs'), true);

  const activityWidgetHtml = renderToStaticMarkup(
    wrap(
      React.createElement(widgetsMod.CommunityActivityCard, {
        onNavigate: () => {},
        discussions: 4,
        pollVotes: 9,
        clubPosts: 2,
      }),
    ),
  );
  assert.equal(activityWidgetHtml.includes('Discussions'), true);
  assert.equal(activityWidgetHtml.includes('No community posts yet.'), false);
});

test('Platform Insights authorization, migration 0012 SQL invariants, Edge Function privacy, client tracker, and UI work cleanly', async () => {
  // 1. Authorization & Navigation Isolation
  const studentPerms = permissionsMod.buildPermissionContext(
    makeProfile({ role: 'student', is_super_admin: false }),
  );
  const teacherPerms = permissionsMod.buildPermissionContext(
    makeProfile({ role: 'teacher', is_super_admin: false }),
  );
  const counsellorPerms = permissionsMod.buildPermissionContext(
    makeProfile({ role: 'counsellor', is_super_admin: false }),
  );
  const principalPerms = permissionsMod.buildPermissionContext(
    makeProfile({ role: 'principal', is_super_admin: false }),
  );
  const adminPerms = permissionsMod.buildPermissionContext(
    makeProfile({ role: 'administrator', is_super_admin: false }),
  );
  const unflaggedSuperRole = permissionsMod.buildPermissionContext(
    makeProfile({ role: 'super_admin', school_id: null, is_super_admin: false }),
  );
  const realSuperAdmin = permissionsMod.buildPermissionContext(
    makeProfile({ role: 'super_admin', school_id: null, is_super_admin: true }),
  );
  const promotedPrincipalSuperAdmin = permissionsMod.buildPermissionContext(
    makeProfile({ role: 'principal', is_super_admin: true }),
  );

  for (const deniedPerms of [
    studentPerms,
    teacherPerms,
    counsellorPerms,
    principalPerms,
    adminPerms,
    unflaggedSuperRole,
  ]) {
    assert.equal(
      permissionsMod.canAccessRoute('platform-insights', deniedPerms),
      false,
      `Role ${deniedPerms.role} without is_super_admin=true must be rejected`,
    );
    const navItems = navigationMod.getNavigationForPermissions(deniedPerms);
    assert.equal(
      navItems.some((item) => item.id === 'platform-insights'),
      false,
    );
  }

  for (const allowedPerms of [realSuperAdmin, promotedPrincipalSuperAdmin]) {
    assert.equal(permissionsMod.canAccessRoute('platform-insights', allowedPerms), true);
    const navItems = navigationMod.getNavigationForPermissions(allowedPerms);
    const insightsItem = navItems.find((item) => item.id === 'platform-insights');
    assert.ok(insightsItem);
    assert.equal(insightsItem.label, 'Platform Insights');
    assert.equal(insightsItem.path, '/super-admin/insights');
  }

  // 2. Migration 0012 SQL Security & Isolation Invariants
  const insightsSql = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/202612110012_platform_insights.sql'),
    'utf8',
  );
  assert.equal(insightsSql.includes('CREATE TABLE IF NOT EXISTS public.site_analytics_events'), true);
  assert.equal(insightsSql.includes('CREATE TABLE IF NOT EXISTS public.site_analytics_daily_rollups'), true);
  assert.equal(insightsSql.includes('ALTER TABLE public.site_analytics_events ENABLE ROW LEVEL SECURITY'), true);
  assert.equal(insightsSql.includes('ALTER TABLE public.site_analytics_daily_rollups ENABLE ROW LEVEL SECURITY'), true);
  assert.equal(insightsSql.includes('REVOKE ALL ON TABLE public.site_analytics_events FROM PUBLIC, anon, authenticated'), true);
  assert.equal(insightsSql.includes('REVOKE ALL ON TABLE public.site_analytics_daily_rollups FROM PUBLIC, anon, authenticated'), true);
  assert.equal(insightsSql.includes('CREATE POLICY'), false);
  assert.equal(insightsSql.includes('ON public.grievances'), false);
  assert.equal(insightsSql.includes('ON public.grievance_history'), false);
  assert.equal(insightsSql.includes('IF NOT public.is_platform_super_admin()'), true);
  assert.equal(insightsSql.includes("USING ERRCODE = '42501'"), true);
  assert.equal(insightsSql.includes('days_back NOT IN (1, 7, 30)'), true);
  assert.equal(insightsSql.includes("SET search_path = ''"), true);
  assert.equal(
    insightsSql.includes('REVOKE ALL ON FUNCTION public.get_platform_insights_summary(INTEGER) FROM PUBLIC, anon'),
    true,
  );
  assert.equal(
    insightsSql.includes('GRANT EXECUTE ON FUNCTION public.get_platform_insights_summary(INTEGER) TO authenticated'),
    true,
  );
  assert.equal(
    insightsSql.includes('REVOKE ALL ON FUNCTION public.get_platform_school_activity(INTEGER) FROM PUBLIC, anon'),
    true,
  );
  assert.equal(
    insightsSql.includes('GRANT EXECUTE ON FUNCTION public.get_platform_school_activity(INTEGER) TO authenticated'),
    true,
  );

  // 3. Edge Function Validation & Privacy Invariants
  const edgeFnSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/functions/ingest-analytics/index.ts'),
    'utf8',
  );
  assert.equal(edgeFnSrc.includes('MAX_PAYLOAD_BYTES = 1024'), true);
  assert.equal(edgeFnSrc.includes('413'), true);
  assert.equal(edgeFnSrc.includes('ALLOWED_EVENT_TYPES'), true);
  assert.equal(edgeFnSrc.includes('ALLOWED_DEVICE_TYPES'), true);
  assert.equal(edgeFnSrc.includes('BOT_UA_REGEX'), true);
  assert.equal(edgeFnSrc.includes('429'), true);
  assert.equal(edgeFnSrc.includes("reason: 'excluded_super_admin'"), true);
  assert.equal(edgeFnSrc.includes('is_super_admin === true'), true);
  assert.equal(edgeFnSrc.includes("HMAC"), true);
  assert.equal(edgeFnSrc.includes("'platform-insights:updates'"), true);
  assert.equal(edgeFnSrc.includes('payload: { ts: new Date().toISOString() }'), true);

  // 4. Client Tracker & Service Layer Behavior
  const trackerMod = await server.ssrLoadModule('/src/lib/analyticsTracker.ts');
  const insightsSvcMod = await server.ssrLoadModule('/src/services/platformInsights.service.ts');

  const memoryMap = new Map();
  const mockStorage = {
    getItem: (k) => memoryMap.get(k) ?? null,
    setItem: (k, v) => memoryMap.set(k, v),
  };

  const day1SessionA = trackerMod.getOrRotateDailyAnalyticsSession(
    new Date('2026-12-11T10:00:00Z'),
    mockStorage,
  );
  const day1SessionB = trackerMod.getOrRotateDailyAnalyticsSession(
    new Date('2026-12-11T22:00:00Z'),
    mockStorage,
  );
  assert.equal(day1SessionA.token, day1SessionB.token);

  const day2Session = trackerMod.getOrRotateDailyAnalyticsSession(
    new Date('2026-12-12T00:01:00Z'),
    mockStorage,
  );
  assert.notEqual(day2Session.token, day1SessionA.token);
  assert.equal(day2Session.date, '2026-12-12');

  assert.equal(
    trackerMod.normalizeAnalyticsRoutePath('/Community/Feed/?tab=all#reply-2'),
    '/community/feed',
  );
  assert.equal(trackerMod.normalizeAnalyticsRoutePath('/super-admin//insights/'), '/super-admin/insights');
  assert.equal(trackerMod.normalizeAnalyticsRoutePath('https://external.example/bad'), '/');
  assert.equal(trackerMod.normalizeAnalyticsRoutePath(''), '/');

  assert.equal(trackerMod.detectDeviceType('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'desktop');
  assert.equal(trackerMod.detectDeviceType('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile'), 'mobile');
  assert.equal(trackerMod.detectDeviceType('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)'), 'tablet');

  trackerMod.resetAnalyticsTrackerState();
  assert.equal(trackerMod.shouldSendAnalyticsEvent('page_view', '/community', 10_000, 5000), true);
  assert.equal(trackerMod.shouldSendAnalyticsEvent('page_view', '/community', 12_000, 5000), false);
  assert.equal(trackerMod.shouldSendAnalyticsEvent('page_view', '/polls', 12_000, 5000), true);
  assert.equal(trackerMod.shouldSendAnalyticsEvent('page_view', '/community', 16_000, 5000), true);

  // Should resolve silently without throwing even when isSuperAdmin is true
  await trackerMod.trackAnalyticsEvent({
    eventType: 'page_view',
    routePath: '/super-admin/insights',
    isSuperAdmin: true,
  });

  assert.equal(insightsSvcMod.mapRealtimeChannelStatus('SUBSCRIBED'), 'connected');
  assert.equal(insightsSvcMod.mapRealtimeChannelStatus('TIMED_OUT'), 'reconnecting');
  assert.equal(insightsSvcMod.mapRealtimeChannelStatus('CHANNEL_ERROR'), 'reconnecting');
  assert.equal(insightsSvcMod.mapRealtimeChannelStatus('CLOSED'), 'disconnected');

  // 5. UI Rendering, Event Deduplication, Capping & Privacy Absence
  const platformInsightsPageMod = await server.ssrLoadModule('/src/pages/PlatformInsightsPage.tsx');

  const rawEvents = [];
  for (let i = 0; i < 20; i += 1) {
    rawEvents.push({
      id: `evt-${i % 16}`,
      school_code: 'SCH-TEST',
      school_name: 'StandCore Test Campus',
      route_path: '/community',
      event_type: 'page_view',
      device_type: 'desktop',
      created_at: '2026-12-11T10:00:00Z',
    });
  }
  const deduped = platformInsightsPageMod.dedupeAndCapRecentEvents(rawEvents);
  assert.equal(deduped.length, 15);
  assert.equal(new Set(deduped.map((e) => e.id)).size, 15);

  assert.equal(
    platformInsightsPageMod.formatEventFeedLabel('page_view', '/community'),
    'Viewed /community',
  );
  assert.equal(
    platformInsightsPageMod.formatEventFeedLabel('community_thread_created', '/community'),
    'Created community thread',
  );

  const themeMod = await server.ssrLoadModule('/src/context/ThemeContext.tsx');
  const authCtxMod = await server.ssrLoadModule('/src/context/AuthContext.tsx');
  const devCtxMod = await server.ssrLoadModule('/src/context/DevPreviewContext.tsx');

  const gatedHtml = renderToStaticMarkup(
    React.createElement(
      themeMod.ThemeProvider,
      null,
      React.createElement(
        authCtxMod.AuthProvider,
        null,
        React.createElement(
          devCtxMod.DevPreviewProvider,
          null,
          React.createElement(platformInsightsPageMod.PlatformInsightsPage),
        ),
      ),
    ),
  );
  assert.equal(gatedHtml.includes('Platform Super Admin Only'), true);
  assert.equal(gatedHtml.includes('Unique Visitor Sessions'), false);

  const pageSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/pages/PlatformInsightsPage.tsx'),
    'utf8',
  );
  assert.equal(pageSrc.includes('Unique Visitor Sessions'), true);
  assert.equal(pageSrc.includes('Unique People'), false);
  assert.equal(pageSrc.includes('session_hash'), false);
  assert.equal(pageSrc.includes('user_email'), false);
  assert.equal(pageSrc.includes('RECONNECTING'), false);
  assert.equal(pageSrc.includes('DISCONNECTED'), false);
});

test('Guest Mode entry/exit, route isolation, read-only sample UI, and analytics compatibility', async () => {
  // 1. Strict route isolation when isGuest === true (even if other flags were set)
  const guestPermissions = {
    role: 'super_admin',
    canAccessGrievances: true,
    isSuperAdmin: true,
    isActive: true,
    isGuest: true,
  };

  for (const blockedRoute of [
    'platform-insights',
    'schools',
    'users',
    'academic-years',
    'insights',
    'case-management',
    'support-sessions',
  ]) {
    assert.equal(
      permissionsMod.canAccessRoute(blockedRoute, guestPermissions),
      false,
      `Guest Mode must strictly block ${blockedRoute}`,
    );
  }

  for (const allowedRoute of [
    'dashboard',
    'community',
    'announcements',
    'polls',
    'events',
    'relay-ai',
    'settings',
  ]) {
    assert.equal(
      permissionsMod.canAccessRoute(allowedRoute, guestPermissions),
      true,
      `Guest Mode must permit read-only preview of ${allowedRoute}`,
    );
  }

  // 2. Login screen exposes "Explore as Guest" and helper caption
  const themeMod = await server.ssrLoadModule('/src/context/ThemeContext.tsx');
  const authCtxMod = await server.ssrLoadModule('/src/context/AuthContext.tsx');
  const guestCtxMod = await server.ssrLoadModule('/src/context/GuestModeContext.tsx');
  const devCtxMod = await server.ssrLoadModule('/src/context/DevPreviewContext.tsx');
  const signInMod = await server.ssrLoadModule('/src/pages/auth/SignInPage.tsx');
  const shellMod = await server.ssrLoadModule('/src/components/layout/DashboardShell.tsx');
  const guestDemoMod = await server.ssrLoadModule('/src/lib/guestDemoData.ts');

  const wrapWithProviders = (node) =>
    React.createElement(
      themeMod.ThemeProvider,
      null,
      React.createElement(
        authCtxMod.AuthProvider,
        null,
        React.createElement(
          guestCtxMod.GuestModeProvider,
          null,
          React.createElement(devCtxMod.DevPreviewProvider, null, node),
        ),
      ),
    );

  const signInHtml = renderToStaticMarkup(
    wrapWithProviders(
      React.createElement(signInMod.SignInPage, {
        onNavigateForgotPassword: () => {},
      }),
    ),
  );
  assert.equal(signInHtml.includes('Explore as Guest'), true);
  assert.equal(
    signInHtml.includes('Preview the campus workspace with sample demo data'),
    true,
  );

  // 3. Guest sample demo datasets exist cleanly in memory with zero fake Supabase persistence
  assert.equal(guestDemoMod.GUEST_SAMPLE_CHANNELS.length, 4);
  assert.ok(guestDemoMod.GUEST_SAMPLE_THREADS.length >= 4);
  assert.ok(guestDemoMod.GUEST_SAMPLE_ANNOUNCEMENTS.length >= 2);
  assert.ok(guestDemoMod.GUEST_SAMPLE_POLLS.length >= 2);
  assert.ok(guestDemoMod.GUEST_SAMPLE_EVENTS.length >= 2);
  assert.equal(
    guestDemoMod.GUEST_READONLY_NOTICE,
    'Sign in with a verified school account to post or submit.',
  );

  // 4. Shell banner, entry/exit controls, and read-only mutation disabling invariants
  assert.equal(typeof shellMod.DashboardShell, 'function');
  const shellSrc = fs
    .readFileSync(
      path.resolve(process.cwd(), 'src/components/layout/DashboardShell.tsx'),
      'utf8',
    )
    .replace(/\s+/g, ' ');
  assert.equal(
    shellSrc.includes(
      'Guest Preview Mode — Sample campus data only. Sign in with your School ID to submit or view real records.',
    ),
    true,
  );
  assert.equal(shellSrc.includes('Sign In / Exit Guest Mode'), true);

  const guestCtxSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/context/GuestModeContext.tsx'),
    'utf8',
  );
  assert.equal(guestCtxSrc.includes('if (session && isGuestRequested)'), true);
  assert.equal(guestCtxSrc.includes('enterGuestMode'), true);
  assert.equal(guestCtxSrc.includes('exitGuestMode'), true);

  const trackerSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/lib/analyticsTracker.ts'),
    'utf8',
  );
  assert.equal(trackerSrc.includes('school_id'), false);
  assert.equal(trackerSrc.includes('user_role'), false);
  assert.equal(trackerSrc.includes('Authorization: `Bearer ${params.bearerToken}`'), true);

  const appSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/App.tsx'),
    'utf8',
  );
  assert.equal(appSrc.includes('isGuestMode'), true);
  assert.equal(appSrc.includes("eventType: 'page_view'"), true);
});

test('GuestDemoTour renders 4 steps when isGuestMode=true, hides when false or dismissed, and supports stepping/reopening', async () => {
  const themeMod = await server.ssrLoadModule('/src/context/ThemeContext.tsx');
  const authCtxMod = await server.ssrLoadModule('/src/context/AuthContext.tsx');
  const guestCtxMod = await server.ssrLoadModule('/src/context/GuestModeContext.tsx');
  const tourMod = await server.ssrLoadModule('/src/components/guest/GuestDemoTour.tsx');

  // 1. Does NOT render when isGuestMode === false
  const nonGuestHtml = renderToStaticMarkup(
    React.createElement(
      themeMod.ThemeProvider,
      null,
      React.createElement(
        authCtxMod.AuthProvider,
        null,
        React.createElement(
          guestCtxMod.GuestModeProvider,
          { initialGuestRequested: false },
          React.createElement(tourMod.GuestDemoTour, { onNavigate: () => {} }),
        ),
      ),
    ),
  );
  assert.equal(nonGuestHtml, '');

  // 2. Does NOT render when dismissed inside Guest Mode
  const dismissedHtml = renderToStaticMarkup(
    React.createElement(
      themeMod.ThemeProvider,
      null,
      React.createElement(
        authCtxMod.AuthProvider,
        null,
        React.createElement(
          guestCtxMod.GuestModeProvider,
          { initialGuestRequested: true, initialTourDismissed: true },
          React.createElement(tourMod.GuestDemoTour, { onNavigate: () => {} }),
        ),
      ),
    ),
  );
  assert.equal(dismissedHtml, '');

  // 3. Renders all 4 steps cleanly when isGuestMode === true
  const expectedTitles = [
    'Campus Workspace',
    'School Community',
    'Relay AI Assistant',
    'Private Support &amp; Reporting',
  ];
  const expectedTargetIds = [
    'tour-dashboard-metrics',
    'nav-community',
    'nav-relay-ai',
    'nav-grievances',
  ];

  for (let i = 0; i < 4; i += 1) {
    assert.equal(guestCtxMod.GUEST_TOUR_STEPS[i].targetId, expectedTargetIds[i]);
    const stepHtml = renderToStaticMarkup(
      React.createElement(
        themeMod.ThemeProvider,
        null,
        React.createElement(
          authCtxMod.AuthProvider,
          null,
          React.createElement(
            guestCtxMod.GuestModeProvider,
            { initialGuestRequested: true, initialTourStepIndex: i },
            React.createElement(tourMod.GuestDemoTour, { onNavigate: () => {} }),
          ),
        ),
      ),
    );
    assert.equal(stepHtml.includes(`STEP ${i + 1} OF 4`), true);
    assert.equal(stepHtml.includes('ESC to skip'), true);
    assert.equal(stepHtml.includes('Skip Tour'), true);
    assert.equal(stepHtml.includes(expectedTitles[i]), true);
    assert.equal(stepHtml.includes(i === 3 ? 'Finish Tour' : 'Next Step'), true);
  }

  // Spotlight cutout, perimeter guards, and smart anchoring checks
  const rightAnchor = tourMod.computeCoachMarkPosition(
    { top: 180, left: 12, width: 220, height: 34, right: 232, bottom: 214 },
    1280,
    800,
    'nav-community',
  );
  assert.equal(rightAnchor.mode, 'anchored-right');
  assert.equal(rightAnchor.left, 248);

  const belowAnchor = tourMod.computeCoachMarkPosition(
    { top: 140, left: 260, width: 520, height: 110, right: 780, bottom: 250 },
    1280,
    800,
    'tour-dashboard-metrics',
  );
  assert.equal(belowAnchor.mode, 'anchored-below');
  assert.equal(belowAnchor.top, 266);

  const mobileFallback = tourMod.computeCoachMarkPosition(
    { top: 140, left: 16, width: 320, height: 90, right: 336, bottom: 230 },
    390,
    844,
    'tour-dashboard-metrics',
  );
  assert.equal(mobileFallback.mode, 'fallback-bottom');

  const tourSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/guest/GuestDemoTour.tsx'),
    'utf8',
  );
  assert.equal(
    tourSrc.includes('shadow-[0_0_0_9999px_rgba(9,9,11,0.78),0_0_24px_rgba(16,185,129,0.22)]'),
    true,
  );
  assert.equal(tourSrc.includes('slate-'), false);
  assert.equal(tourSrc.includes('cyan-'), false);
  assert.equal(tourSrc.includes('guest-spotlight-cutout'), true);
  assert.equal(tourSrc.includes("event.key === 'Escape'"), true);
  assert.equal(tourSrc.includes('aria-hidden="true"\n          className="pointer-events-none fixed inset-0 z-40'), true);

  assert.equal(
    tourMod.areTargetRectsEqual(
      { top: 10, left: 20, width: 100, height: 40, right: 120, bottom: 50 },
      { top: 10.2, left: 19.8, width: 100, height: 40, right: 120, bottom: 50 },
    ),
    true,
  );
  assert.equal(
    tourMod.areTargetRectsEqual(
      { top: 10, left: 20, width: 100, height: 40, right: 120, bottom: 50 },
      null,
    ),
    false,
  );

  // Mount DashboardShell + GuestDemoTour with zero DOM targets (missing/0x0 fallback)
  const devCtxMod = await server.ssrLoadModule('/src/context/DevPreviewContext.tsx');
  const shellMod = await server.ssrLoadModule('/src/components/layout/DashboardShell.tsx');
  const dashboardMod = await server.ssrLoadModule('/src/pages/DashboardPage.tsx');

  const guestShellHtml = renderToStaticMarkup(
    React.createElement(
      themeMod.ThemeProvider,
      null,
      React.createElement(
        authCtxMod.AuthProvider,
        null,
        React.createElement(
          guestCtxMod.GuestModeProvider,
          { initialGuestRequested: true },
          React.createElement(
            devCtxMod.DevPreviewProvider,
            null,
            React.createElement(
              shellMod.DashboardShell,
              { activeRoute: 'dashboard', onNavigate: () => {} },
              React.createElement(dashboardMod.DashboardPage, {
                onNavigate: () => {},
              }),
            ),
          ),
        ),
      ),
    ),
  );
  assert.equal(guestShellHtml.includes('Guest Campus Preview'), true);
  assert.equal(guestShellHtml.includes('STEP 1 OF 4'), true);
  assert.equal(guestShellHtml.includes('Sign In / Exit Guest Mode'), true);
  assert.equal(guestShellHtml.includes('pointer-events-none fixed inset-0 z-40'), true);
  assert.equal(guestShellHtml.includes('pointer-events-auto fixed inset-0'), false);
  // Only the coach-mark popover <aside> uses pointer-events-auto inside rendered GuestDemoTour
  const tourAsideSection = guestShellHtml.slice(guestShellHtml.indexOf('aria-live="polite"'));
  assert.equal((tourAsideSection.match(/pointer-events-auto/g) ?? []).length, 1);

  const dashboardSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/pages/DashboardPage.tsx'),
    'utf8',
  );
  assert.equal(dashboardSrc.includes('data-tour-id="tour-dashboard-metrics"'), true);

  const sidebarSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/layout/Sidebar.tsx'),
    'utf8',
  );
  assert.equal(sidebarSrc.includes('data-tour-id={`nav-${item.id}`}'), true);

  // 4. Stepping forward, backward, dismissing, and reopening via restartTour() transitions accurately
  let tourState = { stepIndex: 0, isDismissed: false };
  tourState = guestCtxMod.reduceGuestTourState(tourState, { type: 'next' });
  assert.deepEqual(tourState, { stepIndex: 1, isDismissed: false });
  assert.equal(
    guestCtxMod.GUEST_TOUR_STEPS[tourState.stepIndex].routeId,
    'community',
  );

  tourState = guestCtxMod.reduceGuestTourState(tourState, { type: 'next' });
  assert.equal(
    guestCtxMod.GUEST_TOUR_STEPS[tourState.stepIndex].routeId,
    'relay-ai',
  );

  tourState = guestCtxMod.reduceGuestTourState(tourState, { type: 'next' });
  assert.equal(
    guestCtxMod.GUEST_TOUR_STEPS[tourState.stepIndex].routeId,
    'grievances',
  );

  tourState = guestCtxMod.reduceGuestTourState(tourState, { type: 'prev' });
  assert.deepEqual(tourState, { stepIndex: 2, isDismissed: false });

  tourState = guestCtxMod.reduceGuestTourState(tourState, { type: 'dismiss' });
  assert.equal(tourState.isDismissed, true);

  tourState = guestCtxMod.reduceGuestTourState(tourState, { type: 'restart' });
  assert.deepEqual(tourState, { stepIndex: 0, isDismissed: false });
  assert.equal(
    guestCtxMod.GUEST_TOUR_STEPS[tourState.stepIndex].routeId,
    'dashboard',
  );

  const shellSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/layout/DashboardShell.tsx'),
    'utf8',
  );
  assert.equal(shellSrc.includes('Demo Tour'), true);
  assert.equal(shellSrc.includes('restartTour'), true);
  assert.equal(shellSrc.includes('<GuestDemoTour'), true);
});

test('Guest Mode One-Click Role Switcher adapts permissions, navigation, UI, and read-only pages cleanly', async () => {
  const themeMod = await server.ssrLoadModule('/src/context/ThemeContext.tsx');
  const authCtxMod = await server.ssrLoadModule('/src/context/AuthContext.tsx');
  const guestCtxMod = await server.ssrLoadModule('/src/context/GuestModeContext.tsx');
  const devCtxMod = await server.ssrLoadModule('/src/context/DevPreviewContext.tsx');
  const shellMod = await server.ssrLoadModule('/src/components/layout/DashboardShell.tsx');
  const casePageMod = await server.ssrLoadModule('/src/pages/CaseManagementPage.tsx');
  const sessionsPageMod = await server.ssrLoadModule('/src/pages/SupportSessionsPage.tsx');
  const insightsPageMod = await server.ssrLoadModule('/src/pages/InsightsPage.tsx');
  const usersPageMod = await server.ssrLoadModule('/src/pages/UsersManagementPage.tsx');
  const guestDemoMod = await server.ssrLoadModule('/src/lib/guestDemoData.ts');

  // 1. Dynamic permissions and strict super-admin / platform lockouts per guest role
  const makeGuestPerms = (role) => ({
    role,
    canAccessGrievances: true,
    isSuperAdmin: true,
    isActive: true,
    isGuest: true,
  });

  // Student guest role
  const studentGuestPerms = makeGuestPerms('student');
  assert.equal(permissionsMod.canAccessRoute('case-management', studentGuestPerms), false);
  assert.equal(permissionsMod.canAccessRoute('support-sessions', studentGuestPerms), false);
  assert.equal(permissionsMod.canAccessRoute('insights', studentGuestPerms), false);
  assert.equal(permissionsMod.canAccessRoute('users', studentGuestPerms), false);
  assert.equal(permissionsMod.canAccessRoute('platform-insights', studentGuestPerms), false);

  // Teacher guest role
  const teacherGuestPerms = makeGuestPerms('teacher');
  assert.equal(permissionsMod.canAccessRoute('case-management', teacherGuestPerms), true);
  assert.equal(permissionsMod.canAccessRoute('support-sessions', teacherGuestPerms), true);
  assert.equal(permissionsMod.canAccessRoute('insights', teacherGuestPerms), false);
  assert.equal(permissionsMod.canAccessRoute('users', teacherGuestPerms), false);
  assert.equal(permissionsMod.canAccessRoute('platform-insights', teacherGuestPerms), false);
  assert.equal(permissionsMod.canAccessRoute('schools', teacherGuestPerms), false);

  // Principal guest role
  const principalGuestPerms = makeGuestPerms('principal');
  assert.equal(permissionsMod.canAccessRoute('case-management', principalGuestPerms), true);
  assert.equal(permissionsMod.canAccessRoute('support-sessions', principalGuestPerms), true);
  assert.equal(permissionsMod.canAccessRoute('insights', principalGuestPerms), true);
  assert.equal(permissionsMod.canAccessRoute('users', principalGuestPerms), true);
  assert.equal(permissionsMod.canAccessRoute('platform-insights', principalGuestPerms), false);
  assert.equal(permissionsMod.canAccessRoute('schools', principalGuestPerms), false);
  assert.equal(permissionsMod.canAccessRoute('academic-years', principalGuestPerms), false);

  // 2. Sidebar navigation updates dynamically per guest preview role without super-admin items
  const studentGuestNav = navigationMod.getNavigationForPermissions(studentGuestPerms).map((n) => n.id);
  const teacherGuestNav = navigationMod.getNavigationForPermissions(teacherGuestPerms).map((n) => n.id);
  const principalGuestNav = navigationMod.getNavigationForPermissions(principalGuestPerms).map((n) => n.id);

  assert.equal(studentGuestNav.includes('case-management'), false);
  assert.equal(teacherGuestNav.includes('case-management'), true);
  assert.equal(teacherGuestNav.includes('support-sessions'), true);
  assert.equal(teacherGuestNav.includes('insights'), false);
  assert.equal(principalGuestNav.includes('insights'), true);
  assert.equal(principalGuestNav.includes('users'), true);
  assert.equal(principalGuestNav.includes('platform-insights'), false);
  assert.equal(principalGuestNav.includes('schools'), false);

  // 3. Security invariants in hooks/useWorkspaceIdentity.ts and GuestModeContext.tsx
  const hookSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/hooks/useWorkspaceIdentity.ts'),
    'utf8',
  );
  assert.equal(hookSrc.includes('guestPreviewRole'), true);
  assert.equal(hookSrc.includes('canMutateRealData: false'), true);
  assert.equal(hookSrc.includes('isSuperAdmin: false'), true);

  const guestCtxSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/context/GuestModeContext.tsx'),
    'utf8',
  );
  assert.equal(guestCtxSrc.includes('VALID_GUEST_ROLES'), true);
  assert.equal(guestCtxSrc.includes("setGuestPreviewRoleState('student')"), true);

  // 4. SSR verification of DashboardShell role switcher banner + Sidebar visitor badge across all 3 roles
  const renderGuestView = (role, element) =>
    renderToStaticMarkup(
      React.createElement(
        themeMod.ThemeProvider,
        null,
        React.createElement(
          authCtxMod.AuthProvider,
          null,
          React.createElement(
            guestCtxMod.GuestModeProvider,
            { initialGuestRequested: true, initialGuestPreviewRole: role },
            React.createElement(devCtxMod.DevPreviewProvider, null, element),
          ),
        ),
      ),
    );

  for (const [role, expectedLabel] of [
    ['student', 'Guest Visitor · Student'],
    ['teacher', 'Guest Visitor · Teacher'],
    ['principal', 'Guest Visitor · Principal'],
  ]) {
    const shellHtml = renderGuestView(
      role,
      React.createElement(
        shellMod.DashboardShell,
        { activeRoute: 'dashboard', onNavigate: () => {} },
        React.createElement('div', null, 'Sample workspace body'),
      ),
    );
    assert.equal(shellHtml.includes('Viewing as:'), true);
    assert.equal(shellHtml.includes(expectedLabel), true);
    assert.equal(shellHtml.includes('Platform Insights'), false);
  }

  // 5. Read-only sample pages render safely without Supabase access errors
  const teacherCaseHtml = renderGuestView('teacher', React.createElement(casePageMod.CaseManagementPage));
  assert.equal(teacherCaseHtml.includes('Permission Required'), false);
  assert.equal(teacherCaseHtml.includes('Case Notes'), true);
  assert.equal(teacherCaseHtml.includes('Sample case notes preview'), false);

  const principalSessionsHtml = renderGuestView('principal', React.createElement(sessionsPageMod.SupportSessionsPage));
  assert.equal(principalSessionsHtml.includes(guestDemoMod.GUEST_READONLY_NOTICE), true);

  const principalInsightsHtml = renderGuestView('principal', React.createElement(insightsPageMod.InsightsPage));
  assert.equal(principalInsightsHtml.includes('Authentication required'), false);
  assert.equal(principalInsightsHtml.includes('Engagement Breakdown'), true);
  assert.equal(principalInsightsHtml.includes('Sample campus insights preview'), false);

  const principalUsersHtml = renderGuestView('principal', React.createElement(usersPageMod.UsersManagementPage));
  assert.equal(principalUsersHtml.includes('Restricted'), false);
  assert.equal(principalUsersHtml.includes('User Management'), true);
  assert.equal(principalUsersHtml.includes('Sample classroom join passes'), false);

  assert.ok(guestDemoMod.GUEST_SAMPLE_CASE_NOTES.length >= 2);
  assert.ok(guestDemoMod.GUEST_SAMPLE_SUPPORT_SESSIONS.length >= 2);
  assert.ok(guestDemoMod.GUEST_SAMPLE_DIRECTORY_PROFILES.length >= 3);
});

test('Class Join Codes & QR migration, vector QR encoder, User Management modal, Guest preview, and /register invite flow work cleanly', async () => {
  // 1. Migration 0014 schema, constraints, RLS isolation, and redeem RPC invariants
  const inviteSql = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/202612130014_class_join_invites.sql'),
    'utf8',
  );
  assert.equal(inviteSql.includes('CREATE TABLE IF NOT EXISTS public.school_invite_codes'), true);
  assert.equal(inviteSql.includes("assigned_role TEXT NOT NULL DEFAULT 'student'"), true);
  assert.equal(inviteSql.includes("CHECK (assigned_role = 'student')"), true);
  assert.equal(inviteSql.includes('CHECK (max_uses BETWEEN 1 AND 500)'), true);
  assert.equal(inviteSql.includes('used_count >= 0 AND used_count <= max_uses'), true);
  assert.equal(inviteSql.includes('ALTER TABLE public.school_invite_codes ENABLE ROW LEVEL SECURITY'), true);
  assert.equal(inviteSql.includes('REVOKE ALL ON TABLE public.school_invite_codes FROM PUBLIC, anon'), true);
  assert.equal(inviteSql.includes('public.is_school_admin(school_id)'), true);
  assert.equal(inviteSql.includes('CREATE OR REPLACE FUNCTION public.redeem_school_invite_code(p_code TEXT)'), true);
  assert.equal(inviteSql.includes('IF v_user_id IS NULL THEN'), true);
  assert.equal(inviteSql.includes('SET used_count = used_count + 1'), true);
  assert.equal(
    inviteSql.includes('GRANT EXECUTE ON FUNCTION public.redeem_school_invite_code(TEXT) TO authenticated'),
    true,
  );
  assert.equal(inviteSql.includes('CREATE OR REPLACE FUNCTION public.preview_school_invite_code(p_code TEXT)'), true);

  // 2. Deterministic vector QR generator & inviteCode service helpers
  const qrMod = await server.ssrLoadModule('/src/lib/qrCode.ts');
  const inviteSvcMod = await server.ssrLoadModule('/src/services/inviteCode.service.ts');

  const url = inviteSvcMod.buildInviteJoinUrl('SPS-8B49', 'https://standcore.school');
  assert.equal(url, 'https://standcore.school/register?invite=SPS-8B49');

  // Localhost / 127.0.0.1 / headless origins must never leak localhost:5173 into QR codes
  assert.equal(
    inviteSvcMod.buildInviteJoinUrl('DEM-E8MP'),
    'https://standcoreai.vercel.app/register?invite=DEM-E8MP',
  );
  assert.equal(
    inviteSvcMod.buildInviteJoinUrl('DEM-E8MP', 'http://localhost:5173'),
    'https://standcoreai.vercel.app/register?invite=DEM-E8MP',
  );
  assert.equal(
    inviteSvcMod.buildInviteJoinUrl('DEM-E8MP', 'http://127.0.0.1:5173'),
    'https://standcoreai.vercel.app/register?invite=DEM-E8MP',
  );
  assert.equal(
    inviteSvcMod.resolvePublicAppUrl(
      { origin: 'https://standcoreai.vercel.app', hostname: 'standcoreai.vercel.app' },
      'https://custom.campus.edu/',
    ),
    'https://custom.campus.edu',
  );

  const svgA = qrMod.buildQrSvgData(url);
  const svgB = qrMod.buildQrSvgData(url);
  assert.equal(svgA.pathData, svgB.pathData);
  assert.ok(svgA.size >= 29);
  assert.equal(svgA.modules[0][0], true); // Top-left finder corner
  assert.equal(svgA.modules[0][svgA.size - 1], true); // Top-right finder corner
  assert.equal(svgA.modules[svgA.size - 1][0], true); // Bottom-left finder corner
  assert.ok(svgA.pathData.length > 200);

  const generated = inviteSvcMod.generateRandomClassInviteCode('SCH-SPS');
  assert.match(generated, /^SPS-[A-Z2-9]{4}$/);
  assert.equal(inviteSvcMod.isValidInviteCodeFormat(generated), true);

  assert.equal(
    inviteSvcMod.getInviteComputedStatus({
      is_active: true,
      expires_at: '2099-01-01T00:00:00Z',
      used_count: 10,
      max_uses: 45,
    }),
    'active',
  );
  assert.equal(
    inviteSvcMod.getInviteComputedStatus({
      is_active: false,
      expires_at: '2099-01-01T00:00:00Z',
      used_count: 10,
      max_uses: 45,
    }),
    'revoked',
  );
  assert.equal(
    inviteSvcMod.getInviteComputedStatus({
      is_active: true,
      expires_at: '2020-01-01T00:00:00Z',
      used_count: 10,
      max_uses: 45,
    }),
    'expired',
  );
  assert.equal(
    inviteSvcMod.getInviteComputedStatus({
      is_active: true,
      expires_at: '2099-01-01T00:00:00Z',
      used_count: 45,
      max_uses: 45,
    }),
    'full',
  );

  // 3. UsersManagementPage Class Join Codes & QR tab + QR Pass Modal in Guest Mode (Principal)
  const themeMod = await server.ssrLoadModule('/src/context/ThemeContext.tsx');
  const authCtxMod = await server.ssrLoadModule('/src/context/AuthContext.tsx');
  const guestCtxMod = await server.ssrLoadModule('/src/context/GuestModeContext.tsx');
  const devCtxMod = await server.ssrLoadModule('/src/context/DevPreviewContext.tsx');
  const usersPageMod = await server.ssrLoadModule('/src/pages/UsersManagementPage.tsx');
  const signInMod = await server.ssrLoadModule('/src/pages/auth/SignInPage.tsx');
  const guestDemoMod = await server.ssrLoadModule('/src/lib/guestDemoData.ts');

  const wrapGuestPrincipal = (node) =>
    renderToStaticMarkup(
      React.createElement(
        themeMod.ThemeProvider,
        null,
        React.createElement(
          authCtxMod.AuthProvider,
          null,
          React.createElement(
            guestCtxMod.GuestModeProvider,
            { initialGuestRequested: true, initialGuestPreviewRole: 'principal' },
            React.createElement(devCtxMod.DevPreviewProvider, null, node),
          ),
        ),
      ),
    );

  const tabHtml = wrapGuestPrincipal(
    React.createElement(usersPageMod.UsersManagementPage, {
      initialTab: 'Class Join Codes & QR',
    }),
  );
  assert.equal(tabHtml.includes('Generate New Class Join Code'), true);
  assert.equal(tabHtml.includes('Active Class Codes Overview'), true);
  assert.equal(tabHtml.includes('SPS-8B49'), true);
  assert.equal(tabHtml.includes('Grade 8-B Computer Science'), true);
  assert.equal(tabHtml.includes('28 / 45 claimed'), true);
  assert.equal(tabHtml.includes('View QR Pass'), true);
  assert.equal(tabHtml.includes('Copy Link'), true);
  assert.equal(tabHtml.includes(guestDemoMod.GUEST_READONLY_NOTICE), true);
  assert.ok(guestDemoMod.GUEST_SAMPLE_INVITE_CODES.length >= 3);

  const modalHtml = wrapGuestPrincipal(
    React.createElement(usersPageMod.UsersManagementPage, {
      initialTab: 'Class Join Codes & QR',
      initialOpenInviteId: 'guest-inv-1',
    }),
  );
  assert.equal(modalHtml.includes('Class Join Pass'), true);
  assert.equal(modalHtml.includes('JOIN CODE: SPS-8B49'), true);
  assert.equal(modalHtml.includes('Print Pass / Project to Board'), true);
  assert.equal(modalHtml.includes('role="img"'), true);
  assert.equal(modalHtml.includes('will pre-fill automatically'), true);

  // 4. Student /register?invite=SPS-8B49 prefill, verified badge, and locked invite input
  const registerInviteHtml = renderToStaticMarkup(
    React.createElement(
      themeMod.ThemeProvider,
      null,
      React.createElement(
        authCtxMod.AuthProvider,
        null,
        React.createElement(
          guestCtxMod.GuestModeProvider,
          null,
          React.createElement(
            devCtxMod.DevPreviewProvider,
            null,
            React.createElement(signInMod.SignInPage, {
              onNavigateForgotPassword: () => {},
              initialMode: 'signup',
              initialInviteCode: 'SPS-8B49',
              initialInvitePreview: {
                code: 'SPS-8B49',
                school_id: 'school-1',
                school_code: 'SCH-SPS',
                school_name: 'Silverline Prestige School',
                label: 'Grade 8-B Computer Science',
                grade_level: 'Grade 8',
                section: 'Section B',
              },
            }),
          ),
        ),
      ),
    ),
  );
  assert.equal(registerInviteHtml.includes('Create Your Student Account'), true);
  assert.equal(registerInviteHtml.includes('Class Join Code (Auto-filled)'), true);
  assert.equal(registerInviteHtml.includes('Silverline Prestige School'), true);
  assert.equal(registerInviteHtml.includes('Grade 8 - Section B'), true);
  assert.equal(registerInviteHtml.includes('Verified Classroom Code'), true);
  assert.equal(registerInviteHtml.includes('value="SPS-8B49"'), true);
});

test('Register a School onboarding Edge Function invariants, validation, and /register UI toggle work cleanly', async () => {
  // 1. Edge Function validation, rollback, and principal privilege invariants
  const edgeFnSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/functions/register-school-workspace/index.ts'),
    'utf8',
  );
  assert.equal(edgeFnSrc.includes('SCHOOL_CODE_REGEX = /^[A-Z0-9-]{4,16}$/'), true);
  assert.equal(edgeFnSrc.includes("status: 'active'"), true);
  assert.equal(edgeFnSrc.includes('email_confirm: true'), true);
  assert.equal(edgeFnSrc.includes("role: 'principal'"), true);
  assert.equal(edgeFnSrc.includes("account_status: 'active'"), true);
  assert.equal(edgeFnSrc.includes('is_super_admin: false'), true);
  assert.equal(edgeFnSrc.includes("from('schools').delete().eq('id', newSchool.id)"), true);
  assert.equal(edgeFnSrc.includes('admin.deleteUser(createdAuth.user.id)'), true);

  // 2. Service validation helpers
  assert.equal(authServiceMod.validateSchoolCodeFormat('SCH-SPS'), null);
  assert.notEqual(authServiceMod.validateSchoolCodeFormat('ab'), null);
  assert.notEqual(authServiceMod.validateSchoolCodeFormat('BAD CODE!'), null);

  const invalidWorkspaceRes = await authServiceMod.registerSchoolWorkspace({
    schoolName: 'Silverline School',
    schoolCode: 'BAD!',
    fullName: 'Dr. Ananya Rao',
    email: 'principal@silverline.edu',
    password: 'Password123',
  });
  assert.notEqual(invalidWorkspaceRes.error, null);

  // 3. UI toggle & Register a School form rendering
  const themeMod = await server.ssrLoadModule('/src/context/ThemeContext.tsx');
  const authCtxMod = await server.ssrLoadModule('/src/context/AuthContext.tsx');
  const guestCtxMod = await server.ssrLoadModule('/src/context/GuestModeContext.tsx');
  const devCtxMod = await server.ssrLoadModule('/src/context/DevPreviewContext.tsx');
  const signInMod = await server.ssrLoadModule('/src/pages/auth/SignInPage.tsx');

  const renderAuth = (props) =>
    renderToStaticMarkup(
      React.createElement(
        themeMod.ThemeProvider,
        null,
        React.createElement(
          authCtxMod.AuthProvider,
          null,
          React.createElement(
            guestCtxMod.GuestModeProvider,
            null,
            React.createElement(
              devCtxMod.DevPreviewProvider,
              null,
              React.createElement(signInMod.SignInPage, {
                onNavigateForgotPassword: () => {},
                ...props,
              }),
            ),
          ),
        ),
      ),
    );

  const studentRegisterHtml = renderAuth({ initialMode: 'signup' });
  assert.equal(studentRegisterHtml.includes('Join as Student'), true);
  assert.equal(studentRegisterHtml.includes('Register a School'), true);
  assert.equal(studentRegisterHtml.includes('Create Student Account'), true);

  const schoolRegisterHtml = renderAuth({
    initialMode: 'signup',
    initialRegisterTrack: 'school',
  });
  assert.equal(schoolRegisterHtml.includes('Register a School'), true);
  assert.equal(schoolRegisterHtml.includes('School Name'), true);
  assert.equal(schoolRegisterHtml.includes('School Code'), true);
  assert.equal(schoolRegisterHtml.includes('Principal Full Name'), true);
  assert.equal(schoolRegisterHtml.includes('Work Email'), true);
  assert.equal(schoolRegisterHtml.includes('Create School Workspace'), true);
});

test('Migration 0015 safely handles workspace_onboarding in handle_new_auth_user without exposing client privilege escalation', async () => {
  const hotfixSql = fs.readFileSync(
    path.resolve(
      process.cwd(),
      'supabase/migrations/202612130015_fix_handle_new_auth_user_principal_onboarding.sql',
    ),
    'utf8',
  );
  assert.equal(hotfixSql.includes('CREATE SEQUENCE IF NOT EXISTS public.student_user_id_seq START WITH 1001'), true);
  assert.equal(hotfixSql.includes("raw_user_meta_data ->> 'workspace_onboarding'"), true);
  assert.equal(hotfixSql.includes('IF is_workspace_onboarding THEN'), true);
  assert.equal(hotfixSql.includes("'student'::public.user_role"), true);
  assert.equal(hotfixSql.includes("'pending'::public.account_status"), true);
  assert.equal(hotfixSql.includes('requested_invite_code'), true);
  assert.equal(hotfixSql.includes("SET used_count = used_count + 1"), true);

  const edgeFnSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/functions/register-school-workspace/index.ts'),
    'utf8',
  );
  assert.equal(edgeFnSrc.includes('workspace_onboarding: true'), true);
  assert.equal(edgeFnSrc.includes('[register-school-workspace] auth createUser failed'), true);
});

test('Authenticated principal sees School Directory in sidebar and passes UsersManagementPage access gate', async () => {
  const principalPerms = permissionsMod.buildPermissionContext(
    makeProfile({ role: 'principal', can_access_grievances: true }),
  );
  assert.equal(permissionsMod.canAccessRoute('users', principalPerms), true);
  const principalNav = navigationMod.getNavigationForPermissions(principalPerms);
  assert.equal(
    principalNav.some((item) => item.id === 'users' && item.label === 'School Directory' && item.path === '/users'),
    true,
  );

  const usersPageMod = await server.ssrLoadModule('/src/pages/UsersManagementPage.tsx');
  assert.equal(
    usersPageMod.hasUsersManagementAccess({ activeRole: 'principal', isPlatformSuperAdmin: false }),
    true,
  );
  assert.equal(
    usersPageMod.hasUsersManagementAccess({ activeRole: 'administrator', isPlatformSuperAdmin: false }),
    true,
  );
  assert.equal(
    usersPageMod.hasUsersManagementAccess({ activeRole: 'student', isPlatformSuperAdmin: false }),
    false,
  );
  assert.equal(
    usersPageMod.hasUsersManagementAccess({ activeRole: 'teacher', isPlatformSuperAdmin: false }),
    false,
  );
  assert.equal(
    usersPageMod.hasUsersManagementAccess({ activeRole: 'counsellor', isPlatformSuperAdmin: false }),
    false,
  );

  const usersPageSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/pages/UsersManagementPage.tsx'),
    'utf8',
  );
  assert.equal(usersPageSrc.includes('isGuestMode && activeRole === \'principal\''), false);
});

test('signUp emailRedirectTo and password reset use non-localhost public app URL', () => {
  const authSvcSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/auth.service.ts'),
    'utf8',
  );
  assert.equal(authSvcSrc.includes('${resolvePublicAppUrl()}/dashboard'), true);
  assert.equal(authSvcSrc.includes('${resolvePublicAppUrl()}/reset-password'), true);
  assert.equal(authSvcSrc.includes('window.location.origin'), false);

  assert.equal(
    authServiceMod.buildAuthRedirectUrl('/dashboard'),
    'https://standcoreai.vercel.app/dashboard',
  );
  assert.equal(
    authServiceMod.buildAuthRedirectUrl('/dashboard', 'http://localhost:5173'),
    'https://standcoreai.vercel.app/dashboard',
  );
  assert.equal(
    authServiceMod.buildAuthRedirectUrl('/reset-password', 'http://localhost:3000'),
    'https://standcoreai.vercel.app/reset-password',
  );
  assert.equal(
    authServiceMod.buildAuthRedirectUrl('/dashboard', 'https://custom.standcore.edu'),
    'https://custom.standcore.edu/dashboard',
  );
});

test('Feature Engagement & Funnel events, zero-PII payload sanitization, migration 0016, and PlatformInsightsPage UI work cleanly', async () => {
  const analyticsSvcMod = await server.ssrLoadModule('/src/services/analytics.service.ts');
  const trackerMod = await server.ssrLoadModule('/src/lib/analyticsTracker.ts');
  const platformInsightsPageMod = await server.ssrLoadModule('/src/pages/PlatformInsightsPage.tsx');

  // 1. All 5 new funnel event types are allowlisted in client, Edge Function, and SQL migration 0016
  const funnelEvents = [
    'relay_ai_interaction',
    'grievance_submitted',
    'signup_completed',
    'login_completed',
    'guest_demo_session',
  ];

  const edgeFnSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/functions/ingest-analytics/index.ts'),
    'utf8',
  );
  const mig0016Sql = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/202612160016_feature_engagement_metrics.sql'),
    'utf8',
  );

  for (const evt of funnelEvents) {
    assert.equal(analyticsSvcMod.ANALYTICS_ALLOWED_EVENT_TYPES.has(evt), true);
    assert.equal(edgeFnSrc.includes(`'${evt}'`), true);
    assert.equal(mig0016Sql.includes(`'${evt}'`), true);
  }

  // 2. Payload builder outputs only sanitized allowlisted keys (zero PII / prompt / grievance fields)
  const sanitized = analyticsSvcMod.buildSanitizedAnalyticsPayload({
    clientSessionToken: '12345678-1234-4123-8123-1234567890ab',
    eventType: 'relay_ai_interaction',
    deviceType: 'desktop',
    routePath: '/relay-ai?secret=ignore#hash',
    isReturning: true,
    prompt: 'MUST_NEVER_BE_SENT',
    title: 'MUST_NEVER_BE_SENT',
    email: 'student@school.edu',
  });
  assert.deepEqual(Object.keys(sanitized).sort(), [
    'client_session_token',
    'device_type',
    'event_type',
    'is_returning',
    'route_path',
  ]);
  assert.equal(sanitized.route_path, '/relay-ai');
  assert.equal(sanitized.is_returning, true);

  // Unknown event type falls back safely
  const fallbackPayload = analyticsSvcMod.buildSanitizedAnalyticsPayload({
    clientSessionToken: '12345678-1234-4123-8123-1234567890ab',
    eventType: 'untrusted_event',
    deviceType: 'mobile',
    routePath: '/dashboard',
  });
  assert.equal(fallbackPayload.event_type, 'page_view');
  assert.equal(fallbackPayload.is_returning, false);

  // 3. Returning browser flag sets sc_returning_browser = '1' cleanly across sessions
  const storeMap = new Map();
  const mockStore = {
    getItem: (k) => storeMap.get(k) ?? null,
    setItem: (k, v) => storeMap.set(k, v),
  };

  const firstSession = trackerMod.getOrRotateDailyAnalyticsSession(
    new Date('2026-12-16T08:00:00Z'),
    mockStore,
  );
  assert.equal(firstSession.isReturning, false);
  assert.equal(storeMap.get(analyticsSvcMod.RETURNING_BROWSER_STORAGE_KEY), '1');

  const secondDaySession = trackerMod.getOrRotateDailyAnalyticsSession(
    new Date('2026-12-17T08:00:00Z'),
    mockStore,
  );
  assert.notEqual(secondDaySession.token, firstSession.token);
  assert.equal(secondDaySession.isReturning, true);

  // 4. Migration 0016 security & non-PII invariants
  assert.equal(mig0016Sql.includes('IF NOT public.is_platform_super_admin()'), true);
  assert.equal(mig0016Sql.includes('FROM public.grievances'), false);
  assert.equal(mig0016Sql.includes('relay_ai_interactions'), true);
  assert.equal(mig0016Sql.includes('grievance_submissions'), true);
  assert.equal(mig0016Sql.includes('successful_signups'), true);
  assert.equal(mig0016Sql.includes('successful_logins'), true);
  assert.equal(mig0016Sql.includes('returning_sessions'), true);
  assert.equal(mig0016Sql.includes('guest_demo_sessions'), true);

  // 5. PlatformInsightsPage engagement metric computation, feed labels, and UI cards
  const engagementRows = platformInsightsPageMod.buildFeatureEngagementRows({
    days_back: 7,
    unique_visitor_sessions: 40,
    total_page_views: 150,
    onboarded_schools: 3,
    active_schools: 2,
    community_activity: 12,
    relay_ai_interactions: 18,
    relay_ai_views: 24,
    grievance_submissions: 5,
    successful_signups: 8,
    successful_logins: 22,
    returning_sessions: 14,
    guest_demo_sessions: 10,
    daily_traffic: [],
    device_breakdown: [],
    route_breakdown: [],
  });
  assert.equal(engagementRows.length, 6);
  const relayRow = engagementRows.find((r) => r.id === 'relay_ai_interactions');
  assert.equal(relayRow?.count, 18);
  assert.equal(relayRow?.context, '75% of 24 /relay-ai views');
  const returningRow = engagementRows.find((r) => r.id === 'returning_sessions');
  assert.equal(returningRow?.count, 14);
  assert.equal(returningRow?.context, '35% repeat browser sessions');

  assert.equal(
    platformInsightsPageMod.formatEventFeedLabel('relay_ai_interaction', '/relay-ai'),
    'Used Relay AI assistant',
  );
  assert.equal(
    platformInsightsPageMod.formatEventFeedLabel('grievance_submitted', '/grievances'),
    'Submitted a campus grievance',
  );
  assert.equal(
    platformInsightsPageMod.formatEventFeedLabel('signup_completed', '/register'),
    'Completed account registration',
  );
  assert.equal(
    platformInsightsPageMod.formatEventFeedLabel('login_completed', '/login'),
    'Signed in to workspace',
  );
  assert.equal(
    platformInsightsPageMod.formatEventFeedLabel('guest_demo_session', '/dashboard'),
    'Started Guest Mode demo',
  );

  const pageSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/pages/PlatformInsightsPage.tsx'),
    'utf8',
  );
  assert.equal(pageSrc.includes('Feature Engagement &amp; Conversion'), true);
  assert.equal(pageSrc.includes('Relay AI Interactions'), true);
  assert.equal(pageSrc.includes('Successful Sign-Ups'), true);
  assert.equal(pageSrc.includes('Successful Logins'), true);
  assert.equal(pageSrc.includes('Returning Sessions'), true);
  assert.equal(pageSrc.includes('Grievance Submissions'), true);
  assert.equal(pageSrc.includes('Guest Demo Sessions'), true);
});

test('Temporary Platform Config / Security Architecture tab is cleanly removed from Super Admin navigation', () => {
  const superAdminPerms = permissionsMod.buildPermissionContext(
    makeProfile({ role: 'super_admin', school_id: null, is_super_admin: true }),
  );
  const superAdminNav = navigationMod.getNavigationForPermissions(superAdminPerms);
  assert.equal(
    superAdminNav.some(
      (item) =>
        item.id === 'platform-config' ||
        item.label === 'Platform Config' ||
        item.label === 'Security Architecture',
    ),
    false,
  );
  assert.equal(
    fs.existsSync(path.resolve(process.cwd(), 'src/pages/PlatformConfigPage.tsx')),
    false,
  );
});

test('tab focus auth events (SIGNED_IN / TOKEN_REFRESHED) never trigger loading reset or router remount', async () => {
  const authCtxMod = await server.ssrLoadModule('/src/context/AuthContext.tsx');
  const sessionA1 = {
    access_token: 'token-alpha-1',
    user: { id: 'user-111' },
  };
  const sessionA2 = {
    access_token: 'token-alpha-2',
    user: { id: 'user-111' },
  };
  const sessionB1 = {
    access_token: 'token-beta-1',
    user: { id: 'user-222' },
  };

  // 1. Same user + identical token on tab focus SIGNED_IN -> ignore completely
  const focusSameToken = authCtxMod.evaluateAuthStateChange({
    event: 'SIGNED_IN',
    prevSession: sessionA1,
    nextSession: { access_token: 'token-alpha-1', user: { id: 'user-111' } },
    loadedUserId: 'user-111',
    hasLoadedWorkspace: true,
    initialBootComplete: true,
  });
  assert.equal(focusSameToken.decision, 'ignore');
  assert.equal(focusSameToken.userChanged, false);
  assert.equal(focusSameToken.tokenChanged, false);

  // 2. Same user + rotated token on tab focus SIGNED_IN or TOKEN_REFRESHED -> silent session update only
  for (const event of ['SIGNED_IN', 'TOKEN_REFRESHED']) {
    const focusRotated = authCtxMod.evaluateAuthStateChange({
      event,
      prevSession: sessionA1,
      nextSession: sessionA2,
      loadedUserId: 'user-111',
      hasLoadedWorkspace: true,
      initialBootComplete: true,
    });
    assert.equal(focusRotated.decision, 'silent_session_update');
    assert.equal(focusRotated.userChanged, false);
    assert.equal(focusRotated.tokenChanged, true);
  }

  // 3. Guest / unauthenticated null session focus events -> ignore
  const unauthInitial = authCtxMod.evaluateAuthStateChange({
    event: 'INITIAL_SESSION',
    prevSession: null,
    nextSession: null,
    loadedUserId: null,
    hasLoadedWorkspace: true,
    initialBootComplete: true,
  });
  assert.equal(unauthInitial.decision, 'ignore');

  // 4. Genuine new login or user switch -> load_new_session
  const freshLogin = authCtxMod.evaluateAuthStateChange({
    event: 'SIGNED_IN',
    prevSession: null,
    nextSession: sessionA1,
    loadedUserId: null,
    hasLoadedWorkspace: true,
    initialBootComplete: true,
  });
  assert.equal(freshLogin.decision, 'load_new_session');
  assert.equal(freshLogin.userChanged, true);

  const accountSwitch = authCtxMod.evaluateAuthStateChange({
    event: 'SIGNED_IN',
    prevSession: sessionA1,
    nextSession: sessionB1,
    loadedUserId: 'user-111',
    hasLoadedWorkspace: true,
    initialBootComplete: true,
  });
  assert.equal(accountSwitch.decision, 'load_new_session');
  assert.equal(accountSwitch.nextUserId, 'user-222');

  // 5. Real sign-out -> clear_signed_out
  const signedOut = authCtxMod.evaluateAuthStateChange({
    event: 'SIGNED_OUT',
    prevSession: sessionA1,
    nextSession: null,
    loadedUserId: 'user-111',
    hasLoadedWorkspace: true,
    initialBootComplete: true,
  });
  assert.equal(signedOut.decision, 'clear_signed_out');
});

test('Weekly Digest builds defensive 7-day metrics, category shares, oldest open items, and print view', async () => {
  const digestMod = await server.ssrLoadModule('/src/lib/weeklyDigest.ts');
  const digestModalMod = await server.ssrLoadModule('/src/components/insights/WeeklyDigestModal.tsx');
  const now = new Date('2026-12-19T12:00:00Z');

  // 1. Empty / invalid inputs never throw and yield '—' average resolution time
  const emptyReport = digestMod.buildWeeklyDigest({
    schoolName: '',
    grievances: [],
    communityPostsCount7d: -3,
    canAccessGrievances: false,
    now,
  });
  assert.equal(emptyReport.schoolName, 'StandCore Campus');
  assert.equal(emptyReport.totalSubmitted, 0);
  assert.equal(emptyReport.resolvedCount, 0);
  assert.equal(emptyReport.openCount, 0);
  assert.equal(emptyReport.averageResolutionLabel, '—');
  assert.equal(emptyReport.categories.length, 0);
  assert.equal(emptyReport.oldestOpenItems.length, 0);

  // 2. Populated records: past-7-day submitted, resolved duration, category shares, top 5 oldest open
  const sampleGrievances = [
    {
      grievance: {
        id: 'g-res-1',
        tracking_code: 'SC-1001',
        category: 'school_facilities',
        title: 'Broken drinking fountain on Floor 2',
        status: 'resolved',
        created_at: '2026-12-16T08:00:00Z',
        updated_at: '2026-12-16T14:00:00Z',
      },
      history: [
        { new_status: 'resolved', created_at: '2026-12-16T14:00:00Z' },
      ],
    },
    ...[1, 2, 3, 4, 5, 6].map((idx) => ({
      grievance: {
        id: `g-open-${idx}`,
        tracking_code: `SC-200${idx}`,
        category: idx <= 3 ? 'school_facilities' : 'transport_safety',
        title: `Open issue #${idx}`,
        status: idx % 2 === 0 ? 'in_progress' : 'submitted',
        created_at: `2026-12-${10 + idx}T10:00:00Z`,
        updated_at: `2026-12-${10 + idx}T10:00:00Z`,
      },
      history: [],
    })),
    {
      grievance: {
        id: 'g-bad-date',
        tracking_code: 'SC-9999',
        category: 'academic_concerns',
        title: 'Invalid date record',
        status: 'submitted',
        created_at: 'not-a-valid-date',
        updated_at: 'not-a-valid-date',
      },
      history: [],
    },
  ];

  const report = digestMod.buildWeeklyDigest({
    schoolName: 'Silverline Prestige School',
    schoolCode: 'SCH-SPS',
    grievances: sampleGrievances,
    communityPostsCount7d: 4,
    canAccessGrievances: true,
    now,
  });

  assert.equal(report.schoolName, 'Silverline Prestige School');
  assert.equal(report.schoolCode, 'SCH-SPS');
  assert.equal(report.resolvedCount, 1);
  assert.equal(report.averageResolutionLabel, '6.0h');
  assert.equal(report.openCount, 7);
  assert.equal(report.oldestOpenItems.length, 5);
  assert.equal(report.oldestOpenItems[0].trackingCode, 'SC-2001');
  assert.equal(report.totalSubmitted, report.grievancesSubmitted7d + 4);
  assert.ok(report.categories.length >= 1);

  // 3. SSR render verification of WeeklyDigestModal when open
  const themeMod = await server.ssrLoadModule('/src/context/ThemeContext.tsx');
  const authCtxMod = await server.ssrLoadModule('/src/context/AuthContext.tsx');
  const guestCtxMod = await server.ssrLoadModule('/src/context/GuestModeContext.tsx');
  const devCtxMod = await server.ssrLoadModule('/src/context/DevPreviewContext.tsx');

  const html = renderToStaticMarkup(
    React.createElement(
      themeMod.ThemeProvider,
      null,
      React.createElement(
        authCtxMod.AuthProvider,
        null,
        React.createElement(
          guestCtxMod.GuestModeProvider,
          { initialGuestRequested: true, initialGuestPreviewRole: 'principal' },
          React.createElement(
            devCtxMod.DevPreviewProvider,
            null,
            React.createElement(digestModalMod.WeeklyDigestModal, {
              isOpen: true,
              onClose: () => {},
            }),
          ),
        ),
      ),
    ),
  );
  assert.equal(html.includes('Weekly Digest Preview'), true);
  assert.equal(html.includes('Print / Save as PDF'), true);
  assert.equal(html.includes('Top Concerns &amp; Categories (7d)'), true);
  assert.equal(html.includes('Oldest Unresolved Items (Top 5)'), true);
});

test('Web Push client helper, Service Worker, migration 0017 RLS, send-push scaffold, and Settings UI work cleanly', async () => {
  const pushMod = await server.ssrLoadModule('/src/lib/pushNotifications.ts');

  // 1. urlBase64ToUint8Array decodes URL-safe base64 into exact byte array
  const bytes = pushMod.urlBase64ToUint8Array('SGVsbG8td29ybGRf');
  assert.equal(bytes instanceof Uint8Array, true);
  assert.equal(bytes.length, 12);

  // 2. Graceful unsupported fallback in non-browser environment
  assert.equal(pushMod.isWebPushSupported(), false);
  const subResult = await pushMod.subscribeUserToPush('user-123');
  assert.equal(subResult.ok, false);
  assert.equal(subResult.permission, 'unsupported');

  // 3. Service Worker push & notificationclick verification
  const swSrc = fs.readFileSync(path.resolve(process.cwd(), 'public/sw.js'), 'utf8');
  assert.equal(swSrc.includes("addEventListener('push'"), true);
  assert.equal(swSrc.includes("addEventListener('notificationclick'"), true);
  assert.equal(swSrc.includes('showNotification'), true);
  assert.equal(swSrc.includes('matchAll'), true);
  assert.equal(swSrc.includes('openWindow'), true);

  // 4. Migration 0017 RLS invariants
  const mig0017Sql = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/202612190017_push_subscriptions.sql'),
    'utf8',
  );
  assert.equal(mig0017Sql.includes('ENABLE ROW LEVEL SECURITY'), true);
  assert.equal(mig0017Sql.includes('REVOKE ALL ON TABLE public.push_subscriptions FROM PUBLIC, anon'), true);
  assert.equal(mig0017Sql.includes('auth.uid() = user_id'), true);
  assert.equal(mig0017Sql.includes('endpoint text NOT NULL UNIQUE'), true);

  // 5. send-push Edge Function webhook & delivery invariants
  const sendPushSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/functions/send-push/index.ts'),
    'utf8',
  );
  assert.equal(sendPushSrc.includes('VAPID_PUBLIC_KEY'), true);
  assert.equal(sendPushSrc.includes('VAPID_PRIVATE_KEY'), true);
  assert.equal(sendPushSrc.includes('statusCode === 404 || statusCode === 410'), true);
  assert.equal(sendPushSrc.includes('webpush.sendNotification'), true);
  assert.equal(sendPushSrc.includes("tableName === 'announcements' && webhookType === 'INSERT'"), true);
  assert.equal(sendPushSrc.includes("tableName === 'grievances' && webhookType === 'UPDATE'"), true);
  assert.equal(sendPushSrc.includes("tableName === 'community_replies' && webhookType === 'INSERT'"), true);
  assert.equal(sendPushSrc.includes(".in('user_id', targetUserIds)"), true);
  assert.equal(sendPushSrc.includes('sent: 0, skipped: true'), true);
  assert.equal(sendPushSrc.includes("sanitizeInternalUrl('/announcements')"), true);
  assert.equal(sendPushSrc.includes("sanitizeInternalUrl('/grievances')"), true);
  assert.equal(sendPushSrc.includes("sanitizeInternalUrl('/community')"), true);
  assert.equal(sendPushSrc.includes("'/notices'"), false);
  assert.equal(sendPushSrc.includes("'/feed'"), false);

  // 6. SettingsPage SSR renders Enable Push Alerts toggle cleanly
  const themeMod = await server.ssrLoadModule('/src/context/ThemeContext.tsx');
  const authCtxMod = await server.ssrLoadModule('/src/context/AuthContext.tsx');
  const guestCtxMod = await server.ssrLoadModule('/src/context/GuestModeContext.tsx');
  const devCtxMod = await server.ssrLoadModule('/src/context/DevPreviewContext.tsx');
  const settingsMod = await server.ssrLoadModule('/src/pages/SettingsPage.tsx');

  const html = renderToStaticMarkup(
    React.createElement(
      themeMod.ThemeProvider,
      null,
      React.createElement(
        authCtxMod.AuthProvider,
        null,
        React.createElement(
          guestCtxMod.GuestModeProvider,
          { initialGuestRequested: true },
          React.createElement(
            devCtxMod.DevPreviewProvider,
            null,
            React.createElement(settingsMod.SettingsPage),
          ),
        ),
      ),
    ),
  );
  assert.equal(html.includes('Enable Push Alerts'), true);
});

test('Commit 1 design foundation: Inter/JetBrains Mono fonts, 6px desktop scrollbars, sentence-case pills, and Toast stack', async () => {
  const indexHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
  assert.equal(indexHtml.includes('Inter'), true);
  assert.equal(indexHtml.includes('JetBrains+Mono'), true);

  const indexCss = fs.readFileSync(
    path.resolve(process.cwd(), 'src/styles/index.css'),
    'utf8',
  );
  assert.equal(indexCss.includes('"cv02", "cv03", "cv04", "cv11"'), true);
  assert.equal(indexCss.includes('@media (pointer: fine)'), true);
  assert.equal(indexCss.includes('width: 6px;'), true);
  assert.equal(indexCss.includes('@media (hover: hover) and (pointer: fine)'), true);
  assert.equal(indexCss.includes('.sc-page-title'), true);
  assert.equal(indexCss.includes('.sc-surface'), true);
  assert.equal(indexCss.includes('.sc-input'), true);

  const toastCtxMod = await server.ssrLoadModule('/src/context/ToastContext.tsx');
  const toastViewportMod = await server.ssrLoadModule('/src/components/ui/ToastViewport.tsx');

  // ToastViewport renders cleanly with and without ToastProvider (no SSR crash)
  const bareViewportHtml = renderToStaticMarkup(
    React.createElement(toastViewportMod.ToastViewport),
  );
  assert.equal(bareViewportHtml.includes('aria-label="Notifications"'), true);

  const wrappedViewportHtml = renderToStaticMarkup(
    React.createElement(
      toastCtxMod.ToastProvider,
      null,
      React.createElement(toastViewportMod.ToastViewport),
    ),
  );
  assert.equal(wrappedViewportHtml.includes('fixed inset-x-3'), true);

  const toastViewportSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/ui/ToastViewport.tsx'),
    'utf8',
  );
  assert.equal(toastViewportSrc.includes('useReducedMotion'), true);
  assert.equal(toastViewportSrc.includes('FAST_TRANSITION'), true);

  const communitySrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/pages/CommunityPage.tsx'),
    'utf8',
  );
  assert.equal(communitySrc.includes('<Badge variant="emerald">PINNED</Badge>'), false);
  assert.equal(communitySrc.includes('<Badge variant="emerald">Pinned</Badge>'), true);
});

test('Commit 2 navigation & auth craft: CommandPalette filtering/SSR, progressive-disclosure SignIn, and zinc+emerald GuestDemoTour', async () => {
  const themeMod = await server.ssrLoadModule('/src/context/ThemeContext.tsx');
  const authCtxMod = await server.ssrLoadModule('/src/context/AuthContext.tsx');
  const guestCtxMod = await server.ssrLoadModule('/src/context/GuestModeContext.tsx');
  const devCtxMod = await server.ssrLoadModule('/src/context/DevPreviewContext.tsx');
  const cmdMod = await server.ssrLoadModule('/src/components/layout/CommandPalette.tsx');
  const signInMod = await server.ssrLoadModule('/src/pages/auth/SignInPage.tsx');

  // 1. CommandPalette pure filtering & full keyboard handler invariants
  const filtered = cmdMod.filterCommandPaletteItems(
    [
      {
        id: 'action-weekly-digest',
        group: 'Quick Actions',
        label: 'Export Weekly Digest',
        subtitle: 'Open print-ready 7-day summary',
        keywords: 'pdf report',
        onSelect: () => {},
      },
      {
        id: 'theme-dark',
        group: 'Appearance',
        label: 'Theme: Dark',
        subtitle: 'Restrained obsidian workspace',
        onSelect: () => {},
      },
    ],
    'pdf',
  );
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, 'action-weekly-digest');

  const cmdHtml = renderToStaticMarkup(
    React.createElement(
      themeMod.ThemeProvider,
      null,
      React.createElement(
        authCtxMod.AuthProvider,
        null,
        React.createElement(
          guestCtxMod.GuestModeProvider,
          { initialGuestRequested: true },
          React.createElement(
            devCtxMod.DevPreviewProvider,
            null,
            React.createElement(cmdMod.CommandPalette, {
              isOpen: true,
              onClose: () => {},
              activeRoute: 'dashboard',
              onNavigate: () => {},
            }),
          ),
        ),
      ),
    ),
  );
  assert.equal(cmdHtml.includes('role="dialog"'), true);
  assert.equal(cmdHtml.includes('New Community Post'), true);
  assert.equal(cmdHtml.includes('Submit New Grievance'), true);
  assert.equal(cmdHtml.includes('Switch Guest View: Principal'), true);
  assert.equal(cmdHtml.includes('Theme: Dark'), true);

  const cmdSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/layout/CommandPalette.tsx'),
    'utf8',
  );
  assert.equal(cmdSrc.includes("event.key === 'ArrowDown'"), true);
  assert.equal(cmdSrc.includes("event.key === 'ArrowUp'"), true);
  assert.equal(cmdSrc.includes("event.key === 'Enter'"), true);
  assert.equal(cmdSrc.includes("event.key === 'Escape'"), true);
  assert.equal(cmdSrc.includes('useReducedMotion'), true);

  // 2. SignInPage progressive disclosure (Email+Password default, no SCH-TEST clutter) + Guest Demo CTA
  const signInDefaultHtml = renderToStaticMarkup(
    React.createElement(
      themeMod.ThemeProvider,
      null,
      React.createElement(
        authCtxMod.AuthProvider,
        null,
        React.createElement(
          guestCtxMod.GuestModeProvider,
          null,
          React.createElement(
            devCtxMod.DevPreviewProvider,
            null,
            React.createElement(signInMod.SignInPage, {
              onNavigateForgotPassword: () => {},
            }),
          ),
        ),
      ),
    ),
  );
  assert.equal(signInDefaultHtml.includes('id="signin-school-id"'), false);
  assert.equal(signInDefaultHtml.includes('SCH-TEST'), false);
  assert.equal(signInDefaultHtml.includes('Sign in with School ID instead'), true);
  assert.equal(signInDefaultHtml.includes('Explore as Guest'), true);
  assert.equal(signInDefaultHtml.includes('Preview the campus workspace with sample demo data'), true);
  assert.equal(signInDefaultHtml.includes('Principal'), true);

  // 3. TopNav wires CommandPalette trigger cleanly
  const topNavSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/layout/TopNav.tsx'),
    'utf8',
  );
  assert.equal(topNavSrc.includes('<CommandPalette'), true);
  assert.equal(topNavSrc.includes('aria-label="Open command palette"'), true);
});

test('Commit 3 page-by-page polish: flagship hierarchies, no duplicate guest banners, and fine-pointer hover gating', async () => {
  const themeMod = await server.ssrLoadModule('/src/context/ThemeContext.tsx');
  const authCtxMod = await server.ssrLoadModule('/src/context/AuthContext.tsx');
  const guestCtxMod = await server.ssrLoadModule('/src/context/GuestModeContext.tsx');
  const devCtxMod = await server.ssrLoadModule('/src/context/DevPreviewContext.tsx');
  const relayMod = await server.ssrLoadModule('/src/pages/RelayAiPage.tsx');
  const announcementsMod = await server.ssrLoadModule('/src/pages/AnnouncementsPage.tsx');
  const pollsMod = await server.ssrLoadModule('/src/pages/PollsPage.tsx');
  const eventsMod = await server.ssrLoadModule('/src/pages/EventsPage.tsx');
  const communityMod = await server.ssrLoadModule('/src/pages/CommunityPage.tsx');

  const renderGuest = (node) =>
    renderToStaticMarkup(
      React.createElement(
        themeMod.ThemeProvider,
        null,
        React.createElement(
          authCtxMod.AuthProvider,
          null,
          React.createElement(
            guestCtxMod.GuestModeProvider,
            { initialGuestRequested: true },
            React.createElement(devCtxMod.DevPreviewProvider, null, node),
          ),
        ),
      ),
    );

  // 1. No redundant inline GUEST_READONLY_NOTICE paragraph banners inside Guest pages
  const relayHtml = renderGuest(React.createElement(relayMod.RelayAiPage));
  assert.equal(relayHtml.includes('sc-page-title'), true);
  assert.equal(relayHtml.includes('Sample local responses only'), false);

  const annHtml = renderGuest(React.createElement(announcementsMod.AnnouncementsPage));
  assert.equal(annHtml.includes('sc-page-title'), true);
  assert.equal(annHtml.includes('<p class="rounded-md border border-emerald-500/30'), false);

  const pollsHtml = renderGuest(React.createElement(pollsMod.PollsPage));
  assert.equal(pollsHtml.includes('sc-page-title'), true);
  assert.equal(pollsHtml.includes('ACTIVE'), false);

  const eventsHtml = renderGuest(React.createElement(eventsMod.EventsPage));
  assert.equal(eventsHtml.includes('sc-page-title'), true);

  const communityHtml = renderGuest(React.createElement(communityMod.CommunityPage));
  assert.equal(communityHtml.includes('sc-page-title'), true);

  // 2. Flagship pages enforce sc-surface, tabular-nums, sc-hover-actions, and reduced-motion scroll
  const relaySrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/pages/RelayAiPage.tsx'),
    'utf8',
  );
  assert.equal(relaySrc.includes("prefersReducedMotion ? 'auto' : 'smooth'"), true);
  assert.equal(relaySrc.includes('sc-hover-actions'), true);

  const grievanceSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/pages/GrievancesPage.tsx'),
    'utf8',
  );
  assert.equal(grievanceSrc.includes('tabular-nums'), true);
  assert.equal(grievanceSrc.includes('sc-surface'), true);
  assert.equal(grievanceSrc.includes('can_access_grievances'), false);
});
