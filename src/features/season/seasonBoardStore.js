// 시즌 보드 저장 규칙
// 1. 변경은 작업(seasonEdits)으로 만들어 먼저 이 기기(localStorage)에 적고, 화면에는 서버 보드 위에 얹어 바로 보여 준다.
// 2. 구독이 서버와 연결됐을 때만, 적은 순서대로 하나씩 서버의 최신 보드에 적용한다. 옛 보드로 만든 값은 보내지 않는다.
// 3. 서버가 결과를 알려 준 작업만 지운다. 응답이 끊기면 저장됐는지 모르므로 남겨 두고 다시 한다. 작업은 두 번 적용해도 결과가 같다.
// 4. 끊긴 동안은 기기에 적은 것으로 저장을 마친 셈 친다. 앱을 끄거나 계정을 바꿔도 남고, 같은 계정으로 다시 연결되면 이어서 한다.
// 5. 서버가 거절했거나 대상이 없어진 작업은 지우고 알린다.
// 6. 첫 시즌 만들기와 시즌 마무리(serverOnly)는 적어 두지 않는다. 연결됐을 때만 하고, 서버가 확인해야 화면이 바뀐다.
import { normalizeSeasonBoard, sameData } from './seasonModel.mjs';
import { seasonEdit } from './seasonEdits.mjs';
import { saveSeasonBoard } from './seasonService';

const ANSWER_MS = 5_000; // 기기에 적은 작업이 서버의 답을 기다리는 시간. 넘으면 호출한 쪽은 풀어 주고 저장은 계속한다.
const RETRY_MS = 5_000;
const MAX_RETRY_MS = 60_000;

const keyPrefix = uid => `planer-season-edit:${uid}:`;

function readKept(uid) {
  const kept = [];
  try {
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter(key => key.startsWith(keyPrefix(uid)));
    for (const key of keys.sort()) {
      try {
        const { type, args } = JSON.parse(localStorage.getItem(key));
        kept.push({ key, change: seasonEdit(type, args), released: true });
      } catch { localStorage.removeItem(key); }
    }
  } catch { /* 저장소를 못 쓰는 환경에서는 적어 둔 것도 없다 */ }
  return kept;
}

// 기기에 적고 그 키를 돌려준다. 적지 못했으면 null이고, 그 작업은 서버에 닿아야 저장된 것이다.
function keep(uid, { type, args, serverOnly }) {
  if (!type || serverOnly) return null;
  const key = keyPrefix(uid) + args.now;
  try { localStorage.setItem(key, JSON.stringify({ type, args })); return key; } catch { return null; }
}

function forget(key) {
  try { if (key) localStorage.removeItem(key); } catch { /* 다음에 다시 적용돼도 결과가 같다 */ }
}

const offline = () => Object.assign(new Error('season-board-offline'), { code: 'season-board-offline' });

const preview = (change, board) => { try { return change(board) ?? board; } catch { return board; } };

// show(보드): 화면에 보일 보드가 바뀜. report(문제): 이미 저장된 줄 아는 작업의 문제('refused' | 'gone' | 'unsure'), 풀리면 null.
export function openSeasonBoard(uid, { show, report }) {
  const edits = readKept(uid);
  let base = normalizeSeasonBoard(null);
  let stamp = null; // null이면 아직 보드를 받지 못했다
  let connected = false;
  let saving = false;
  let closed = false;
  let retry;
  let retryMs = RETRY_MS;

  const shown = () => edits.reduce((board, edit) => (edit.serverOnly ? board : preview(edit.change, board)), base);
  const refresh = () => { if (!closed && stamp !== null) show(shown()); };

  const accept = (board, newStamp = '') => {
    if (stamp !== null && newStamp < stamp) return; // 이미 가진 보드보다 옛것이다
    stamp = newStamp;
    if (!sameData(board, base)) base = board;
  };

  const release = edit => { edit.released = true; edit.resolve?.(shown()); };
  const drop = edit => {
    edits.splice(edits.indexOf(edit), 1);
    clearTimeout(edit.timer);
    forget(edit.key);
    if (edit.serverOnly && edit.maybeSaved) report(null);
  };

  // 서버에 닿지 못했다. 기기에 적은 작업은 호출한 쪽을 풀어 주고, 아직 보내지 않은 serverOnly 작업은 돌려보낸다.
  const letGo = () => {
    for (const edit of [...edits]) {
      if (edit.key) release(edit);
      else if (edit.serverOnly && edit.maybeSaved) report('unsure');
      else if (edit.serverOnly && !edit.sending) { drop(edit); edit.reject(offline()); }
    }
  };

  const save = async () => {
    if (saving) return;
    saving = true;
    clearTimeout(retry);
    while (edits.length && connected && !closed) {
      const edit = edits[0];
      try {
        edit.sending = true;
        const { board, stamp: newStamp, applied } = await saveSeasonBoard(uid, edit.change, edit.toClosedSeason);
        retryMs = RETRY_MS;
        if (closed) { forget(edit.key); break; }
        drop(edit);
        accept(board, newStamp);
        refresh();
        // 할 일은 끝났거나 지운 퀘스트를 가리킬 수 있다. 반영할 곳이 없을 뿐이므로 알리지 않는다.
        if (!applied && edit.released && edit.change.type !== 'setSubquestDone') report('gone');
        edit.resolve?.(applied ? board : null);
      } catch (err) {
        if (closed) break; // 로그아웃 때문에 거절됐을 수 있다. 적어 둔 것은 다음 로그인에 이어서 한다.
        edit.sending = false;
        if (err.retryLater) {
          edit.maybeSaved ||= err.maybeSaved;
          letGo();
          retry = setTimeout(save, retryMs);
          retryMs = Math.min(retryMs * 2, MAX_RETRY_MS);
          break;
        }
        drop(edit);
        refresh();
        if (edit.released) report('refused');
        else edit.reject(err);
      }
    }
    saving = false;
  };

  return {
    uid,
    receive(board, { stamp: newStamp, connected: isConnected = true } = {}) {
      connected = isConnected;
      if (board) accept(board, newStamp);
      refresh();
      if (connected) save(); else letGo();
    },
    disconnect() { connected = false; letGo(); },
    // 저장한 보드를 돌려준다. 끊겨 있으면 기기에 적은 뒤 바로 돌려준다. 대상이 없어 적용하지 못했으면 null.
    update(change, toClosedSeason) {
      const serverOnly = change.serverOnly || Boolean(toClosedSeason);
      if (serverOnly && !connected) return Promise.reject(offline());
      return new Promise((resolve, reject) => {
        const edit = { change, toClosedSeason, serverOnly, key: keep(uid, change), resolve, reject };
        edits.push(edit);
        refresh();
        if (edit.key && !connected) release(edit);
        else if (edit.key) edit.timer = setTimeout(release, ANSWER_MS, edit);
        save();
      });
    },
    close() {
      closed = true;
      clearTimeout(retry);
      for (const edit of edits) { clearTimeout(edit.timer); edit.resolve?.(null); }
    },
  };
}
