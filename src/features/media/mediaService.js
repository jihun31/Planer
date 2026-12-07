import { collection, doc, onSnapshot, runTransaction, serverTimestamp } from 'firebase/firestore';
import { db } from '../../firebase/config';
import {
  MEDIA_LIMITS, addMediaItem, changeMediaItem, readMediaItems, removeMediaItem, updateMediaItem,
} from './mediaList.mjs';

// 계정마다 문서 하나(mediaLists/{uid})에 순서대로 담는다. PC 앱과 휴대폰 웹앱이 같이 쓴다.
const listRef = uid => doc(db, 'mediaLists', uid);

export const subscribeMediaList = (uid, cb, onError) =>
  onSnapshot(listRef(uid), snapshot => cb(readMediaItems(snapshot.data()?.items)), onError);

// 다른 기기에서 동시에 고쳐도 덮어쓰지 않게, 최신 목록을 읽어 바꾼 뒤 저장한다.
const changeList = (uid, change) => runTransaction(db, async transaction => {
  const ref = listRef(uid);
  const snapshot = await transaction.get(ref);
  const items = change(readMediaItems(snapshot.data()?.items));
  if (items.length > MEDIA_LIMITS.items) throw new Error('media-list-full');
  transaction.set(ref, { items, updatedAt: serverTimestamp() });
});

export const addMedia = (uid, value) => {
  const id = doc(collection(db, 'mediaLists')).id;
  return changeList(uid, items => addMediaItem(items, id, value));
};
export const updateMedia = (uid, id, value) => changeList(uid, items => updateMediaItem(items, id, value));
// change(최신 항목) → 바꿀 필드. 봄·되돌리기·진행 +1·다 봄·되살리기에 쓴다.
export const changeMedia = (uid, id, change) => changeList(uid, items => changeMediaItem(items, id, change));
export const deleteMedia = (uid, id) => changeList(uid, items => removeMediaItem(items, id));
// reorder(최신 목록) → 새 순서. 화면에서 본 목록과 달라졌어도 최신 목록 기준으로 옮긴다.
export const reorderMedia = (uid, reorder) => changeList(uid, reorder);
