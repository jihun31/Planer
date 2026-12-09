import { useEffect, useRef, useState } from 'react';
import { getMusicLesson, studyChords, studyTerms } from './musicTheory.mjs';

const lessons = titles => titles.map(title => [title, getMusicLesson(title)]);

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

export default function MusicStudy({ initialTitle = '', player }) {
  const lessonHeading = useRef();
  const [title, setTitle] = useState(initialTitle);
  const [query, setQuery] = useState('');
  useEffect(() => { lessonHeading.current?.focus(); }, [title]);

  const selected = title && getMusicLesson(title);
  if (selected) return <section className="music-study" aria-label="음악 공부">
    <button className="media-edit music-back" type="button" onClick={() => setTitle('')}>← 용어·코드 둘러보기</button>
    <Lesson key={title} title={title} lesson={selected} player={player} headingRef={lessonHeading} />
  </section>;

  const term = query.trim();
  const exactChord = !studyTerms.includes(term) && getMusicLesson(term);
  const chordNames = exactChord && !studyChords.includes(term) ? [...studyChords, term] : studyChords;
  const filter = term.toLocaleLowerCase();
  const matches = titles => lessons(titles).filter(([name, lesson]) =>
    `${name} ${lesson.description}`.toLocaleLowerCase().includes(filter));
  const groups = [['용어', matches(studyTerms)], ['코드', matches(chordNames)]];

  return <section className="music-study" aria-label="음악 공부">
    <label className="music-study-search">용어·코드 찾기
      <input type="search" value={query} onChange={event => setQuery(event.target.value)}
        placeholder="예: 도미넌트, G7" />
    </label>
    {groups.map(([label, items]) => items.length > 0 && <section key={label} aria-label={label}>
      <h2 className="media-section-title">{label}</h2>
      <ul className="music-grid">{items.map(([name, lesson]) => <li key={name}>
        <button className="music-tile music-study-tile" type="button" onClick={() => setTitle(name)}>
          <strong>{name}</strong><span className="music-intro">{lesson.description}</span>
          <span className="music-open-label">공부하기 <span aria-hidden="true">→</span></span>
        </button>
      </li>)}</ul>
    </section>)}
    {groups.every(([, items]) => !items.length) && <p className="media-hint" role="status">찾는 용어나 코드가 없어요.</p>}
  </section>;
}
