import { useEffect, useRef, useState } from 'react';
import { getMusicLesson, studyBasics, studyChords, studyTerms } from './musicTheory.mjs';

const lessons = titles => titles.map(title => [title, getMusicLesson(title)]);

function Lesson({ title, lesson, player, headingRef, onOpen }) {
  const [playingIndex, setPlayingIndex] = useState(-1);
  const [audioError, setAudioError] = useState('');
  const stop = useRef();
  useEffect(() => () => stop.current?.(), []);

  const examples = lesson.examples?.length
    ? lesson.examples
    : [{ label: lesson.example, events: lesson.events }];

  const listen = (index, events) => {
    if (playingIndex === index) {
      stop.current?.();
      return;
    }
    stop.current?.();
    setAudioError('');
    try {
      stop.current = player.play(events, () => setPlayingIndex(-1),
        () => setAudioError('소리 예시를 재생하지 못했어요. 다시 눌러 주세요.'));
      setPlayingIndex(index);
    } catch (error) { setAudioError(error.message); }
  };

  const basicIndex = studyBasics.indexOf(title);
  const prevBasic = basicIndex > 0 ? studyBasics[basicIndex - 1] : null;
  const nextBasic = basicIndex >= 0 && basicIndex < studyBasics.length - 1 ? studyBasics[basicIndex + 1] : null;

  return <section className="music-lesson" aria-label={`${title} 설명`}>
    <h3 ref={headingRef} tabIndex={-1}>{title}</h3>
    <dl>
      <dt>쉽게 말하면</dt><dd>{lesson.description}</dd>
      <dt>어떻게 쓰이나요</dt><dd>{lesson.role}</dd>
      <dt>귀로 비교해 보기</dt><dd>{lesson.listening}</dd>
    </dl>
    <div className="music-examples" role="group" aria-label="소리 비교 예시">
      {examples.map((item, index) => <div className="music-example-row" key={item.label}>
        <div className="music-example-copy">
          <strong>{item.label}</strong>
          {item.hint && <span className="music-example-hint">{item.hint}</span>}
        </div>
        <button type="button" className="media-quick" onClick={() => listen(index, item.events)}>
          {playingIndex === index ? '재생 멈추기' : '예시 듣기'}
        </button>
      </div>)}
    </div>
    {audioError && <p className="calendar-error" role="alert">{audioError}</p>}
    {lesson.basicRef && <div className="music-lesson-nav">
      <button type="button" className="media-edit" onClick={() => onOpen(lesson.basicRef)}>
        기초부터 이해하기: {lesson.basicRef} →
      </button>
    </div>}
    {(prevBasic || nextBasic) && <div className="music-lesson-nav">
      {prevBasic && <button type="button" className="media-edit" onClick={() => onOpen(prevBasic)}>
        ← {prevBasic}
      </button>}
      {nextBasic && <button type="button" className="media-quick" onClick={() => onOpen(nextBasic)}>
        다음: {nextBasic} →
      </button>}
    </div>}
  </section>;
}

export default function MusicStudy({ initialTitle = '', player }) {
  const lessonHeading = useRef();
  const [title, setTitle] = useState(initialTitle);
  const [query, setQuery] = useState('');
  const pushedItem = useRef(false);
  const standalone = !initialTitle;

  useEffect(() => { lessonHeading.current?.focus(); }, [title]);

  const openLesson = nextTitle => {
    if (standalone && !pushedItem.current) {
      window.history.pushState({ plannerMusic: 'study-item' }, '');
      pushedItem.current = true;
    }
    setTitle(nextTitle);
  };

  const closeLesson = () => {
    if (pushedItem.current) {
      pushedItem.current = false;
      if (window.history.state?.plannerMusic === 'study-item') {
        window.history.back();
      }
    }
    setTitle('');
  };

  useEffect(() => {
    if (!standalone) return;
    const onPopState = event => {
      if (!pushedItem.current) return;
      if (event.state?.plannerMusic === 'study-item') return;
      pushedItem.current = false;
      setTitle('');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [standalone]);

  const selected = title && getMusicLesson(title);
  if (selected) return <section className="music-study" aria-label="음악 공부">
    <button className="media-edit music-back" type="button" onClick={closeLesson}>← 음악 공부 목록</button>
    <Lesson key={title} title={title} lesson={selected} player={player} headingRef={lessonHeading} onOpen={openLesson} />
  </section>;

  const term = query.trim();
  const exactChord = !studyTerms.includes(term) && !studyBasics.includes(term) && getMusicLesson(term);
  const chordNames = exactChord && !studyChords.includes(term) ? [...studyChords, term] : studyChords;
  const filter = term.toLocaleLowerCase();
  const matches = titles => lessons(titles).filter(([name, lesson]) =>
    `${name} ${lesson.description}`.toLocaleLowerCase().includes(filter));
  const groups = [
    ['처음부터 차근차근', matches(studyBasics)],
    ['용어', matches(studyTerms)],
    ['코드', matches(chordNames)],
  ];

  return <section className="music-study" aria-label="음악 공부">
    <label className="music-study-search">용어·코드 찾기
      <input type="search" value={query} onChange={event => setQuery(event.target.value)}
        placeholder="예: 도미넌트, Dmaj7, 7화음" />
    </label>
    {groups.map(([label, items]) => items.length > 0 && <section key={label} aria-label={label}>
      <h2 className="media-section-title">{label}</h2>
      <ul className="music-grid">{items.map(([name, lesson]) => <li key={name}>
        <button className="music-tile music-study-tile" type="button" onClick={() => openLesson(name)}>
          <strong>{name}</strong><span className="music-intro">{lesson.description}</span>
          <span className="music-open-label">공부하기 <span aria-hidden="true">→</span></span>
        </button>
      </li>)}</ul>
    </section>)}
    {groups.every(([, items]) => !items.length) && <p className="media-hint" role="status">찾는 용어나 코드가 없어요.</p>}
  </section>;
}
