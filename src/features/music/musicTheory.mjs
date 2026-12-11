const tone = (beat, notes, length = .72, sound = 'harmony') => ({ beat, notes, length, sound });
const progression = (...chords) => chords.map((notes, i) => tone(i, notes));
const arpeggioThenChord = chord => [
  ...chord.map((midi, i) => tone(i * .26, [midi], .24)),
  tone(chord.length * .26 + .12, chord, .95),
];

const cMajor = [48, 52, 55];
const cMinor = [48, 51, 55];
const dMajor = [50, 54, 57];
const dMaj7 = [50, 54, 57, 61];
const dDom7 = [50, 54, 57, 60];
const gDom7 = [43, 53, 59, 62];
const cHome = [48, 52, 60, 64];
const resolution = progression(gDom7, cHome);
const twoFive = progression([50, 53, 57, 60], gDom7, cHome);
const riff = [tone(0, [60], .26), tone(.5, [63], .22), tone(1, [67], .48)];
const repeat = (phrase, beat) => phrase.map(event => ({ ...event, beat: event.beat + beat }));
const bass = [tone(0, [43], .42, 'bass'), tone(.75, [46], .15, 'bass'), tone(1.5, [48], .32, 'bass')];
const backbeat = [tone(.5, [72], .22), tone(1.25, [70], .17), tone(1.75, [72], .18)];
const beat = [tone(0, [36], .16, 'beat'), tone(.5, [47], .12, 'beat'), tone(1, [36], .16, 'beat'), tone(1.5, [47], .12, 'beat')];
const groove = [...bass, ...backbeat, ...beat];
const vampEvents = [...bass, ...repeat(bass, 2), ...repeat([...bass, ...backbeat], 4)];
const straight = [0, .5, 1, 1.5].map(at => tone(at, [72], .18));
const syncopated = [0, .75, 1.25, 1.75].map(at => tone(at, [72], .18));
const acidEvents = [...groove, tone(.25, [58, 63, 67, 72], .3), ...repeat(groove, 2), tone(3.25, [57, 62, 65, 69], .3)];
const steadyPulse = beat.filter(event => Number.isInteger(event.beat));
const straightBeat = [...steadyPulse, ...straight];
const swingBeat = [...steadyPulse, ...[0, .63, 1, 1.63].map(at => tone(at, [72], .18))];
const shuffleBass = subdivision => [0, 1, 2, 3].flatMap(at => [
  tone(at, [48, 55], .38),
  tone(at + subdivision, [48, 57], .18),
]);
const evenBass = shuffleBass(.5);
const shuffledBass = shuffleBass(2 / 3);
const bluesPhrase = third => [tone(0, cMajor, 2.5), tone(0, [60], .38), tone(.5, [third], .38),
  tone(1, [67], .6), tone(2, [60], .48)];
const plainMelody = bluesPhrase(64);
const blueMelody = bluesPhrase(63);
const bossaBass = [tone(0, [48], .7), tone(2, [43], .7), tone(4, [48], .7), tone(6, [43], .7)];
const bossaChords = positions => positions.map(at => tone(at, [64, 67, 71], .25));
const onBeatChords = [...bossaBass, ...bossaChords([0, 1, 3, 5, 6])];
const offBeatChords = [...bossaBass, ...bossaChords([0, 1.5, 3, 5, 6.5])];

