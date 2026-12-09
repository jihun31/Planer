// 앱 모듈을 그대로 import하되, 그 모듈이 쓰는 Firebase 같은 의존 모듈만 가짜로 바꿔 끼운다.
// 소스 글자에서 import를 지우고 vm으로 돌리던 방식을 대신한다(리팩터링해도 테스트가 실제 모듈을 따라간다).
//
//   const { library } = await importWithFakes('src/features/notes/noteLibraryService.js', {
//     'firebase/firestore': { doc, getDocs, ... },   // 패키지 이름은 그대로
//     '/firebase/config': { db },                    // '/'로 시작하면 import 경로 끝으로 맞춘다('../../firebase/config')
//     '/noteSubscriptions': { getNoteLibrarySnapshot },
//   });
//
// 부를 때마다 모듈 그래프를 새로 만들므로 테스트끼리 상태가 섞이지 않는다. 가짜에 없는 이름을 부르면 오류가 난다.
import fs from 'node:fs';
import { register } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

register('./fake-modules-hooks.mjs', import.meta.url);

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
let sequence = 0;

export function importWithFakes(file, fakes) {
  const id = String(++sequence);
  globalThis.__planerFakes ??= {};
  globalThis.__planerFakes[id] = fakes;
  const manifest = Object.fromEntries(Object.entries(fakes).map(([key, value]) => [key, Object.keys(value)]));
  const query = `?fakes=${id}&m=${encodeURIComponent(JSON.stringify(manifest))}`;
  return import(pathToFileURL(path.resolve(root, file)).href + query);
}

// 가짜를 이름만으로 넘기는 간편형: 대상 파일부터 import 그래프를 따라가며, 넘긴 이름을 가져오는 모듈을 가짜로 바꾼다.
// 가짜가 된 모듈은 넘긴 이름만 가진다(다른 이름을 부르면 오류). firebase 패키지와 src/firebase/config는 항상 가짜로 막는다.
//   const { deleteActivity } = await importService('src/features/planner/plannerService.js', { db: {}, doc, updateDoc });
//   const { usePlanner } = await importService('src/features/planner/usePlanner.js', { useState, useEffect, subscribeAllBlocks });
const IMPORT = /import\s*\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g;
const importNames = list => list.split(',').map(part => part.trim().split(/\s+as\s+/)[0]).filter(Boolean);
const fakeKey = specifier => (specifier.startsWith('.')
  ? `/${specifier.split('/').filter(part => part !== '.' && part !== '..').join('/')}`.replace(/\.m?js$/, '')
  : specifier);

function resolveSource(fromFile, specifier) {
  const base = path.resolve(path.dirname(fromFile), specifier);
  return ['', '.js', '.mjs'].map(extension => base + extension).find(file => fs.existsSync(file) && fs.statSync(file).isFile());
}

export function importService(file, flat = {}) {
  const fakes = { '/firebase/config': {} };
  const seen = new Set();
  const walk = current => {
    if (seen.has(current)) return;
    seen.add(current);
    for (const [, list, specifier] of fs.readFileSync(current, 'utf8').matchAll(IMPORT)) {
      const key = fakeKey(specifier);
      const names = importNames(list);
      const firebase = key.startsWith('firebase/') || key.endsWith('/firebase/config');
      if (firebase || names.some(name => name in flat)) {
        fakes[key] ??= {};
        for (const name of names) if (name in flat) fakes[key][name] = flat[name];
      } else if (specifier.startsWith('.')) {
        const next = resolveSource(current, specifier);
        if (next) walk(next);
      }
    }
  };
  walk(path.resolve(root, file));
  for (const name of ['db', 'auth', 'app']) if (name in flat) fakes['/firebase/config'][name] = flat[name];
  return importWithFakes(file, fakes);
}
