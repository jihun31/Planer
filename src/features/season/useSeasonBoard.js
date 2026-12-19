import { useCallback, useEffect, useRef, useState } from 'react';
import { normalizeSeasonBoard } from './seasonModel.mjs';
import { fetchSeasonHistory, saveSeasonBoard, subscribeSeasonBoard } from './seasonService';

export function useSeasonBoard(uid) {
  const [board, setBoard] = useState(() => normalizeSeasonBoard(null));
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(null);
  const boardRef = useRef(board);
  boardRef.current = board;
  const uidRef = useRef(uid);
  uidRef.current = uid;

  useEffect(() => {
    if (!uid) {
      setBoard(normalizeSeasonBoard(null));
      setReady(false);
      setError(null);
      return undefined;
    }
    setReady(false);
    setError(null);
    return subscribeSeasonBoard(
      uid,
      data => { setBoard(data); setReady(true); setError(null); },
      err => { setError(err); setReady(true); },
    );
  }, [uid]);

  // toClosedSeason: 시즌을 마무리할 때만 준다. 바꾸기 전 보드로 지난 시즌 기록을 만들어 같이 저장한다.
  const updateBoard = useCallback(async (updater, toClosedSeason) => {
    if (!uid) return null;
    const prev = boardRef.current;
    const next = typeof updater === 'function' ? updater(prev) : updater;
    if (!next) return prev;
    setBoard(next);
    boardRef.current = next;
    try {
      await saveSeasonBoard(uid, next, toClosedSeason?.(prev));
      return next;
    } catch (err) {
      // 저장하는 사이 계정이 바뀌었으면 새 계정 화면을 건드리지 않는다.
      if (uidRef.current === uid) {
        setBoard(prev);
        boardRef.current = prev;
        setError(err);
      }
      throw err;
    }
  }, [uid]);

  const loadHistory = useCallback(() => fetchSeasonHistory(uid), [uid]);

  return { board, ready, error, updateBoard, loadHistory };
}