const basics = {
  '1. 음과 거리 (도)': {
    description: '기준이 되는 음에서 몇 칸 떨어져 있는지를 세는 말이에요. 3도·5도·7도 같은 숫자가 바로 그 거리예요.',
    role: '도(1)를 기준으로 레(2), 미(3), 파(4), 솔(5), 라(6), 시(7) 순서대로 세요. 코드 이름에 붙는 7 같은 숫자는 기준음에서 7번째 음을 하나 더 얹었다는 뜻이에요.',
    listening: '기준음(도) 하나만 들을 때와, 3번째 음(미)이나 7번째 음(시)을 함께 들을 때 분위기가 어떻게 달라지는지 비교해 보세요.',
    example: '도 → 도+미(3도) → 도+시(7도)',
    events: [tone(0, [60], .55), tone(.8, [60, 64], .65), tone(1.7, [60, 71], .85)],
    examples: [
      { label: '기준음만 (도)', hint: '1도 · 출발점', events: [tone(0, [60], .75)] },
      { label: '3도 (도 + 미)', hint: '밝은 뼈대', events: [tone(0, [60], .35), tone(.45, [64], .35), tone(.95, [60, 64], .85)] },
      { label: '7도 (도 + 시)', hint: '세련된 여운', events: [tone(0, [60], .35), tone(.45, [71], .35), tone(.95, [60, 71], .85)] },
    ],
  },
  '2. 기본 화음 (장·단화음)': {
    description: '음 3개(1·3·5번째 음)를 쌓아 만드는 가장 기본 코드예요. 가운데 음 하나에 따라 밝거나 차분해져요.',
    role: 'C, D, G처럼 뒤에 아무것도 안 붙은 코드는 밝은 장화음이고, Cm, Dm처럼 m이 붙으면 가운데 음을 반음 낮춘 차분한 단화음이에요. 모든 재즈 코드는 이 3개 음을 뼈대로 삼아요.',
    listening: 'C(장화음)와 Cm(단화음)을 번갈아 눌러 보세요. 음 딱 하나만 바뀌었는데도 표정이 확 달라지는 걸 바로 느낄 수 있어요.',
    example: 'C(밝음) → Cm(차분함)',
    events: progression(cMajor, cMinor),
    examples: [
      { label: '장화음 C (도·미·솔)', hint: '밝고 안정적', events: arpeggioThenChord(cMajor) },
      { label: '단화음 Cm (도·미♭·솔)', hint: '차분하고 쓸쓸함', events: arpeggioThenChord(cMinor) },
      { label: '연달아 비교 (C → Cm)', hint: '가운데 음 변화', events: progression(cMajor, cMinor) },
    ],
  },
  '3. 7화음 (maj7 · 7 · m7)': {
    description: '기본 3화음 위에 7번째 음을 하나 더 얹은 코드예요. 이 7번째 음 덕분에 우리가 아는 세련된 재즈 소리가 나요.',
    role: '예를 들어 Dmaj7에서 앞의 D는 밝은 기본 뼈대(장화음), 뒤의 maj7은 그 위에 맑고 투명한 7번째 음을 얹는다는 뜻이에요. 반면 그냥 7(D7, G7)은 7번째 음을 살짝 낮춰서 다음 코드로 넘어가고 싶게 만들어요.',
    listening: '먼저 기본 D를 듣고, 바로 Dmaj7과 D7을 차례로 눌러 보세요. 담백함 → 몽환적인 여운 → 다음이 궁금한 긴장감으로 색이 바뀌어요.',
    example: 'D → Dmaj7 → D7',
    events: progression(dMajor, dMaj7, dDom7),
    examples: [
      { label: '기본 화음 D', hint: '깔끔하고 담백함', events: arpeggioThenChord(dMajor) },
      { label: '장7화음 Dmaj7', hint: '맑고 몽환적인 여운', events: arpeggioThenChord(dMaj7) },
      { label: '도미넌트 7화음 D7', hint: '다음 코드로 밀어주는 긴장', events: arpeggioThenChord(dDom7) },
    ],
  },
  '4. 도미넌트와 해결': {
    description: '집처럼 편한 코드로 돌아가기 직전에, 살짝 불안한 긴장을 만들어 다음 코드를 기다리게 하는 힘이에요.',
    role: 'G7 같은 코드가 바로 이 역할(도미넌트)을 맡아요. 문장을 끝맺기 직전에 숨을 들이마시는 순간처럼, G7에서 멈추면 어색하고 C로 넘어가야 비로소 편안하게 끝난 느낌이 들어요.',
    listening: '먼저 G7에서 딱 멈춰 보고, 다음으로 G7 → C까지 끝까지 들어 보세요. 두 번째 소리에서 귀가 탁 놓이는 편안함이 바로 해결이에요.',
    example: 'G7 → C',
    events: resolution,
    examples: [
      { label: 'G7에서 멈추기', hint: '아직 안 끝난 느낌', events: [tone(0, gDom7, 1.0)] },
      { label: 'G7 → C로 끝내기', hint: '집에 돌아온 편안함', events: resolution },
    ],
  },
  '5. 재즈의 대표 흐름': {
    description: '재즈 곡에서 가장 자주 만나는 두 가지 뼈대예요. 집으로 돌아가는 3단계 발걸음(투 파이브)과, 짧은 반주를 계속 돌리는 방식(뱀프)이에요.',
    role: 'Dm7 → G7 → C처럼 두 걸음을 디뎌 편한 자리에 도착하는 흐름이 투 파이브예요. 반대로 짧은 피아노나 베이스 구절을 계속 반복하며 그 위에서 자유롭게 연주하는 방식이 뱀프예요.',
    listening: '투 파이브에서는 3번째 코드에서 착지하는 느낌을, 뱀프에서는 바닥 리듬이 계속 도는 가운데 멜로디가 얹히는 느낌을 들어 보세요.',
    example: 'Dm7 → G7 → C',
    events: twoFive,
    examples: [
      { label: '투 파이브 (Dm7 → G7 → C)', hint: '자연스럽게 착지', events: twoFive },
      { label: '뱀프 (반복 반주 + 멜로디)', hint: '기둥 위에서 자유롭게', events: vampEvents },
    ],
  },
};

