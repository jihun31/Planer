import maomao1 from '../../assets/pets/maomao-1.webp';
import maomao2 from '../../assets/pets/maomao-2.webp';
import maomao3 from '../../assets/pets/maomao-3.webp';
import maomao4 from '../../assets/pets/maomao-4.webp';
import maomao5 from '../../assets/pets/maomao-5.webp';

// 0단계 전용 그림이 없으면 stages[0]을 null로 두고, 1단계 그림을 흐리게 임시 표시한다.
// 나중에 0단계 그림이 생기면 [maomao0, maomao1, ...]처럼 한 칸만 바꿔 끼운다.
const PET_IMAGES = {
  maomao: [null, maomao1, maomao2, maomao3, maomao4, maomao5],
};

export function petImageFor(petId, stage) {
  const stages = PET_IMAGES[petId];
  if (!stages) return null;
  const clamped = Math.max(0, Math.min(5, Math.floor(stage) || 0));
  if (stages[clamped]) return { src: stages[clamped], muted: false };
  return { src: stages[1], muted: true };
}
