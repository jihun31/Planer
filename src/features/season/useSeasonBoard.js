import { useCallback, useEffect, useRef, useState } from 'react';
import { normalizeSeasonBoard } from './seasonModel.mjs';
import { saveSeasonBoard, subscribeSeasonBoard } from './seasonService';

export function useSeasonBoard(uid) {
  const [board, setBoard] = useState(() => normalizeSeasonBoard(null));
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(null);
  const boardRef = useRef(board);
  boardRef.current = board;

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
      setBoard(prev);
      boardRef.current = prev;
      setError(err);
      throw err;
    }
  }, [uid]);

  return { board, ready, error, updateBoard };
}