const terms = {
  도미넌트: {
    description: '편안한 중심 코드(집)로 돌아가기 직전에, 다음 코드로 귀를 끌어당기는 긴장감 있는 코드예요.',
    role: '노래에 앞으로 나아가는 방향을 줘요. G7을 들으면 자연스럽게 C를 기다리게 되고, 〈브레멘〉처럼 이런 코드가 연달아 나오면 계속 앞으로 밀고 가는 느낌이 생겨요.',
    listening: 'G7만 듣고 멈추면 어딘가 덜 끝난 기분이 들어요. 이어서 G7 → C를 들으면 귀가 편안하게 내려앉는 차이를 바로 느낄 수 있어요.',
    example: 'G7 → C',
    events: resolution,
    basicRef: '4. 도미넌트와 해결',
    examples: [
      { label: 'G7에서 멈추기', hint: '다음이 기다려지는 긴장', events: [tone(0, gDom7, 1.0)] },
      { label: 'G7 → C', hint: '편안하게 풀리는 순간', events: resolution },
    ],
  },
  '긴장과 해소': {
    description: '다음 소리가 빨리 나왔으면 하고 기다리는 느낌(긴장)과, 그 기다림이 시원하게 풀리는 순간(해소)이에요.',
    role: '음악이 지루하지 않게 밀당을 만들어요. 바로 풀어 주면 문장이 깔끔하게 끝나고, 조금 미루면 이야기가 계속 이어지는 재미가 생겨요.',
    listening: '첫 코드에서 멈췄을 때의 답답함과, 두 번째 코드까지 들었을 때 마음이 놓이는 순간을 번갈아 비교해 보세요.',
    example: 'G7 → C',
    events: resolution,
    basicRef: '4. 도미넌트와 해결',
    examples: [
      { label: '긴장만 듣기 (G7)', hint: '기다림', events: [tone(0, gDom7, 1.0)] },
      { label: '긴장 → 해소 (G7 → C)', hint: '풀림', events: resolution },
    ],
  },
  '투 파이브': {
    description: '재즈에서 편한 자리로 돌아가기 전에 자주 밟는 2단계 준비 동작(예: Dm7 → G7)이에요.',
    role: '그 뒤에 C까지 이어지면 완성(투 파이브 원)이에요. 〈Satin Doll〉처럼 이 2단계 짝을 다른 높이로 옮겨 반복하면 바로 끝나지 않고 세련되게 이어지는 느낌이 나요.',
    listening: '앞의 두 코드(Dm7 → G7)만 들을 때와, 마지막 C까지 닿았을 때의 착지감을 비교해 보세요.',
    example: 'Dm7 → G7 → C',
    events: twoFive,
    basicRef: '5. 재즈의 대표 흐름',
    examples: [
      { label: '준비만 (Dm7 → G7)', hint: '도착 직전', events: progression([50, 53, 57, 60], gDom7) },
      { label: '착지까지 (Dm7 → G7 → C)', hint: '깔끔한 마무리', events: twoFive },
    ],
  },
  뱀프: {
    description: '짧은 반주 구절을 계속 되풀이하며 곡의 바닥을 깔아주는 방식이에요.',
    role: '밑에서 같은 리듬이 든든하게 버텨 주기 때문에, 그 위에서 보컬이나 솔로 악기가 아무리 자유롭게 연주해도 길을 잃지 않아요.',
    listening: '먼저 낮은 베이스가 반복되는 바닥만 듣고, 그 위에 멜로디가 올라와도 바닥이 흔들리지 않는지 들어 보세요.',
    example: '반복 구절 위에 멜로디 얹기',
    events: vampEvents,
    basicRef: '5. 재즈의 대표 흐름',
    examples: [
      { label: '반복 바닥만 듣기', hint: '기준 리듬', events: [...bass, ...repeat(bass, 2)] },
      { label: '바닥 + 멜로디 함께', hint: '자유롭게 얹기', events: vampEvents },
    ],
  },
  '애시드 재즈': {
    description: '1980년대 후반 런던 클럽에서 시작된 스타일로, 재즈의 세련된 화음에 펑크·소울의 신나는 리듬을 섞은 음악이에요.',
    role: '조용히 앉아 감상하는 재즈와 달리, 몸이 절로 흔들리는 댄스 비트 위에 재즈 화음과 연주를 얹어 누구나 신나게 즐길 수 있어요.',
    listening: '먼저 신나는 베이스와 드럼 리듬만 듣고, 그 위에 세련된 재즈 건반 화음이 얹히며 분위기가 어떻게 바뀌는지 비교해 보세요.',
    example: '펑크 리듬 위의 재즈 화음',
    events: acidEvents,
    examples: [
      { label: '리듬만 듣기', hint: '펑크 비트', events: [...groove, ...repeat(groove, 2)] },
      { label: '리듬 + 재즈 화음', hint: '애시드 재즈', events: acidEvents },
    ],
  },
  그루브: {
    description: '베이스, 드럼, 기타 같은 악기들이 서로 빈틈을 채우며 맞물릴 때 몸이 절로 움직이게 만드는 리듬감이에요.',
    role: '단순히 박자가 빠른 게 아니라, 악기들이 같은 호흡으로 밀고 당기면서 듣는 사람이 자연스럽게 고개를 끄덕이게 만들어요.',
    listening: '베이스 혼자 연주할 때와, 드럼과 높은 음이 빈자리를 채워 줄 때 몸이 반응하는 차이를 비교해 보세요.',
    example: '베이스만 → 높은 음과 드럼 추가',
    events: [...bass, ...repeat(groove, 2), ...repeat(groove, 4)],
    examples: [
      { label: '베이스만 듣기', hint: '뼈대', events: [...bass, ...repeat(bass, 2)] },
      { label: '드럼·건반 함께', hint: '맞물리는 그루브', events: [...groove, ...repeat(groove, 2)] },
    ],
  },
  싱코페이션: {
    description: '정박("하나, 둘, 셋, 넷")을 살짝 비껴가서 박자 사이에 힘을 주는 리듬이에요.',
    role: '예상한 타이밍보다 반 박자 일찍 치고 들어가거나 살짝 미뤄서, 리듬이 훨씬 쫄깃하고 세련되게 들려요.',
    listening: '정박에 딱딱 맞춰 치는 소리와, 박자 사이에 끼어드는 소리를 바로 이어서 비교해 보세요.',
    example: '고른 정박 → 박 사이에 끼어들기',
    events: [...beat, ...straight, ...repeat([...beat, ...syncopated], 2)],
    examples: [
      { label: '정박에 맞춰 치기', hint: '반듯한 느낌', events: [...beat, ...straight] },
      { label: '박 사이에 끼어들기', hint: '쫄깃한 싱코페이션', events: [...beat, ...syncopated] },
    ],
  },
  스윙: {
    description: '한 박 안의 두 소리가 고르게 나란히 가는 대신, 뒤의 소리가 다음 박 쪽으로 살짝 붙으면서 생기는 탄력 있는 리듬감이에요. 이 느낌이 살아 있는 빅밴드 재즈 스타일을 가리키기도 해요.',
    role: '걷다가 가볍게 한 번씩 뛰는 것처럼 곡에 탄력을 줘요. 뒤의 소리를 얼마나 늦추는지는 곡의 빠르기나 연주자에 따라 달라요.',
    listening: '낮은 소리에 맞춰 발을 구르면서 높은 소리에 귀를 기울여 보세요. 두 번째 예시에서는 높은 소리 하나가 다음 발걸음 바로 앞에 붙어요.',
    example: '고른 두 소리 → 뒤의 소리를 살짝 늦추기',
    events: [...straightBeat, ...repeat(swingBeat, 2)],
    examples: [
      { label: '고른 리듬', hint: '두 소리 사이 간격이 고르게 이어져요.', events: [...straightBeat, ...repeat(straightBeat, 2)] },
      { label: '스윙 리듬', hint: '뒤의 소리가 다음 박 쪽으로 붙어요.', events: [...swingBeat, ...repeat(swingBeat, 2)] },
    ],
  },
  셔플: {
    description: '한 박을 세 칸으로 나눠 첫 칸과 마지막 칸에 소리를 놓는 리듬이에요. 가운데 칸을 건너뛰어 ‘따아-닥’ 하는 길고 짧은 간격이 생겨요.',
    role: '스윙처럼 두 소리 사이가 고르지 않고, 셔플에서는 긴 간격과 짧은 간격의 짝이 반주에서 뚜렷하게 반복돼요. 블루스나 록에서 반주가 통통 튈 때 자주 만날 수 있어요.',
    listening: '같은 두 소리가 네 번씩 오가는 반주를 비교해 보세요. 셔플에서는 두 번째 소리가 다음 박에 바짝 붙어서 길고 짧은 간격이 선명해요.',
    example: '고른 베이스 반주 → 길고 짧게 튀는 베이스 반주',
    events: shuffledBass,
    examples: [
      { label: '고른 베이스 반주', hint: '낮은 음과 높은 음이 같은 간격으로 오가요.', events: evenBass },
      { label: '셔플 베이스 반주', hint: '높은 음을 한 박의 마지막 칸에 쳐요.', events: shuffledBass },
    ],
  },
  블루스: {
    description: '미국 흑인 공동체에서 자라난 음악이에요. 속상한 마음도 익살도 담을 수 있고, 짧은 말을 되풀이하거나 악기가 노래에 대답하듯 연주하는 모습이 자주 나와요.',
    role: '같은 화음이 열두 마디마다 돌아오는 틀을 흔히 써요. 익숙한 선율에 음을 살짝 낮추거나 꺾는 블루 노트를 섞으면 말끝에 감정을 싣는 것처럼 표정이 달라져요.',
    listening: '두 선율에서 두 번째 음만 비교해 보세요. 첫 예시의 미를 두 번째 예시에서 미♭으로 낮추면, 같은 반주 위에서도 그 음이 조금 더 애잔하게 들려요.',
    example: '도·미·솔·도 → 도·미♭·솔·도',
    events: [...plainMelody, ...repeat(blueMelody, 3)],
    examples: [
      { label: '기본 선율', hint: '두 번째 음에 미를 써요.', events: plainMelody },
      { label: '블루 노트를 넣은 선율', hint: '미를 반음 낮춰 미♭으로 바꿔요.', events: blueMelody },
    ],
  },
  보사노바: {
    description: '브라질에서 삼바를 바탕으로 태어난 음악이에요. 조용한 노래와 기타 소리 안에서도 몸이 살짝 흔들릴 만큼 또렷한 리듬이 살아 있어요.',
    role: '기타의 낮은 음이 걸음처럼 박을 잡고, 위쪽에서 짧게 치는 화음이 그 걸음 사이에 들어오면서 부드러운 움직임을 만들어요.',
    listening: '두 예시 모두 낮은 음은 같은 때에 나와요. 위쪽 화음 몇 개가 박 사이로 옮겨 가는 두 번째 예시에서 어깨가 어떻게 흔들리는지 느껴 보세요.',
    example: '박에 맞춘 화음 → 걸음 사이에 들어오는 화음',
    events: offBeatChords,
    examples: [
      { label: '박에 맞춘 반주', hint: '짧은 화음이 모두 세는 박 위에 나와요.', events: onBeatChords },
      { label: '보사노바식 반주', hint: '낮은 음을 유지하고 화음 몇 개를 반 박 옮겨요.', events: offBeatChords },
    ],
  },
  '재즈 스탠더드': {
    description: '전 세계 재즈 연주자들이 공통으로 즐겨 연주하는 대표적인 명곡이에요.',
    role: '처음 만난 연주자끼리도 "〈Satin Doll〉 쳐 볼까요?" 한마디면 바로 합주할 수 있을 만큼, 멜로디와 코드가 널리 알려진 재즈의 공통 언어예요.',
    listening: '같은 멜로디라도 반주와 리듬을 바꾸면 전혀 다른 분위기처럼 들리는 걸 비교해 보세요.',
    example: '같은 멜로디, 두 가지 반주',
    events: [...riff, ...repeat([...riff, ...groove], 2)],
    examples: [
      { label: '멜로디만 듣기', hint: '원곡 뼈대', events: riff },
      { label: '신나는 반주 얹기', hint: '새로운 편곡', events: [...riff, ...groove] },
    ],
  },
};

