import { useCollection } from '../../lib/useCollection';
import { addMedia, deleteMedia, reorderMedia, subscribeMediaList, updateMedia } from './mediaService';

export const useMediaList = uid => {
  const [items, ready, error] = useCollection(uid, subscribeMediaList);
  return {
    items,
    loading: !ready,
    error,
    add: value => addMedia(uid, value),
    update: (id, value) => updateMedia(uid, id, value),
    remove: id => deleteMedia(uid, id),
    reorder: change => reorderMedia(uid, change),
  };
};
