// 시즌 보드 저장 규칙
// 1. 변경은 작업(seasonEdits)으로 만들어 먼저 이 기기(localStorage)에 적고, 화면에는 서버 보드 위에 얹어 바로 보여 준다.
// 2. 구독이 서버와 연결됐을 때만, 적은 순서대로 하나씩 서버의 최신 보드에 적용한다. 옛 보드로 만든 값은 보내지 않는다.
// 3. 보내는 일은 계정마다 한 탭만 한다(Web Lock). 하나 보낼 때마다 기기를 다시 읽어, 다른 탭이 끝낸 작업은 버리고 새로 적은 작업은 이어받는다.
// 4. 서버가 결과를 알려 준 작업만 지운다. 응답이 끊기면 남겨 두고 다시 한다. 작업은 두 번 적용해도 결과가 같다.
// 5. 끊긴 동안은 기기에 적은 것으로 저장을 마친 셈 친다. 앱을 끄거나 계정을 바꿔도 남고, 같은 계정으로 다시 연결되면 이어서 한다.
// 6. 기기에 적지 못한 작업과, 적지 않는 첫 시즌 만들기·시즌 마무리(serverOnly)는 연결됐을 때만 하고, 못 보내면 바로 실패로 돌려준다.
// 7. 서버가 거절했거나 적용할 곳이 없어진 작업은 지우고 알린다.
import { normalizeSeasonBoard, sameData } from './seasonModel.mjs';
import { isPastSeason, seasonEdit, seasonNumber } from './seasonEdits.mjs';
import { saveSeasonBoard } from './seasonService';

const ANSWER_MS = 5_000; // 기기에 적은 작업이 서버의 답을 기다리는 시간. 넘으면 호출한 쪽은 풀어 주고 저장은 계속한다.
const RETRY_MS = 5_000;
const MAX_RETRY_MS = 60_000;

const keyPrefix = uid => `planer-season-edit:${uid}:`;

// Web Locks가 없는 브라우저(2022년 이전)에서는 그냥 보낸다. 탭을 하나만 쓰면 차이가 없고, 두 탭이 동시에 보내면 체크→해제가 한 번 더 적용될 수 있다.
const inTurn = (uid, send) => (globalThis.navigator?.locks ? navigator.locks.request(keyPrefix(uid), send) : send());

const keptKeys = uid => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter(key => key.startsWith(keyPrefix(uid))).sort();

// 적어 둔 작업을 읽는다. 읽을 수 없는 내용이면 다시 보내지 않게 다른 이름으로 치워 두고 null을 돌려준다.
function readEdit(key) {
  const text = localStorage.getItem(key);
  try {
    const { type, args } = JSON.parse(text);
    return seasonEdit(type, args);
  } catch {
    localStorage.setItem(`broken-${key}`, text);
    localStorage.removeItem(key);
    return null;
  }
}

// 기기에 적고 그 키를 돌려준다. 적지 않았거나 적지 못했으면 null.
function keep(uid, { type, args, serverOnly }) {
  if (!type || serverOnly) return null;
  const key = keyPrefix(uid) + args.now;
  try { localStorage.setItem(key, JSON.stringify({ type, args })); return key; } catch { return null; }
}

const offline = () => Object.assign(new Error('season-board-offline'), { code: 'season-board-offline' });

const preview = (change, board) => { try { return change(board) ?? board; } catch { return board; } };