const chordTypes = {
  '': ['장화음', [0, 4, 7]], m: ['단화음', [0, 3, 7]],
  maj7: ['장7화음', [0, 4, 7, 11]], m7: ['단7화음', [0, 3, 7, 10]],
  7: ['도미넌트 7화음', [0, 4, 7, 10]], 9: ['도미넌트 9화음', [0, 4, 7, 10, 14]],
  maj9: ['장9화음', [0, 4, 7, 11, 14]], m9: ['단9화음', [0, 3, 7, 10, 14]],
  sus4: ['서스4 화음', [0, 5, 7]], sus2: ['서스2 화음', [0, 2, 7]],
  dim: ['감화음', [0, 3, 6]], aug: ['증화음', [0, 4, 8]],
  add9: ['애드9 화음', [0, 4, 7, 14]], 5: ['파워 코드', [0, 7]],
};
const chordPattern = `([A-G])([#♯b♭]?)(maj9|maj7|add9|m9|m7|sus4|sus2|dim|aug|9|7|5|m)?`;
const rootPitch = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const letters = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const noteNames = ['도', '레', '미', '파', '솔', '라', '시'];
const degreeOffsets = { 0: 0, 2: 1, 3: 2, 4: 2, 5: 3, 6: 4, 7: 4, 8: 4, 10: 6, 11: 6, 14: 1 };

