function hashString(input) {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const combined = (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
  const tail = ((h1 >>> 0) ^ (h2 >>> 0)).toString(16).padStart(8, '0');
  return `${combined}${tail}`.slice(0, 16);
}

export function mount({ root }) {
  const checkboxes = Array.from(root.querySelectorAll('[data-sim-opt]'));
  const dryRunBtn = root.querySelector('[data-sim-dryrun]');
  const driftBtn = root.querySelector('[data-sim-drift]');
  const applyBtn = root.querySelector('[data-sim-apply]');
  const outputEl = root.querySelector('[data-sim-output]');
  const pillEl = root.querySelector('[data-sim-state]');
  const liveEl = root.querySelector('[data-sim-live]');

  let reviewedFingerprint = null;
  let driftNonce = 0;

  function getSelectedKeys() {
    return checkboxes.filter((c) => c.checked).map((c) => c.dataset.simOpt).sort();
  }

  function buildStagedFiles(keys) {
    const files = [];
    if (keys.includes('article')) {
      files.push('upload: _rendered/guides/getting-started.html');
      files.push('upload: content/guides/index.json');
    }
    if (keys.includes('widget')) {
      files.push('upload: _rendered/widgets/theme-studio.a91f4c2e10.js');
      files.push('upload: _rendered/widgets/theme-studio.b38d02e19a.css');
      files.push('upload: site.json (widgets manifest updated)');
    }
    if (keys.includes('include')) {
      files.push('upload: _rendered/page.html (transclusion updated)');
      files.push('upload: _rendered/features/data-ownership.html');
      files.push('upload: _rendered/showcase/agentic-workflow.html');
    }
    if (keys.includes('linkrules')) {
      files.push('upload: _rendered/*.html (rel/target policy refreshed)');
      files.push('upload: root.json + site.json');
    }
    if (driftNonce > 0) {
      files.push(`upload: _rendered/features/edge-runtime.html (unreviewed edit #${driftNonce})`);
    }
    return files;
  }

  function currentFingerprint() {
    const keys = getSelectedKeys();
    return `sha256:${hashString(`${keys.join(',')}|drift:${driftNonce}|site:notopress`)}`;
  }

  function setStatus(label, tone, announcement) {
    if (pillEl) {
      pillEl.textContent = label;
      if (tone) pillEl.dataset.tone = tone;
      else delete pillEl.dataset.tone;
    }
    if (liveEl) liveEl.textContent = announcement;
  }

  function runDryRun() {
    driftNonce = 0;
    const keys = getSelectedKeys();
    const files = buildStagedFiles(keys);
    const fp = currentFingerprint();
    reviewedFingerprint = fp;

    const lines = [
      '$ npm run sync -- notopress --dry-run',
      '[DRY RUN] Read-only mode: zero vault files or remote targets modified.',
      `[TIMING] build.snapshot: 0.14s (ok) | storage.compare: 0.42s (ok)`,
      '',
      files.length > 0 ? `Staged storage operations (${files.length}):` : 'Staged storage operations (0): Vault already in sync.',
      ...files.map((f) => `  • ${f}`),
      '',
      `Composite fingerprint: ${fp}`,
      `Next step: npm run sync -- notopress --expect ${fp}`,
    ];
    if (outputEl) outputEl.textContent = lines.join('\n');
    setStatus('Reviewed plan ready', '', `Dry-run complete. Composite fingerprint ${fp} ready for apply.`);
  }

  function simulateDrift() {
    if (!reviewedFingerprint) runDryRun();
    driftNonce += 1;
    const newFp = currentFingerprint();
    const lines = [
      `[VAULT DRIFT] An unreviewed edit occurred after --dry-run (edit #${driftNonce}).`,
      `Reviewed --expect fingerprint : ${reviewedFingerprint}`,
      `Current vault fingerprint     : ${newFp}`,
      '',
      'Click "2. Apply with --expect" to see NotoPress fail closed before mutating remote storage.',
    ];
    if (outputEl) outputEl.textContent = lines.join('\n');
    setStatus('Unreviewed drift', 'blocked', 'Simulated unreviewed edit after dry-run. Applying with the old fingerprint will now fail closed.');
  }

  function runApply() {
    if (!reviewedFingerprint) {
      runDryRun();
      return;
    }
    const actualFp = currentFingerprint();
    if (actualFp !== reviewedFingerprint) {
      const lines = [
        `$ npm run sync -- notopress --expect ${reviewedFingerprint}`,
        'ERROR: Composite publication fingerprint mismatch — aborting before remote mutation.',
        `  Expected: ${reviewedFingerprint}`,
        `  Actual:   ${actualFp}`,
        '',
        'Zero bytes were uploaded or deleted. Re-run --dry-run to review the new plan.',
      ];
      if (outputEl) outputEl.textContent = lines.join('\n');
      setStatus('Blocked (fail closed)', 'blocked', 'Apply aborted cleanly because the composite fingerprint did not match the reviewed plan.');
      return;
    }

    const files = buildStagedFiles(getSelectedKeys());
    const lines = [
      `$ npm run sync -- notopress --expect ${reviewedFingerprint}`,
      `Verified composite fingerprint: ${actualFp}`,
      `[TIMING] storage.recheck: 0.31s (ok) | storage.sync: 0.64s (ok)`,
      `Applied ${files.length} staged operation${files.length === 1 ? '' : 's'} to remote storage.`,
      'Updated .notopress/full-sync.json advisory timestamp.',
    ];
    if (outputEl) outputEl.textContent = lines.join('\n');
    setStatus('Applied cleanly', 'ok', `Fingerprint verified and ${files.length} staged operations applied to remote storage.`);
  }

  if (dryRunBtn) dryRunBtn.addEventListener('click', runDryRun);
  if (driftBtn) driftBtn.addEventListener('click', simulateDrift);
  if (applyBtn) applyBtn.addEventListener('click', runApply);

  runDryRun();
}
