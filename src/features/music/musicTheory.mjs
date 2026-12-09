const tone = (beat, notes, length = .72, sound = 'harmony') => ({ beat, notes, length, sound });
const progression = (...chords) => chords.map((notes, i) => tone(i, notes));
const resolution = progression([43, 53, 59, 62], [48, 52, 60, 64]);
const riff = [tone(0, [60], .26), tone(.5, [63], .22), tone(1, [67], .48)];
const repeat = (phrase, beat) => phrase.map(event => ({ ...event, beat: event.beat + beat }));
const bass = [tone(0, [43], .42, 'bass'), tone(.75, [46], .15, 'bass'), tone(1.5, [48], .32, 'bass')];
const backbeat = [tone(.5, [72], .22), tone(1.25, [70], .17), tone(1.75, [72], .18)];
const beat = [tone(0, [36], .16, 'beat'), tone(.5, [47], .12, 'beat'), tone(1, [36], .16, 'beat'), tone(1.5, [47], .12, 'beat')];
const groove = [...bass, ...backbeat, ...beat];
const twoFive = progression([50, 53, 57, 60], ...resolution.map(event => event.notes));
const straight = [0, .5, 1, 1.5].map(at => tone(at, [72], .18));
const syncopated = [0, .75, 1.25, 1.75].map(at => tone(at, [72], .18));

