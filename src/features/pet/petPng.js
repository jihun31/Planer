import { petImageFor } from './petImages';
import { petTypeById } from './petModel.mjs';
import { petSvgMarkup } from './petSvg.mjs';

const cache = new Map();

/**
 * 펫 그림(SVG·이미지)을 PNG data URL로 그린다. Windows 알림은 SVG·webp를 직접 보여 주지 못한다.
 * 알림 왼쪽 그림(48px)이 화면 배율 200%에서도 흐리지 않게 96px로 그린다. 그리지 못하면 null.
 */
export function petPngDataUrl(petId, stage, size = 96) {
  const key = `${petId}:${stage}:${size}`;
  if (!cache.has(key)) {
    const job = new Promise((resolve) => {
      const type = petTypeById(petId);
      const image = petImageFor(type.id, stage);
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          if (image?.muted) {
            ctx.filter = 'saturate(0.35)';
            ctx.globalAlpha = 0.55;
          }
          ctx.drawImage(img, 0, 0, size, size);
          resolve(canvas.toDataURL('image/png'));
        } catch { resolve(null); }
      };
      img.onerror = () => resolve(null);
      if (image) {
        img.src = image.src;
      } else {
        const svg = petSvgMarkup(type.id, stage, 'png-').replace('<svg ', `<svg width="${size}" height="${size}" `);
        img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      }
    });
    cache.set(key, job);
    job.then((url) => { if (!url) cache.delete(key); });
  }
  return cache.get(key);
}
