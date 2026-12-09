const tone = (beat, notes, length = .72, sound = 'harmony') => ({ beat, notes, length, sound });
const progression = (...chords) => chords.map((notes, i) => tone(i, notes));
const resolution = progression([43, 53, 59, 62], [48, 52, 60, 64]);
const riff = [tone(0, [60], .26), tone(.5, [63], .22), tone(1, [67], .48)];
const repeat = (phrase, beat) => phrase.map(event => ({ ...event, beat: event.beat + beat }));
const bass = [tone(0, [43], .42, 'bass'), tone(.75, [46], .15, 'bass'), tone(1.5, [48], .32, 'bass')];
const backbeat = [tone(.5, [72], .22), tone(1.25, [70], .17), tone(1.75, [72], .18)];
const beat = [tone(0, [36], .16, 'beat'), tone(.5, [47], .12, 'beat'), tone(1, [36], .16, 'beat'), tone(1.5, [47], .12, 'beat')];
const groove = [...bass, ...backbeat, ...beat];

const terms = {
  도미넌트: ['다음 화음으로 가고 싶은 긴장을 만드는 역할이에요. 다장조의 G7에서 시는 도로 올라가고 파는 미로 내려가요. 도착한 화음도 다시 그다음을 향하면 도미넌트가 연쇄로 이어져요.', 'G7 → C', resolution],
  '긴장과 해소': ['화음이 다음 소리를 기대하게 할 때 긴장이 생겨요. 기대한 안정된 화음에 도착하는 순간을 해소라고 해요.', 'G7 → C', resolution],
  바탕음: ['화음의 이름과 구조를 정하는 기준 음이에요. G7의 바탕음은 솔이고 C의 바탕음은 도예요. 낮은 두 음을 먼저 듣고 같은 움직임을 화음에서 찾아보세요.',
    '솔 → 도, G7 → C', progression([43], [48], ...resolution.map(event => event.notes))],
  샘플링: ['녹음의 짧은 구간을 잘라 새 소리나 리듬에 넣는 방법이에요. 세 음짜리 구절을 먼저 듣고, 박자 위에서 같은 구절이 반복되는 걸 들어보세요.',
    '짧은 구절 → 비트에 넣은 구절', [...riff, ...repeat([...riff, ...beat], 2), ...repeat([...riff, ...beat], 4)]],
  뱀프: ['짧은 화음이나 리듬 구절을 되풀이해 멜로디나 즉흥연주가 올라갈 바탕을 만드는 방식이에요.',
    '반복 구절 위에 멜로디 얹기', [...bass, ...repeat(bass, 2), ...repeat([...bass, ...backbeat], 4)]],
  즉흥연주: ['화음과 박자를 들으며 멜로디를 그 자리에서 만드는 연주예요. 같은 두 마디에 얹은 서로 다른 멜로디를 들어보세요.',
    '같은 반주 위의 두 멜로디', [...bass, ...riff, ...repeat([...bass, ...backbeat], 2)]],
  '애시드 재즈': ['재즈 화음과 펑크·소울의 반복 리듬이 만나는 음악이에요. 짧은 예시에서 베이스와 박자가 반복되는 동안 건반 화음이 어디에 들어오는지 들어보세요.',
    '펑크 리듬 위의 재즈 화음', [...groove, tone(.25, [58, 63, 67, 72], .3), ...repeat(groove, 2), tone(3.25, [57, 62, 65, 69], .3)]],
  그루브: ['여러 악기가 박자 사이의 빈자리를 주고받으면서 몸이 따라 움직이게 하는 리듬감이에요.',
    '베이스만 → 건반과 박자 함께', [...bass, ...repeat(groove, 2), ...repeat(groove, 4)]],
  '재즈 스탠더드': ['여러 재즈 연주자가 함께 익혀 여러 방식으로 연주하는 곡이에요. 짧은 예시로 같은 멜로디가 반주에 따라 어떻게 달라지는지 들어보세요.',
    '같은 멜로디, 두 가지 반주', [...riff, ...repeat([...riff, ...groove], 2)]],
};

const chordTypes = {
  '': ['장화음', [0, 4, 7]], m: ['단화음', [0, 3, 7]],
  maj7: ['장7화음', [0, 4, 7, 11]], m7: ['단7화음', [0, 3, 7, 10]],
  7: ['도미넌트 7화음', [0, 4, 7, 10]], 9: ['도미넌트 9화음', [0, 4, 7, 10, 14]],
  maj9: ['장9화음', [0, 4, 7, 11, 14]], m9: ['단9화음', [0, 3, 7, 10, 14]],
  sus4: ['서스4 화음', [0, 5, 7]], sus2: ['서스2 화음', [0, 2, 7]],
  dim: ['감화음', [0, 3, 6]], aug: ['증화음', [0, 4, 8]],
};
const chordPattern = `([A-G])([#♯b♭]?)(maj9|maj7|m9|m7|sus4|sus2|dim|aug|9|7|m)?`;
const termPattern = Object.keys(terms).join('|');
const rootPitch = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const letters = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const noteNames = ['도', '레', '미', '파', '솔', '라', '시'];
const degreeOffsets = { 0: 0, 2: 1, 3: 2, 4: 2, 5: 3, 6: 4, 7: 4, 8: 4, 10: 6, 11: 6, 14: 1 };

function chordLesson(symbol, root, accidental, quality = '') {
  const [name, intervals] = chordTypes[quality];
  const offset = accidental === '#' || accidental === '♯' ? 1 : accidental ? -1 : 0;
  const pitch = 48 + rootPitch[root] + offset;
  const chord = intervals.map(interval => pitch + interval);
  const notes = intervals.map(interval => {
    const letter = (letters.indexOf(root) + degreeOffsets[interval]) % letters.length;
    const difference = (pitch + interval - rootPitch[letters[letter]] + 6) % 12 - 6;
    return noteNames[letter] + (difference < 0 ? '♭'.repeat(-difference) : '♯'.repeat(difference));
  }).join(' · ');
  return [`${symbol}는 ${name}이에요. 예시에서 낮은 음부터 하나씩 듣고, 같은 음을 한꺼번에 들어보세요.`,
    notes, [...chord.map((midi, i) => tone(i * .3, [midi], .27)), tone(chord.length * .3 + .15, chord, 1)]];
}

export function musicStoryParts(story) {
  const parts = [];
  let end = 0;
  // 한글 조사는 코드에 바로 붙을 수 있고, 영문 제목 안의 문자는 코드로 보지 않는다.
  const pattern = new RegExp(`${termPattern}|(?<![A-Za-z0-9])${chordPattern}(?![A-Za-z0-9#♯♭])`, 'g');
  for (const match of story.matchAll(pattern)) {
    const [text, root, accidental, quality] = match;
    const { index } = match;
    if (index > end) parts.push({ text: story.slice(end, index) });
    const [description, example, events] = root ? chordLesson(text, root, accidental, quality) : terms[text];
    parts.push({ text, lesson: { description, example, events } });
    end = index + text.length;
  }
  if (end < story.length) parts.push({ text: story.slice(end) });
  return parts;
}
