import { useEffect, useId, useRef, useState } from 'react';
import { getMusicLesson, studyChords, studyTerms } from './musicTheory.mjs';

const lookupTerms = [...studyTerms, ...studyChords].map(title => [title, getMusicLesson(title)]);

function Lesson({ title, lesson, player, headingRef }) {
  const [playing, setPlaying] = useState(false);
  const [audioError, setAudioError] = useState('');
  const stop = useRef();
  useEffect(() => () => stop.current?.(), []);
  const listen = () => {
    if (playing) { stop.current?.(); return; }
    setAudioError('');
    try {
      stop.current = player.play(lesson.events, () => setPlaying(false),
        () => setAudioError('소리 예시를 재생하지 못했어요. 다시 눌러 주세요.'));
      setPlaying(true);
    } catch (error) { setAudioError(error.message); }
  };

  return <section className="music-lesson" aria-label={`${title} 설명`}>
    <h3 ref={headingRef} tabIndex={-1}>{title}</h3>
    <dl>
      <dt>뜻</dt><dd>{lesson.description}</dd>
      <dt>음악에서 하는 역할</dt><dd>{lesson.role}</dd>
      <dt>귀로 구별하는 방법</dt><dd>{lesson.listening}</dd>
    </dl>
    <div className="music-actions">
      <span>{lesson.example}</span>
      <button type="button" className="media-quick" onClick={listen}>
        {playing ? '재생 멈추기' : '예시 듣기'}
      </button>
    </div>
    {audioError && <p className="calendar-error" role="alert">{audioError}</p>}
  </section>;
}

export default function MusicStudy({ initialTitle, player, onClose }) {
  const dialog = useRef();
  const lessonHeading = useRef();
  const heading = useId();
  const [title, setTitle] = useState(initialTitle);
  const [query, setQuery] = useState('');
  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
  }, []);
  useEffect(() => { lessonHeading.current?.focus(); }, [title]);

  const term = query.trim();
  const filter = term.toLocaleLowerCase();
  const exact = getMusicLesson(term);
  const matches = lookupTerms.filter(([name, lesson]) =>
    `${name} ${lesson.description}`.toLocaleLowerCase().includes(filter));
  const lesson = title && getMusicLesson(title);
  if (exact && !matches.some(([name]) => name === term)) matches.push([term, exact]);
  if (!filter && lesson && !matches.some(([name]) => name === title)) matches.push([title, lesson]);
  const close = () => {
    dialog.current.close();
    onClose();
  };

  return <dialog ref={dialog} className="music-study" aria-labelledby={heading}
    onCancel={event => { event.preventDefault(); close(); }}>
    <div className="music-study-header">
      <h2 id={heading}>음악 공부</h2>
      <button className="media-edit" type="button" onClick={close}>닫기</button>
    </div>
    {lesson && <Lesson key={title} title={title} lesson={lesson} player={player} headingRef={lessonHeading} />}
    <label className="music-study-search">용어·코드 찾기
      <input type="search" value={query} onChange={event => setQuery(event.target.value)} />
    </label>
    {matches.length ? <ul className="music-study-terms" aria-label="용어와 코드">
      {matches.map(([name]) => <li key={name}>
        <button className="media-edit" type="button" aria-pressed={title === name}
          onClick={() => setTitle(name)}>{name}</button>
      </li>)}
    </ul> : <p className="media-hint" role="status">찾는 용어나 코드가 없어요.</p>}
  </dialog>;
}