const terms = {
  도미넌트: ['조성에서 으뜸화음 쪽으로 향하는 딸림 기능이에요. 다장조에서는 솔 위에 쌓은 G나 G7이 그 역할을 해요.',
    '도착할 자리를 예고해 악구에 방향을 줘요. 도착한 화음이 다시 다음 화음을 향하면 〈브레멘〉처럼 연쇄가 생겨요.',
    'G7에서 시는 도로 반음 올라가고, 파는 미로 반음 내려가요. 두 음 중 하나씩 따라 부르며 C에서 귀가 쉬는 느낌을 비교해 보세요.',
    'G7 → C', resolution],
  '긴장과 해소': ['다음 소리를 기다리게 되는 느낌과 그 기다림이 풀리는 순간을 가리켜요.',
    '안정된 음으로 돌아오면 문장이 끝난 것처럼 들리고, 도착이 늦춰지면 다음 악구가 계속 이어질 것처럼 들려요.',
    '첫 화음에서 멈추면 다음 소리가 필요하게 들리는지 느껴 보세요. 두 번째 화음에서 이어 부르고 싶은 마음이 줄어드는지 비교해 보세요.',
    'G7 → C', resolution],
  바탕음: ['근음이라고도 해요. 화음의 이름과 구조를 정하는 기준 음이에요. G7은 솔, C는 도가 바탕음이에요.',
    '바탕음의 이동을 들으면 위쪽 멜로디에 가려진 화음 진행도 따라가기 쉬워요. 반주에 따라 가장 낮은 음 자리에 화음의 다른 음을 놓기도 해요.',
    '처음에 따로 나오는 낮은 두 음을 흥얼거리고, 뒤이어 나오는 두 화음에서 같은 움직임을 찾아보세요.',
    '솔 → 도, G7 → C', progression([43], [48], ...resolution.map(event => event.notes))],
  '투 파이브': ['조의 두 번째 음과 다섯 번째 음 위에 쌓은 화음을 잇는 진행이에요. 다장조에서는 Dm7 → G7이에요.',
    'G7에서 C까지 이어지면 투 파이브 원(Ⅱ–Ⅴ–Ⅰ)이 돼요. 〈Satin Doll〉처럼 투 파이브를 다른 높이에서 되풀이해 도착을 미룰 수도 있어요.',
    '낮은 레 → 솔을 먼저 따라가세요. 셋째 화음까지 들으면 저음이 도에 닿고, 앞의 두 화음이 그곳을 준비했다는 느낌을 받을 수 있어요.',
    'Dm7 → G7 → C', twoFive],
  샘플링: ['녹음 일부를 잘라 새 곡에 가져오는 방법이에요. 짧은 북소리부터 여러 악기가 들리는 구절까지 재료가 될 수 있어요.',
    '이미 녹음된 소리의 질감을 가져오거나, 짧게 자르고 반복해 새로운 박자를 만들 수 있어요.',
    '처음 세 음의 길이와 음색을 기억해 두세요. 뒤에서 드럼이 붙어도 같은 조각이 들리는지 찾아보세요. 이 예시는 그 원리를 합성음으로 보여 줘요.',
    '짧은 구절 → 비트에 섞은 같은 구절', [...riff, ...repeat([...riff, ...beat], 2), ...repeat([...riff, ...beat], 4)]],
  리프: ['곡 속에서 다시 알아들을 수 있게 되풀이되는 짧은 선율이나 리듬이에요.',
    '목소리나 솔로가 바뀌어도 곡을 알아볼 표식을 남겨요. 여러 악기가 같은 리프를 이어받을 수도 있어요.',
    '처음 세 음의 오르내림과 길이를 외워 보세요. 두 번째 등장 때 드럼이 붙어도 그 모양을 흥얼거릴 수 있는지 확인해 보세요.',
    '짧은 선율 → 박자 위의 같은 선율', [...riff, ...repeat([...riff, ...beat], 2)]],
  뱀프: ['짧은 화음이나 리듬 구절을 반주에서 되풀이하는 방식이에요.',
    '보컬이나 솔로가 길이를 바꾸거나 새 선율을 연주해도 함께 돌아갈 자리를 줘요.',
    '낮은 세 음을 따라가다 높고 짧은 선율이 들어온 뒤에도 같은 순서로 돌아오는지 들어보세요.',
    '반복 구절 위에 멜로디 얹기', [...bass, ...repeat(bass, 2), ...repeat([...bass, ...backbeat], 4)]],
  즉흥연주: ['연주하는 순간 음의 순서나 리듬을 고르며 선율을 만드는 연주예요.',
    '같은 곡의 박과 화음 안에서도 연주자가 멜로디를 늘이거나 새로운 음을 넣어 자기 식으로 말을 건넬 수 있어요.',
    '낮은 반주를 기준으로 두 차례를 비교해 보세요. 첫 선율은 위로 올라가고 둘째는 쉰 뒤 높은 음에서 출발해요.',
    '같은 반주 위의 두 멜로디', [...bass, ...riff, ...repeat([...bass, ...backbeat], 2)]],
  '애시드 재즈': ['1980년대 후반 영국 클럽에서 알려진 음악 흐름이에요. 재즈의 화음·연주가 펑크와 소울, 춤을 위한 비트와 어울려요.',
    '반복되는 리듬 위에 재즈 화음이나 솔로가 올라와, 연주에 귀를 기울이면서도 일정한 박으로 몸을 움직일 수 있어요.',
    '낮은 베이스와 드럼을 먼저 따라가세요. 그 흐름은 계속되는 동안 짧은 건반 화음이 박 사이 어디에 끼어드는지 들어보세요.',
    '펑크 리듬 위의 재즈 화음', [...groove, tone(.25, [58, 63, 67, 72], .3), ...repeat(groove, 2), tone(3.25, [57, 62, 65, 69], .3)]],
  그루브: ['박을 중심으로 베이스, 드럼, 기타 같은 소리가 맞물리면서 느껴지는 리듬감이에요.',
    '반복되는 강세와 빈자리 덕분에 다음에 어디서 고개를 끄덕이거나 발을 디딜지 몸이 예상할 수 있어요.',
    '먼저 낮은 베이스만 듣고, 다른 소리들이 들어오면 베이스가 쉬는 틈을 들어보세요. 그 틈을 채우는 음을 따라 손뼉을 쳐 보세요.',
    '베이스만 → 높은 음과 드럼 추가', [...bass, ...repeat(groove, 2), ...repeat(groove, 4)]],
  싱코페이션: ['강세가 약한 박이나 정박 사이로 옮겨 예상한 박자에 변화를 주는 리듬이에요.',
    '박의 기준은 유지하면서 앞당기거나 뒤로 미는 느낌을 만들어요. 짧은 기타나 베이스가 드럼의 틈에 들어갈 때 자주 들려요.',
    '낮은 박자 소리에 맞춰 발을 움직이세요. 뒤쪽 예시에서 높은 음이 발을 디디는 순간 사이에 더 자주 끼어드는지 비교해 보세요.',
    '고른 높은 음 → 박 사이를 강조한 높은 음', [...beat, ...straight, ...repeat([...beat, ...syncopated], 2)]],
  '재즈 스탠더드': ['재즈 연주자들이 공통으로 익혀 여러 방식으로 연주해 온 곡이에요.',
    '처음 만난 연주자끼리도 아는 멜로디와 화음 구조를 바탕으로 함께 연주하고 즉흥연주를 이어갈 수 있어요.',
    '짧은 예시의 같은 멜로디를 두 번 들어 보세요. 두 번째엔 반주가 달라져도 선율의 모양으로 같은 곡임을 알아들을 수 있어요.',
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
const chordRoles = {
  '': '으뜸화음으로 쓰이면 멜로디가 돌아오는 안정된 자리를 만들어요.',
  m: '장화음에 비해 셋째 음이 반음 낮아요. 단조에서 중심 화음으로 쓰일 수 있어요.',
  maj7: '장화음 위에 장7도를 더해 중심에 도착하면서도 위쪽에 여운을 남길 수 있어요.',
  m7: '단화음 위에 단7도를 더해요. 투 파이브에서 첫 화음으로 다음 화음을 준비할 수 있어요.',
  7: '장3도와 단7도 사이의 긴장이 다음 화음으로 향하는 힘을 만들어요.',
  9: '도미넌트 7화음의 진행 방향을 유지하면서 위쪽에 9도를 더해 색을 바꿔요.',
  maj9: '장7화음에 9도를 더해 안정적인 화음의 색을 넓혀요.',
  m9: '단7화음에 9도를 더해 단화음의 성격을 유지하고 위쪽 음에 여운을 더해요.',
  sus4: '셋째 음 자리에 넷째 음이 있어요. 그 음이 장화음의 셋째 음으로 내려가며 풀릴 수 있어요.',
  sus2: '셋째 음 자리에 둘째 음이 있어요. 둘째 음을 길게 두거나 셋째 음 쪽으로 움직일 수 있어요.',
  dim: '감5도가 들어 있어 음을 가까운 곳으로 움직여 이어 주는 화음으로 쓰여요.',
  aug: '높아진 다섯째 음이 반음 더 올라가 다음 화음으로 이어질 수 있어요.',
};
export const studyTerms = Object.keys(terms);
export const studyChords = ['E9', 'A7', 'Dmaj7', 'Dm7', 'G7', 'Em7', 'C'];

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
  return [`${symbol}는 ${name}이에요.`, chordRoles[quality],
    '낮은 음부터 하나씩 듣고, 같은 음을 한꺼번에 들을 때도 첫 음과 마지막 음을 찾을 수 있는지 확인해 보세요.',
    notes, [...chord.map((midi, i) => tone(i * .3, [midi], .27)), tone(chord.length * .3 + .15, chord, 1)]];
}

export function getMusicLesson(title) {
  const match = new RegExp(`^${chordPattern}$`).exec(title);
  const lesson = match ? chordLesson(...match) : Object.hasOwn(terms, title) ? terms[title] : null;
  if (!lesson) return null;
  const [description, role, listening, example, events] = lesson;
  return { description, role, listening, example, events };
}

export function musicStoryParts(story) {
  const parts = [];
  let end = 0;
  // 한글 조사는 코드에 바로 붙을 수 있고, 영문 제목 안의 문자는 코드로 보지 않는다.
  const pattern = new RegExp(`${termPattern}|(?<![A-Za-z0-9])${chordPattern}(?![A-Za-z0-9#♯♭])`, 'g');
  for (const match of story.matchAll(pattern)) {
    const [text] = match;
    const { index } = match;
    if (index > end) parts.push({ text: story.slice(end, index) });
    parts.push({ text, lesson: getMusicLesson(text) });
    end = index + text.length;
  }
  if (end < story.length) parts.push({ text: story.slice(end) });
  return parts;
}
