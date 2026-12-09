import { useEffect, useRef, useState } from 'react';
import { isWebApp } from '../../lib/platform';

export default function useSongWindow() {
  const [detail, setDetail] = useState(null);
  const popup = useRef(null);
  const trigger = useRef(null);
  const pushedHistory = useRef(false);

  function close() {
    popup.current?.close();
    popup.current = null;
    if (pushedHistory.current) {
      pushedHistory.current = false;
      if (window.history.state?.plannerMusic === 'detail') {
        window.history.back();
      }
    }
    setDetail(null);
    trigger.current?.focus();
  }

  function open(event, card, isMorningCard, tone) {
    trigger.current = event.currentTarget;
    let child = isWebApp ? null : popup.current;
    if (!isWebApp && (!child || child.closed)) {
      child = window.open('', 'planner-music-detail', 'popup,width=960,height=860');
      popup.current = child;
      if (child) {
        const doc = child.document;
        doc.documentElement.lang = 'ko';
        doc.documentElement.className = document.documentElement.className;
        doc.body.className = 'music-window-body';
        const viewport = doc.createElement('meta');
        viewport.name = 'viewport';
        viewport.content = 'width=device-width,initial-scale=1';
        doc.head.append(viewport);
        for (const sheet of document.querySelectorAll('link[rel="stylesheet"], style')) {
          const copy = doc.importNode(sheet, true);
          if (copy.tagName === 'LINK') copy.href = sheet.href;
          doc.head.append(copy);
        }
        child.addEventListener('pagehide', () => {
          if (popup.current !== child) return;
          popup.current = null;
          setDetail(null);
          trigger.current?.focus();
        }, { once: true });
      }
    }
    if (child) {
      child.document.title = card.track.title + ' · Planner';
      child.scrollTo(0, 0);
      child.focus();
    } else if (!pushedHistory.current) {
      window.history.pushState({ plannerMusic: 'detail' }, '');
      pushedHistory.current = true;
    }
    setDetail({ card, isMorningCard, tone, child });
  }

  useEffect(() => {
    const onPopState = event => {
      if (!pushedHistory.current) return;
      const view = event.state?.plannerMusic;
      if (view === 'detail' || view === 'study') return;
      pushedHistory.current = false;
      setDetail(null);
      trigger.current?.focus();
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => () => {
    const child = popup.current;
    popup.current = null;
    child?.close();
  }, []);

  return { detail, open, close };
}