const chordSummary = {
  '': (s, base) => `${s}는 밝고 안정적인 기본 화음(장화음)이에요. ${base}를 바탕으로 가장 편안한 자리를 만들어요.`,
  m: (s, base) => `${s}는 차분하고 살짝 쓸쓸한 기본 화음(단화음)이에요. 밝은 ${base}에서 가운데 음만 반음 낮춘 소리예요.`,
  maj7: (s, base) => `${s}는 밝은 기본 화음(${base}) 위에 맑은 7번째 음을 하나 더 얹어, 세련되고 몽환적인 여운을 만든 코드예요.`,
  m7: (s, base) => `${s}는 차분한 단화음(${base}m) 위에 부드러운 7번째 음을 얹은 코드예요. 재즈에서 가장 자주 쓰이는 포근한 소리예요.`,
  7: (s, base) => `${s}는 밝은 ${base} 화음에 긴장감을 주는 7번째 음을 더해, 다음 코드로 자연스럽게 넘어가고 싶게 만드는 코드예요.`,
  9: (s, base) => `${s}는 다음 코드로 밀어주는 ${base}7 위에 9번째 음을 하나 더 얹어, 더 풍성하고 세련된 재즈 색깔을 낸 코드예요.`,
  maj9: (s, base) => `${s}는 몽환적인 ${base}maj7 위에 9번째 음을 더해, 넓고 투명하게 퍼지는 여운을 만든 코드예요.`,
  m9: (s, base) => `${s}는 부드러운 ${base}m7 위에 9번째 음을 얹어, 도시적이고 감성적인 분위기를 만드는 코드예요.`,
  sus4: (s, base) => `${s}는 ${base}의 가운데 음 대신 바로 위 음을 넣어, 잠깐 공중에 떠 있는 듯한 느낌을 주는 코드예요.`,
  sus2: (s, base) => `${s}는 ${base}의 가운데 음을 한 칸 아래 음으로 바꿔, 맑고 트인 여운을 남기는 코드예요.`,
  dim: (s) => `${s}는 음 사이를 좁게 쌓아 팽팽한 긴장감을 만들고, 두 코드 사이를 매끄럽게 이어 주는 다리 역할 코드예요.`,
  aug: (s, base) => `${s}는 ${base}의 맨 위 음을 반음 올려, 신비롭고 다음 코드로 미끄러질 듯한 느낌을 주는 코드예요.`,
  add9: (s, base) => `${s}는 밝은 ${base} 화음에 9번째 음만 하나 더 얹은 코드예요. 7번째 음이 없어서 맑고 산뜻한 여운이 나요.`,
  5: (s, base) => `${s}는 ${base} 화음에서 가운데 음을 빼고 뿌리음과 5번째 음만 울리는 파워 코드예요. 밝지도 어둡지도 않고 단단하게 들려요.`,
};

