import maomao0 from '../../assets/pets/maomao-0.webp';
import maomao1 from '../../assets/pets/maomao-1.webp';
import maomao2 from '../../assets/pets/maomao-2.webp';
import maomao3 from '../../assets/pets/maomao-3.webp';
import maomao4 from '../../assets/pets/maomao-4.webp';
import maomao5 from '../../assets/pets/maomao-5.webp';

const PET_IMAGES = {
  maomao: [maomao0, maomao1, maomao2, maomao3, maomao4, maomao5],
};

export function petImageFor(petId, stage) {
  const stages = PET_IMAGES[petId];
  if (!stages) return null;
  const clamped = Math.max(0, Math.min(5, Math.floor(stage) || 0));
  return stages[clamped];
}
