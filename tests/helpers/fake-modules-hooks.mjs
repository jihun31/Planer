// fake-modules.mjs가 등록하는 Node 로더 훅. 별도 스레드에서 돈다.
// ?fakes=<번호>&m=<목록>이 붙은 모듈 그래프 안에서만 동작한다.
// - 목록에 있는 import(예: 'firebase/firestore', '/firebase/config')는 planer-fake: 모듈로 바꾼다.
// - 상대 경로 import는 Vite처럼 확장자(.js·.mjs)를 채우고, 같은 쿼리를 붙여 테스트마다 새 인스턴스를 만든다.
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const EXTENSIONS = ['', '.js', '.mjs'];
const matches = (specifier, key) => (key.startsWith('/') ? specifier.replace(/\.m?js$/, '').endsWith(key) : specifier === key);

function fakeQuery(url) {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.searchParams.has('fakes') ? parsed.search : null;
  } catch { return null; }
}

// 부모 파일의 import { a, b as c } from 'spec'에서 가져가는 이름을 모은다(가짜에 없는 이름도 export해야 import가 성공한다).
function importedNames(parentURL, specifier) {
  if (!parentURL.startsWith('file:')) return [];
  const source = fs.readFileSync(fileURLToPath(parentURL), 'utf8');
  const names = [];
  const escaped = specifier.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const match of source.matchAll(new RegExp(`import\\s*\\{([^}]*)\\}\\s*from\\s*['"]${escaped}['"]`, 'g'))) {
    for (const part of match[1].split(',')) {
      const name = part.trim().split(/\s+as\s+/)[0];
      if (name) names.push(name);
    }
  }
  return names;
}

export async function resolve(specifier, context, next) {
  const query = fakeQuery(context.parentURL);
  if (!query) return next(specifier, context);
  const params = new URLSearchParams(query);
  const manifest = JSON.parse(params.get('m'));
  const key = Object.keys(manifest).find(candidate => matches(specifier, candidate));
  if (key) {
    const names = [...new Set([...manifest[key], ...importedNames(context.parentURL, specifier)])];
    return { url: `planer-fake:${encodeURIComponent(key)}?fakes=${params.get('fakes')}&names=${encodeURIComponent(names.join(','))}`, shortCircuit: true };
  }
  if (specifier.startsWith('.')) {
    const base = new URL(specifier, context.parentURL);
    for (const extension of EXTENSIONS) {
      const file = fileURLToPath(base) + extension;
      if (fs.existsSync(file) && fs.statSync(file).isFile()) return { url: pathToFileURL(file).href + query, shortCircuit: true };
    }
  }
  return next(specifier, context);
}

export async function load(url, context, next) {
  if (url.startsWith('planer-fake:')) {
    const parsed = new URL(url);
    const key = decodeURIComponent(parsed.pathname);
    const id = parsed.searchParams.get('fakes');
    const names = parsed.searchParams.get('names').split(',').filter(Boolean);
    const source = [
      `const fake = globalThis.__planerFakes[${JSON.stringify(id)}][${JSON.stringify(key)}];`,
      `const missing = name => () => { throw Error(${JSON.stringify(key)} + '의 ' + name + '을(를) 가짜로 넣지 않았습니다'); };`,
      ...names.map(name => `export const ${name} = ${JSON.stringify(name)} in fake ? fake[${JSON.stringify(name)}] : missing(${JSON.stringify(name)});`),
    ].join('\n');
    return { format: 'module', source, shortCircuit: true };
  }
  if (fakeQuery(url) && /\.js$/.test(new URL(url).pathname)) return next(url, { ...context, format: 'module' });
  return next(url, context);
}