// show(보드): 화면에 보일 보드가 바뀜.
// report(문제): 부른 쪽에 돌려줄 수 없는 문제('refused' | 'gone' | 'pastSeason' | 'unsure' | 'stuck'). useState의 설정 함수처럼 이전 값을 받는 함수도 넘긴다.
export function openSeasonBoard(uid, { show, report }) {
  const edits = [];
  const settled = new Set(); // 이 탭이 끝낸 키. 기기에서 지우지 못해도 다시 읽지 않는다.
  let base = normalizeSeasonBoard(null);
  let stamp = null; // null이면 아직 보드를 받지 못했다
  let connected = false;
  let saving = false;
  let unread = false; // 기기에 적힌 작업을 읽지 못했다. 다음에 보드를 받거나 보낼 때 다시 읽는다
  let askedAgain = false; // 보내는 동안 다시 보내라는 요청이 왔다
  let closed = false;
  let retry;
  let retryMs = RETRY_MS;

  const shown = () => edits.reduce((board, { change }) => (change.serverOnly ? board : preview(change, board)), base);
  const refresh = () => { if (!closed && stamp !== null) show(shown()); };
  const clearProblem = kind => report(prev => (prev === kind ? null : prev));

  const accept = (board, newStamp = '') => {
    if (stamp !== null && newStamp < stamp) return; // 이미 가진 보드보다 옛것이다
    stamp = newStamp;
    if (!sameData(board, base)) base = board;
  };

  const release = edit => { edit.released = true; edit.resolve?.(shown()); };
  const remove = edit => { edits.splice(edits.indexOf(edit), 1); clearTimeout(edit.timer); };
  const settle = edit => {
    settled.add(edit.key);
    try { if (edit.key) localStorage.removeItem(edit.key); } catch { /* settled가 이 탭에서 다시 보내는 것을 막는다 */ }
  };

  // 기기에 적힌 작업에 맞춘다. 기기를 읽지 못하면 가진 것을 그대로 둔다. 달라졌으면 보낼 것이 없어도 화면을 다시 계산한다.
  const catchUp = () => {
    const before = [...edits];
    try {
      const keys = keptKeys(uid);
      for (const edit of edits.filter(({ key }) => key && !keys.includes(key))) { remove(edit); release(edit); }
      for (const key of keys) {
        if (settled.has(key) || edits.some(edit => edit.key === key)) continue;
        const change = readEdit(key);
        if (change) edits.push({ key, change, at: change.args.now, released: true });
        else report('refused');
      }
      edits.sort((a, b) => a.at - b.at);
      unread = false;
    } catch { unread = true; }
    if (before.length !== edits.length || before.some((edit, i) => edit !== edits[i])) refresh();
  };

  // 서버에 닿지 못했다. 기기에 적은 작업은 부른 쪽을 풀어 주고, 연결이 있어야 하는 작업은 아직 보내지 않았으면 돌려보낸다.
  const letGo = () => {
    for (const edit of [...edits]) {
      const { serverOnly } = edit.change;
      if (edit.key) release(edit);
      else if (edit.needsServer && (edit.maybeSaved || (edit.sending && !serverOnly))) {
        edit.unsure = true;
        report('unsure');
        if (!serverOnly) release(edit);
      } else if (edit.needsServer && !edit.sending) {
        remove(edit);
        if (edit.released) report('refused');
        else edit.reject(offline());
      }
    }
    refresh();
  };

  // 적은 순서대로 보낸다.
  const sendAll = async () => {
    while (connected && !closed) {
      catchUp();
      const [edit] = edits;
      if (!edit) return;
      const { change } = edit;
      try {
        edit.sending = true;
        const { board, stamp: newStamp, applied, taskGone } = await saveSeasonBoard(uid, change, edit.toClosedSeason);
        settle(edit);
        if (closed) return;
        remove(edit);
        retryMs = RETRY_MS;
        clearProblem('stuck');
        accept(board, newStamp);
        refresh();
        // 할 일은 이미 끝났거나 지운 퀘스트를 가리킬 수 있다. 반영할 곳이 없을 뿐이므로 알리지 않는다.
        if (!applied && edit.released) {
          if (isPastSeason(change, board)) report('pastSeason');
          else if (taskGone || change.type !== 'setSubquestDone') report('gone');
        }
        edit.resolve?.(applied ? board : null);
      } catch (err) {
        if (closed) return; // 로그아웃 때문에 거절됐을 수 있다. 적어 둔 것은 다음 로그인에 이어서 한다.
        edit.sending = false;
        if (err.retryLater) {
          edit.maybeSaved ||= err.maybeSaved;
          letGo();
          if (retryMs === MAX_RETRY_MS) report('stuck');
          retry = setTimeout(save, retryMs);
          retryMs = Math.min(retryMs * 2, MAX_RETRY_MS);
          return;
        }
        settle(edit);
        remove(edit);
        refresh();
        if (edit.released) report('refused');
        else edit.reject(err);
      }
      if (edit.unsure) clearProblem('unsure');
    }
  };

  const save = async () => {
    askedAgain = saving;
    if (saving || closed || !connected || !edits.length) return;
    saving = true;
    clearTimeout(retry);
    try { await inTurn(uid, sendAll); } finally { saving = false; }
    if (askedAgain) save();
  };

  catchUp();

  return {
    uid,
    receive(board, { stamp: newStamp, connected: isConnected = true } = {}) {
      connected = isConnected;
      if (board) accept(board, newStamp);
      if (unread) catchUp();
      refresh();
      if (connected) save(); else letGo();
    },
    disconnect() { connected = false; letGo(); },
    // 저장한 보드를 돌려준다. 끊겨 있으면 기기에 적은 뒤 바로 돌려준다. 적용할 곳이 없으면 null, 저장할 수 없으면 거절한다.
    // unattended: 부른 쪽이 결과를 보지 않으니 문제가 생기면 report로 알린다.
    update(change, { toClosedSeason, unattended = false } = {}) {
      if (change.type && stamp !== null) change.args.season ??= seasonNumber(base.season);
      const key = keep(uid, change);
      const needsServer = Boolean(change.type) && !key;
      if (needsServer && !connected) return Promise.reject(offline());
      return new Promise((resolve, reject) => {
        const edit = { key, change, toClosedSeason, needsServer, at: change.args?.now ?? Date.now(), released: unattended, resolve, reject };
        edits.push(edit);
        refresh();
        if (key && !connected) release(edit);
        else if (key) edit.timer = setTimeout(release, ANSWER_MS, edit);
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
