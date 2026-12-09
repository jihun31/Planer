import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cleanTmp } from '../scripts/clean-tmp.mjs';

test('.tmp cleanup removes only stale entries and keeps app backups and folders still in use', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'planer-clean-tmp-'));
  try {
    const old = (Date.now() - 5 * 24 * 3600e3) / 1000;
    const make = (name, isDir) => {
      const target = path.join(dir, name);
      if (isDir) { fs.mkdirSync(target); fs.writeFileSync(path.join(target, 'a.txt'), 'x'); fs.utimesSync(path.join(target, 'a.txt'), old, old); }
      else fs.writeFileSync(target, 'x');
      fs.utimesSync(target, old, old);
      return target;
    };
    make('app-backups', true);
    make('old-install', true);
    make('old.log', false);
    const active = make('active-check', true);
    fs.writeFileSync(path.join(active, 'fresh.txt'), 'x');
    fs.utimesSync(active, old, old);
    fs.writeFileSync(path.join(dir, 'fresh.log'), 'x');

    assert.deepEqual(cleanTmp({ dir, dryRun: true, log() {} }).sort(), ['old-install', 'old.log']);
    assert.ok(fs.existsSync(path.join(dir, 'old-install')), 'dry run deleted files');
    assert.deepEqual(cleanTmp({ dir, log() {} }).sort(), ['old-install', 'old.log']);
    assert.deepEqual(fs.readdirSync(dir).sort(), ['active-check', 'app-backups', 'fresh.log']);
    assert.deepEqual(cleanTmp({ dir, days: 0, log() {} }).sort(), ['active-check', 'fresh.log']);
    assert.deepEqual(fs.readdirSync(dir), ['app-backups']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
