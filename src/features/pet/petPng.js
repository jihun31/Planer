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
      const imageSrc = petImageFor(type.id, stage);
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          canvas.getContext('2d').drawImage(img, 0, 0, size, size);
          resolve(canvas.toDataURL('image/png'));
        } catch { resolve(null); }
      };
      img.onerror = () => resolve(null);
      if (imageSrc) {
        img.src = imageSrc;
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

const trimCache = new Map();
// 타이머 팝업 그림 박스 높이(84px)의 2배로 그려 화면 배율 200%에서도 흐리지 않게 한다.
const TRIM_HEIGHT = 168;
const TRIM_SOURCE = 256;

/**
 * 펫 그림의 투명 여백을 잘라 낸 PNG data URL과 가로세로 비율(폭/높이)을 돌려준다.
 * 타이머 팝업은 그림을 왼쪽 여백에 붙이고 창 폭을 그림 비율에 맞추므로 여백이 없어야 한다.
 * 그림 파일을 미리 잘라 두지 않고 그때그때 계산한다: 펫·그림이 늘어도 따로 맞출 데이터가 없다. 그리지 못하면 null.
 */
export function petTrimmedArt(petId, stage) {
  const key = `${petId}:${stage}`;
  if (!trimCache.has(key)) {
    const job = new Promise((resolve) => {
      const type = petTypeById(petId);
      const imageSrc = petImageFor(type.id, stage);
      const img = new Image();
      img.onload = () => {
        try {
          const w = imageSrc ? img.naturalWidth : TRIM_SOURCE;
          const h = imageSrc ? img.naturalHeight : TRIM_SOURCE;
          const source = document.createElement('canvas');
          source.width = w;
          source.height = h;
          const ctx = source.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(img, 0, 0, w, h);
          const data = ctx.getImageData(0, 0, w, h).data;
          let x0 = w, y0 = h, x1 = -1, y1 = -1;
          for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
              if (data[(y * w + x) * 4 + 3] <= 16) continue;
              if (x < x0) x0 = x;
              if (x > x1) x1 = x;
              if (y < y0) y0 = y;
              if (y > y1) y1 = y;
            }
          }
          if (x1 < 0) { x0 = 0; y0 = 0; x1 = w - 1; y1 = h - 1; }
          const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
          const scale = Math.min(1, TRIM_HEIGHT / ch);
          const out = document.createElement('canvas');
          out.width = Math.max(1, Math.round(cw * scale));
          out.height = Math.max(1, Math.round(ch * scale));
          out.getContext('2d').drawImage(source, x0, y0, cw, ch, 0, 0, out.width, out.height);
          resolve({ src: out.toDataURL('image/png'), ratio: cw / ch });
        } catch { resolve(null); }
      };
      img.onerror = () => resolve(null);
      if (imageSrc) {
        img.src = imageSrc;
      } else {
        const svg = petSvgMarkup(type.id, stage, 'trim-').replace('<svg ', `<svg width="${TRIM_SOURCE}" height="${TRIM_SOURCE}" `);
        img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      }
    });
    trimCache.set(key, job);
    job.then((art) => { if (!art) trimCache.delete(key); });
  }
  return trimCache.get(key);
}
