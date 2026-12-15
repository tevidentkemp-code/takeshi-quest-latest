import fs from 'node:fs';
import assert from 'node:assert/strict';

const meta = JSON.parse(fs.readFileSync('assets/release-metadata.json','utf8'));
const core = fs.readFileSync('src/legacy/quarantine/core-pre-modals.js','utf8');
const css = fs.readFileSync('src/styles/home/start-hero.css','utf8');

assert.equal(meta.schemaVersion,1);
assert.match(meta.currentVersion,/^\d+\.\d+\.\d+$/);
assert(meta.releases.some((row)=>row.releaseId === 'SC-050'),'SC-050 release history must be retained');
assert(Array.isArray(meta.releases) && meta.releases.length >= 20);
assert.equal(meta.releases[0].version,meta.currentVersion);
assert.equal(meta.releases[0].releaseId,meta.currentReleaseId);

// The match walk-on starts the major.feature.tweak numbering era.
const intro = meta.releases.findIndex(row=>row.releaseId === 'MATCH-INTRO-02');
assert(intro >= 0 && meta.releases[intro].version === '3.00.00', 'Keep the first video intro at v3.00.00');
for (let i = intro - 1; i >= 0; i--){
  const { version } = meta.releases[i];
  assert.match(version, /^[1-9]\d*\.\d{2}\.\d{2}$/, 'Use major.XX.XX for public game versions');
  const [major, feature, tweak] = version.split('.').map(Number);
  const [m, f, t] = meta.releases[i+1].version.split('.').map(Number);
  assert(
    (major === m + 1 && feature === 0 && tweak === 0) ||
    (major === m && feature === f + 1 && tweak === 0) ||
    (major === m && feature === f && tweak === t + 1),
    'Check v' + version + ' against the previous release. Increment the game, feature or tweak number and reset lower numbers.'
  );
}

const runningVersionMatch = core.match(/const RUNNING_VERSION = '([^']+)'/);
assert(runningVersionMatch,'running build version constant missing');
assert.equal(runningVersionMatch[1],meta.currentVersion,'running build version must match release metadata at build time');
assert(core.includes('REFRESH APP - UPDATE AVAILABLE'),'update-available VIDE line missing');
assert(core.includes('__sqCheckForAppUpdate'),'update heartbeat missing');
assert(core.includes("cache:'no-store'"),'release metadata fetch must bypass browser cache');

const ids = meta.releases.map((r)=>r.releaseId);
assert.equal(new Set(ids).size,ids.length,'release identifiers must be unique');
for (let i=0;i<meta.releases.length;i++){
  const row=meta.releases[i];
  assert(row.releaseId && row.date && row.title);
  assert(Array.isArray(row.changes) && row.changes.length > 0);
  if (i>0){
    assert(meta.releases[i-1].date >= row.date,'release notes must be newest first');
  }
}

assert(core.includes("./assets/release-metadata.json"));
assert(core.includes("sqReleaseVersionBtn"));
assert(core.includes("__sqOpenReleaseNotes"));
assert(core.includes("window.sqModal"));
assert(core.includes("onBack: function(){}"));
assert(css.includes(".sq-release-version"));
assert(css.includes(".sq-release-notes-body"));
assert(css.includes("overflow-y:auto"));
assert(css.includes(".sq-release-entry.is-current"));

console.log('SC-050 release metadata/static contract PASS:', meta.currentVersion, meta.releases.length, 'entries');