const chordRoles = {
  '': (base) => `곡이 시작되거나 편하게 끝날 때 '집' 같은 중심 역할을 해요. 뒤에 숫자가 붙는 재즈 코드들의 기본 뼈대이기도 해요(${base} 기본 3화음).`,
  m: (base) => `밝은 ${base} 화음에서 가운데 음 하나만 살짝 내린 구조예요. 감성적이거나 차분한 분위기의 중심 코드로 자주 쓰여요.`,
  maj7: (base) => `앞의 ${base}가 밝고 안정된 기본 뼈대이고, 뒤의 maj7이 맨 위에 투명한 여운을 얹는 부분이에요. 기본 ${base}보다 훨씬 세련되고 부드럽게 들려요.`,
  m7: (base) => `앞의 ${base}m이 차분한 뼈대, 뒤의 7이 부드러운 여운을 더해 줘요. 투 파이브 진행에서 첫 발걸음으로 아주 자주 나와요.`,
  7: (base) => `앞의 ${base}는 밝지만, 살짝 낮춘 7번째 음이 섞이면서 '다음 코드로 가고 싶다'는 힘(도미넌트)이 생겨요.`,
  9: (base) => `${base}7처럼 다음 코드로 밀어주는 힘은 그대로 유지하면서, 맨 위에 9번째 음을 얹어 펑크나 재즈 특유의 멋을 살려요.`,
  maj9: (base) => `${base}maj7의 맑은 안정감에 음을 하나 더 넓혀, 여유롭고 따뜻한 엔딩에 잘 어울려요.`,
  m9: (base) => `${base}m7의 차분한 색깔 위에 은은한 울림을 더해, 세련된 시티팝이나 재즈 발라드에서 자주 들려요.`,
  sus4: (base) => `잠깐 떠 있다가 기본 ${base} 화음으로 내려앉으면 아주 자연스럽게 풀려요.`,
  sus2: () => `밝지도 어둡지도 않은 열린 느낌이라, 잔잔한 도입부나 여운을 길게 남길 때 잘 쓰여요.`,
  dim: () => `짧게 거쳐 가며 다음 코드로 극적인 연결을 만들어 줘요.`,
  aug: () => `맨 위 음이 반음 더 올라가며 다음 코드로 부드럽게 이어지는 다리가 돼요.`,
  add9: (base) => `기본 ${base}의 뼈대는 그대로 두고 반짝이는 색만 더해요. 팝과 록의 기타 반주에서 자주 들려요.`,
  5: () => `찌그러뜨린 일렉트릭 기타로 쳐도 소리가 덜 탁해져서 록 반주에서 자주 써요.`,
};

