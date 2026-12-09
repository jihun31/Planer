import { collection, doc, getDocsFromServer, onSnapshot, runTransaction, setDoc, updateDoc } from 'firebase/firestore';
import { legacyTrackMatches, nextMorningTrack } from './musicModel.mjs';

export function createMusicStore(db) {
  const gallery = uid => doc(db, 'musicGalleries', uid);
  const seriesRef = (uid, id) => doc(gallery(uid), 'series', id);
  const dayRef = (uid, date) => doc(gallery(uid), 'days', date);
  const reviewRef = (series, id) => doc(series, 'reviews', id);
  const rows = snap => snap.docs.map(d => ({ ...d.data(), id: d.id }));
  return {
    watchActive: (uid, cb, fail) => onSnapshot(gallery(uid), snap => cb(snap.data()?.activeSeries ?? ''), fail),
    watchSeries: (uid, cb, fail) => onSnapshot(collection(gallery(uid), 'series'), snap => cb(rows(snap)), fail),
    // Firestore 기본 조회는 문서 ID 오름차순이다. 역순은 화면에 전달하기 전에 적용한다.
    watchDays: (uid, cb, fail) => onSnapshot(collection(gallery(uid), 'days'),
      snap => cb(rows(snap).reverse()), fail),
    watchTracks: (uid, id, cb, fail) => onSnapshot(collection(seriesRef(uid, id), 'tracks'), snap => cb(rows(snap)), fail),
    watchTrack: (uid, { seriesId, trackId }, cb, fail) => onSnapshot(doc(seriesRef(uid, seriesId), 'tracks', trackId),
      snap => cb(snap.data()), fail),
    watchReviews: (uid, id, cb, fail) => onSnapshot(collection(seriesRef(uid, id), 'reviews'), snap => cb(rows(snap)), fail),
    watchReview: (uid, { seriesId, trackId }, cb, fail) => onSnapshot(reviewRef(seriesRef(uid, seriesId), trackId),
      snap => cb(snap.data() ?? {}), fail),

    // 순서와 곡을 함께 교체하고, 곡 ID로 저장한 평가와 선택은 유지한다.
    importSeries: (uid, file, newest = true) => runTransaction(db, async tx => {
      const ref = seriesRef(uid, file.id);
      const [root, previous] = await Promise.all([tx.get(gallery(uid)), tx.get(ref)]);
      if (previous.data()?.digest === file.digest) return;
      if (!root.exists() || (newest && !root.data().selected))
        tx.set(gallery(uid), { activeSeries: file.id, selected: false });
      const order = file.tracks.map(track => track.id);
      tx.set(ref, { name: file.name, order, seen: previous.data()?.seen ?? [], digest: file.digest });
      for (const { id, ...track } of file.tracks) tx.set(doc(ref, 'tracks', id), track);
      for (const id of previous.data()?.order ?? []) {
        if (!order.includes(id)) tx.delete(doc(ref, 'tracks', id));
      }
    }),
    selectSeries: (uid, id) => updateDoc(gallery(uid), { activeSeries: id, selected: true }),
    openDay: (uid, date) => runTransaction(db, async tx => {
      const day = dayRef(uid, date);
      const existing = await tx.get(day);
      if (existing.exists()) return;
      const root = await tx.get(gallery(uid));
      if (!root.exists()) return;
      const seriesId = root.data().activeSeries;
      const series = seriesRef(uid, seriesId);
      const snapshot = await tx.get(series);
      if (!snapshot.exists()) return;
      const { order, seen, name } = snapshot.data();
      // 앞선 평가도 트랜잭션에서 읽어야 다른 기기의 별점과 카드 생성이 엇갈리지 않는다.
      for (let start = 0; start < order.length; start += 10) {
        const batch = order.slice(start, start + 10);
        const reviews = await Promise.all(batch.map(id => tx.get(reviewRef(series, id))));
        const next = nextMorningTrack(false, { order: batch }, reviews.map(review => ({ id: review.id, ...review.data() })));
        if (!next) continue;
        const track = await tx.get(doc(series, 'tracks', next.id));
        if (!track.exists()) throw new Error('곡 정보를 불러오지 못했어요.');
        // 이전 버전의 화면도 계속 읽을 수 있도록 처음 본 곡을 기록한다.
        if (!seen.includes(next.id)) tx.update(series, { seen: [...seen, next.id] });
        tx.set(day, { seriesId, trackId: next.id, seriesName: name, number: start + next.number,
          track: track.data(), liked: false });
        return;
      }
    }),
    findLegacyTrack: async (uid, card) => {
      const series = await getDocsFromServer(collection(gallery(uid), 'series'));
      const named = rows(series).filter(item => item.name === card.seriesName);
      if (named.length !== 1) return null;
      const [candidate] = named;
      const tracks = rows(await getDocsFromServer(collection(seriesRef(uid, candidate.id), 'tracks')));
      const matches = tracks.filter(track => legacyTrackMatches(candidate, card, track));
      return matches.length === 1 ? { seriesId: candidate.id, trackId: matches[0].id } : null;
    },
    saveReview: (uid, { identity, legacyDate }, patch) => {
      if (!legacyDate) return setDoc(reviewRef(seriesRef(uid, identity.seriesId), identity.trackId), patch, { merge: true });
      return runTransaction(db, async tx => {
        const day = dayRef(uid, legacyDate);
        const card = (await tx.get(day)).data();
        if (!card) throw new Error('지난 음악 카드를 찾지 못했어요.');
        if (card.seriesId) {
          tx.set(reviewRef(seriesRef(uid, card.seriesId), card.trackId), patch, { merge: true });
        } else if (identity && card.rating === undefined && card.note === undefined) {
          const series = seriesRef(uid, identity.seriesId);
          const seriesData = (await tx.get(series)).data();
          const track = (await tx.get(doc(series, 'tracks', identity.trackId))).data();
          if (!seriesData || !track || !legacyTrackMatches(seriesData, card, { ...track, id: identity.trackId })) {
            throw new Error('시리즈가 바뀌었어요. 카드를 다시 열어 주세요.');
          }
          tx.update(day, identity);
          tx.set(reviewRef(series, identity.trackId), patch, { merge: true });
        } else {
          tx.update(day, patch);
        }
      });
    },
  };
}
