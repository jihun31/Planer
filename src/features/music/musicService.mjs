import { collection, doc, onSnapshot, runTransaction, updateDoc } from 'firebase/firestore';
import { nextMorningTrack } from './musicModel.mjs';

export function createMusicStore(db) {
  const gallery = uid => doc(db, 'musicGalleries', uid);
  const seriesRef = (uid, id) => doc(gallery(uid), 'series', id);
  const dayRef = (uid, date) => doc(gallery(uid), 'days', date);
  const rows = snap => snap.docs.map(d => ({ ...d.data(), id: d.id }));
  return {
    watchActive: (uid, cb, fail) => onSnapshot(gallery(uid), snap => cb(snap.data()?.activeSeries ?? ''), fail),
    watchSeries: (uid, cb, fail) => onSnapshot(collection(gallery(uid), 'series'), snap => cb(rows(snap)), fail),
    // Firestore 기본 조회는 문서 ID 오름차순이다. 역순은 화면에 전달하기 전에 적용한다.
    watchDays: (uid, cb, fail) => onSnapshot(collection(gallery(uid), 'days'),
      snap => cb(rows(snap).reverse()), fail),

    // 한 파일의 순서와 곡을 함께 교체한다. 이미 본 곡·선택한 시리즈는 다시 불러와도 유지한다.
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
      const series = seriesRef(uid, root.data().activeSeries);
      const snapshot = await tx.get(series);
      const next = nextMorningTrack(existing.exists(), snapshot.data());
      if (!next) return;
      const track = await tx.get(doc(series, 'tracks', next.id));
      if (!track.exists()) throw new Error('곡 정보를 불러오지 못했어요.');
      tx.update(series, { seen: [...snapshot.data().seen, next.id] });
      tx.set(day, { seriesName: snapshot.data().name, number: next.number, track: track.data(), liked: false });
    }),
    like: (uid, date, liked) => updateDoc(dayRef(uid, date), { liked }),
  };
}
