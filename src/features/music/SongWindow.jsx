import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { createMusicPlayer } from './musicAudio.mjs';
import MusicStudy from './MusicStudy';
import SongCard from './SongCard';

export default function SongWindow({ detail, uid, store, onClose }) {
  const [study, setStudy] = useState('');
  const [player] = useState(createMusicPlayer);
  const focus = useRef();
  useEffect(() => { focus.current?.focus(); }, [study]);
  const content = <main className="music-window">
    <div className="music-window-actions">
      <button ref={focus} className="media-edit" type="button" onClick={study ? () => setStudy('') : onClose}>
        {study ? '← 곡 상세' : detail.child ? '닫기' : '← 음악 갤러리'}
      </button>
    </div>
    {study
      ? <MusicStudy initialTitle={study} player={player} />
      : <SongCard card={detail.card} uid={uid} store={store} onStudy={setStudy}
        isMorningCard={detail.isMorningCard} tone={detail.tone} />}
  </main>;
  return detail.child ? createPortal(content, detail.child.document.body) : content;
}
