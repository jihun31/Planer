import { useCallback, useEffect, useRef, useState } from 'react';
import { normalizeSeasonBoard, sameData } from './seasonModel.mjs';
import { fetchSeasonHistory, saveSeasonBoard, subscribeSeasonBoard } from './seasonService';

const RETRY_MS = 30_000;

// 계정 하나의 보드. 저장한 보드(base)와 아직 저장 중인 변경(edits)을 나눠 들고, 화면에는 둘을 합쳐 보여 준다.
// 보드를 받기 전이나 구독이 끊긴 동안의 변경은 저장하지 않고 모아 두었다가, 보드가 오면 차례로 한 번씩 저장한다.
function openBoard(uid, show) {
  let base = null;
  let arrived = null; // 저장하는 동안 도착한 서버 보드. 저장 중인 변경이 겹쳐 보이지 않게 저장이 끝난 뒤 보여 준다.
  let live = false;
  let saving = false;
  let closed = false;
  const edits = [];

  const shown = () => edits.reduce((board, { change }) => change(board) ?? board, base);
  const refresh = () => { if (!closed) show(shown()); };

  const saveEdits = async () => {
    if (saving || !live || !edits.length) return;
    saving = true;
    while (live && edits.length) {
      const { change, toClosedSeason, resolve, reject } = edits[0];
      try {
        const { board, sent } = await saveSeasonBoard(uid, change, toClosedSeason, arrived ?? base);
        base = board;
        if (arrived && sameData(arrived, board)) arrived = null;
        // 오프라인이면 기기에 저장한 뒤 다음 변경으로 넘어가고, 호출한 쪽에는 서버에 닿았을 때 알린다.
        resolve(sent ? sent.then(() => board) : board);
      } catch (err) {
        reject(err);
      }
      edits.shift();
      if (edits.length) refresh();
    }
    saving = false;
    if (arrived) { base = arrived; arrived = null; }
    refresh();
  };

  return {
    uid,
    receive(board) {
      live = true;
      if (base && sameData(board, base)) arrived = null;
      else if (saving) arrived = board;
      else base = board;
      refresh();
      saveEdits();
    },
    pause() { live = false; },
    update(change, toClosedSeason) {
      if (base && !change(shown())) return Promise.resolve(shown());
      return new Promise((resolve, reject) => {
        edits.push({ change, toClosedSeason, resolve, reject });
        if (base) refresh();
        saveEdits();
      });
    },
    // 이미 저장을 시작한 변경은 끝까지 저장하고, 보드를 못 받아 시작하지 못한 변경은 버린다.
    close() {
      closed = true;
      if (!live) edits.splice(0).forEach(({ resolve }) => resolve(null));
    },
  };
}

export function useSeasonBoard(uid) {
  const [board, setBoard] = useState(() => normalizeSeasonBoard(null));
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(null); // 불러오기 오류만. 저장 실패는 updateBoard를 부른 쪽이 받는다.
  const openedRef = useRef(null);

  useEffect(() => {
    setBoard(normalizeSeasonBoard(null));
    setReady(false);
    setError(null);
    if (!uid) return undefined;
    const opened = openBoard(uid, setBoard);
    openedRef.current = opened;
    let stop, retry;
    const connect = () => {
      stop = subscribeSeasonBoard(
        uid,
        data => { opened.receive(data); setReady(true); setError(null); },
        err => {
          opened.pause();
          setError(err);
          setReady(true);
          // 오류가 난 구독은 되살아나지 않으므로 새로 연결한다.
          retry = setTimeout(() => { stop(); connect(); }, RETRY_MS);
        },
      );
    };
    connect();
    return () => {
      clearTimeout(retry);
      stop();
      opened.close();
      openedRef.current = null;
    };
  }, [uid]);

  // change(보드) → 바꾼 보드(그대로면 저장하지 않음). 화면의 보드와 서버의 최신 보드에 다시 적용하므로 여러 번 불려도 결과가 같아야 한다.
  // toClosedSeason: 시즌을 마무리할 때만 준다. 바꾸기 전 보드로 지난 시즌 기록을 만들어 같이 저장한다.
  const updateBoard = useCallback(async (change, toClosedSeason) => (
    uid && openedRef.current?.uid === uid ? openedRef.current.update(change, toClosedSeason) : null
  ), [uid]);

  const loadHistory = useCallback(() => fetchSeasonHistory(uid), [uid]);

  return { board, ready, error, updateBoard, loadHistory };
}
