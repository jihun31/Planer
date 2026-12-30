import { useCallback, useEffect, useRef, useState } from 'react';
import { normalizeSeasonBoard } from './seasonModel.mjs';
import { seasonEdit } from './seasonEdits.mjs';
import { openSeasonBoard } from './seasonBoardStore';
import { fetchSeasonHistory, subscribeSeasonBoard } from './seasonService';

const RECONNECT_MS = 30_000;

export function useSeasonBoard(uid) {
  const [board, setBoard] = useState(() => normalizeSeasonBoard(null));
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(null); // 불러오기 오류만. 저장 실패는 updateBoard를 부른 쪽이나 problem으로 알린다.
  const [problem, setProblem] = useState(null);
  const storeRef = useRef(null);

  useEffect(() => {
    setBoard(normalizeSeasonBoard(null));
    setReady(false);
    setError(null);
    setProblem(null);
    if (!uid) return undefined;
    const store = openSeasonBoard(uid, { show: setBoard, report: setProblem });
    storeRef.current = store;
    let stop, reconnect;
    const connect = () => {
      stop = subscribeSeasonBoard(
        uid,
        (data, state) => {
          store.receive(data, state);
          if (data) { setReady(true); setError(null); }
        },
        err => {
          store.disconnect();
          setError(err);
          setReady(true);
          // 오류가 난 구독은 되살아나지 않으므로 새로 연결한다.
          reconnect = setTimeout(() => { stop(); connect(); }, RECONNECT_MS);
        },
      );
    };
    connect();
    return () => {
      clearTimeout(reconnect);
      stop();
      store.close();
      storeRef.current = null;
    };
  }, [uid]);

  // change: seasonEdit으로 만든 작업. toClosedSeason: 시즌을 마무리할 때만 준다. 바꾸기 전 보드로 지난 시즌 기록을 만들어 같이 저장한다.
  const updateBoard = useCallback(async (change, toClosedSeason) => (
    uid && storeRef.current?.uid === uid ? storeRef.current.update(change, { toClosedSeason }) : null
  ), [uid]);

  // 결과를 보여 줄 곳이 없는 화면(할 일 체크, 파티 공개)에서 쓴다. 저장하지 못하면 problem으로 알린다.
  const postEdit = useCallback((type, values) => {
    storeRef.current?.update(seasonEdit(type, values), { unattended: true }).catch(() => setProblem('refused'));
  }, []);

  const loadHistory = useCallback(() => fetchSeasonHistory(uid), [uid]);

  const dismissProblem = useCallback(() => setProblem(null), []);

  return { board, ready, error, problem, dismissProblem, updateBoard, postEdit, loadHistory };
}