const chordListening = {
  '': (s, base) => `${base}m(단화음)과 ${s}(장화음)을 번갈아 들어 보세요. 가운데 음 하나가 올라오며 표정이 환해지는 걸 느낄 수 있어요.`,
  m: (s, base) => `밝은 ${base}를 먼저 듣고 ${s}를 눌러 보세요. 가운데 음이 살짝 내려가며 차분해지는 차이가 바로 들려요.`,
  maj7: (s, base) => `먼저 기본 ${base}를 듣고 바로 ${s}를 눌러 보세요. 맨 위에서 은은하게 맴도는 한 음이 바로 maj7의 색깔이에요.`,
  m7: (s, base) => `기본 ${base}m을 먼저 듣고 ${s}를 눌러 보세요. 딱딱함이 풀리고 훨씬 부드럽게 퍼지는 느낌이 나요.`,
  7: (s, base) => `기본 ${base}와 ${s}를 비교해 본 뒤, 마지막 '해결' 버튼까지 눌러 보세요. ${s}의 긴장이 다음 코드에서 탁 풀리는 걸 귀로 바로 확인할 수 있어요.`,
  9: (s, base) => `${base}7을 먼저 듣고 ${s}를 눌러 보세요. 비슷한 진행감 위에 위쪽 색깔이 한층 세련되게 열리는 걸 들을 수 있어요.`,
};

export const studyBasics = Object.keys(basics);
export const studyTerms = Object.keys(terms);
export const studyChords = ['C', 'Cm', 'D', 'E', 'F#', 'A', 'B', 'Bm', 'C#m', 'Em', 'G#m',
  'A7', 'G7', 'Dm7', 'Em7', 'C#m7', 'Amaj7', 'Cmaj7', 'Dmaj7', 'E9', 'Cmaj9', 'Am9',
  'Esus4', 'Dsus2', 'Eadd9', 'Bdim', 'Caug', 'E5'];
const exactChord = new RegExp(`^${chordPattern}$`);
export const chordGroups = [
  ['장·단화음', ['', 'm']], ['7화음', ['maj7', '7', 'm7']], ['9화음', ['9', 'maj9', 'm9']],
  ['기타', ['sus4', 'sus2', 'add9', 'dim', 'aug', '5']],
].map(([label, qualities]) => [label, studyChords.filter(symbol => qualities.includes(exactChord.exec(symbol)[3] ?? ''))]);

const chordNotes = ([, root, accidental, quality = '']) => {
  const offset = accidental === '#' || accidental === '♯' ? 1 : accidental ? -1 : 0;
  return chordTypes[quality][1].map(interval => 48 + rootPitch[root] + offset + interval);
};

