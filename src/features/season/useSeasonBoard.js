import { useCallback, useEffect, useRef, useState } from 'react';
import { normalizeSeasonBoard } from './seasonModel.mjs';
import { saveSeasonBoard, subscribeSeasonBoard } from './seasonService';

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

  const updateBoard = useCallback(async updater => {
    if (!uid) return null;
    const prev = boardRef.current;
    const next = typeof updater === 'function' ? updater(prev) : updater;
    if (!next) return prev;
    setBoard(next);
    boardRef.current = next;
    try {
      await saveSeasonBoard(uid, next);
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

  return { board, ready, error, updateBoard };
}
