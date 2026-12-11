import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { createMusicPlayer } from './musicAudio.mjs';
import MusicStudy from './MusicStudy';
import SongCard from './SongCard';

export default function SongWindow({ detail, uid, store, lessons, onClose }) {
  const [study, setStudy] = useState('');
  const [player] = useState(createMusicPlayer);
  const focus = useRef();
  const pushedStudy = useRef(false);
  const inline = !detail.child;

  useEffect(() => { focus.current?.focus(); }, [study]);

  const openStudy = title => {
    if (inline && !pushedStudy.current) {
      window.history.pushState({ plannerMusic: 'study' }, '');
      pushedStudy.current = true;
    }
    setStudy(title);
  };

  const closeStudy = () => {
    if (pushedStudy.current) {
      pushedStudy.current = false;
      if (window.history.state?.plannerMusic === 'study') {
        window.history.back();
      }
    }
    setStudy('');
  };

  useEffect(() => {
    if (!inline) return;
    const onPopState = event => {
      if (!pushedStudy.current) return;
      if (event.state?.plannerMusic === 'study') return;
      pushedStudy.current = false;
      setStudy('');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [inline]);

  const content = <main className="music-window">
    <div className="music-window-actions">
      <button ref={focus} className="media-edit" type="button" onClick={study ? closeStudy : onClose}>
        {study ? '← 곡 상세' : detail.child ? '닫기' : '← 음악 갤러리'}
      </button>
    </div>
    {study
      ? <MusicStudy initialTitle={study} lessons={lessons} player={player} />
      : <SongCard card={detail.card} uid={uid} store={store} lessons={lessons} onStudy={openStudy}
        isMorningCard={detail.isMorningCard} tone={detail.tone} />}
  </main>;
  return detail.child ? createPortal(content, detail.child.document.body) : content;
}