function chordLesson(match) {
  const [symbol, root, accidental, quality = ''] = match;
  const [, intervals] = chordTypes[quality];
  const chord = chordNotes(match);
  const pitch = chord[0];
  const baseName = root + (accidental || '');
  const notes = intervals.map(interval => {
    const letter = (letters.indexOf(root) + degreeOffsets[interval]) % letters.length;
    const difference = (pitch + interval - rootPitch[letters[letter]] + 6) % 12 - 6;
    return noteNames[letter] + (difference < 0 ? '♭'.repeat(-difference) : '♯'.repeat(difference));
  }).join(' · ');

  const majorTriad = [0, 4, 7].map(i => pitch + i);
  const minorTriad = [0, 3, 7].map(i => pitch + i);
  const dom7Chord = [0, 4, 7, 10].map(i => pitch + i);
  const targetHome = [0, 4, 7].map(i => pitch - 7 + i + (pitch - 7 < 45 ? 12 : 0));
  const ownEvents = arpeggioThenChord(chord);

  let examples;
  if (quality === 'maj7') {
    examples = [
      { label: `기본 화음 ${baseName}`, hint: '담백한 3화음', events: arpeggioThenChord(majorTriad) },
      { label: `${symbol} (7번째 음 추가)`, hint: notes, events: ownEvents },
    ];
  } else if (quality === 'm7') {
    examples = [
      { label: `기본 단화음 ${baseName}m`, hint: '차분한 3화음', events: arpeggioThenChord(minorTriad) },
      { label: `${symbol} (7번째 음 추가)`, hint: notes, events: ownEvents },
    ];
  } else if (quality === '7') {
    examples = [
      { label: `기본 화음 ${baseName}`, hint: '안정적', events: arpeggioThenChord(majorTriad) },
      { label: `${symbol} (긴장감)`, hint: notes, events: ownEvents },
      { label: `${symbol} → 해결`, hint: '다음 코드로 풀림', events: progression(chord, targetHome) },
    ];
  } else if (quality === '9') {
    examples = [
      { label: `${baseName}7`, hint: '기본 7화음', events: arpeggioThenChord(dom7Chord) },
      { label: `${symbol} (9번째 음 추가)`, hint: notes, events: ownEvents },
    ];
  } else if (quality === 'm') {
    examples = [
      { label: `밝은 장화음 ${baseName}`, hint: '비교용', events: arpeggioThenChord(majorTriad) },
      { label: `${symbol} (단화음)`, hint: notes, events: ownEvents },
    ];
  } else if (quality === '') {
    examples = [
      { label: `차분한 단화음 ${baseName}m`, hint: '비교용', events: arpeggioThenChord(minorTriad) },
      { label: `${symbol} (장화음)`, hint: notes, events: ownEvents },
    ];
  } else {
    examples = [
      { label: `기본 화음 ${baseName}`, hint: '비교용', events: arpeggioThenChord(majorTriad) },
      { label: symbol, hint: notes, events: ownEvents },
    ];
  }

  const basicRef = ['', 'm', 'add9', '5'].includes(quality)
    ? '2. 기본 화음 (장·단화음)'
    : quality === '7' || quality === '9'
      ? '4. 도미넌트와 해결'
      : '3. 7화음 (maj7 · 7 · m7)';

  return {
    description: chordSummary[quality](symbol, baseName),
    role: chordRoles[quality](baseName),
    listening: (chordListening[quality]
      ? chordListening[quality](symbol, baseName)
      : `기본 ${baseName} 화음과 ${symbol}을 번갈아 눌러 보며 위쪽 음이 만드는 색깔 차이를 비교해 보세요.`),
    example: notes,
    events: ownEvents,
    examples,
    basicRef,
  };
}

// 시리즈 파일에 담긴 공부 카드. 코드를 적은 카드만 소리 예시를 만든다.
function seriesLesson({ description, role, listening, chords }) {
  if (!chords?.length) return { description, role, listening };
  const events = progression(...chords.map(symbol => chordNotes(exactChord.exec(symbol))));
  const example = chords.join(' → ');
  return { description, role, listening, example, events, examples: [{ label: example, events }] };
}

export const isChordSymbol = symbol => exactChord.test(symbol);

// cards는 시리즈 파일의 공부 카드다. 앱에 있는 용어와 코드가 먼저다.
export function getMusicLesson(title, cards = []) {
  if (Object.hasOwn(basics, title)) return basics[title];
  const match = exactChord.exec(title);
  if (match) return chordLesson(match);
  if (Object.hasOwn(terms, title)) return terms[title];
  const card = cards.find(item => item.title === title);
  return card ? seriesLesson(card) : null;
}

export function musicStoryParts(story, cards = []) {
  const parts = [];
  let end = 0;
  // 〈...〉·《...》 안의 곡·작품 제목은 그대로 두고, 영문 구문 속 단일 알파벳(예: Take the A Train의 A)은 코드로 보지 않는다.
  const titleSpan = `〈[^〉]+〉|《[^》]+》`;
  const termPattern = [...studyTerms, ...cards.map(card => card.title)]
    .sort((a, b) => b.length - a.length)
    .map(term => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const pattern = new RegExp(`${titleSpan}|${termPattern}|(?<![A-Za-z0-9])${chordPattern}(?![A-Za-z0-9#♯♭])`, 'g');
  for (const match of story.matchAll(pattern)) {
    const [text] = match;
    const { index } = match;
    if (text.startsWith('〈') || text.startsWith('《')) continue;
    // 단일 대문자(A~G)는 앞뒤에 영문 단어가 이어지는 영어 문장/제목 속 단어(예: Take the A Train)라면 코드가 아니다.
    if (/^[A-G]$/.test(text)) {
      const before = story.slice(0, index);
      const after = story.slice(index + text.length);
      if (/[A-Za-z]\s+$/.test(before) || /^\s+[A-Za-z]/.test(after)) continue;
    }
    if (index > end) parts.push({ text: story.slice(end, index) });
    parts.push({ text, lesson: getMusicLesson(text, cards) });
    end = index + text.length;
  }
  if (end < story.length) parts.push({ text: story.slice(end) });
  return parts;
}
