import maomao0 from '../../assets/pets/maomao-0.webp';
import maomao1 from '../../assets/pets/maomao-1.webp';
import maomao2 from '../../assets/pets/maomao-2.webp';
import maomao3 from '../../assets/pets/maomao-3.webp';
import maomao4 from '../../assets/pets/maomao-4.webp';
import maomao5 from '../../assets/pets/maomao-5.webp';
import frieren0 from '../../assets/pets/frieren-0.webp';
import frieren1 from '../../assets/pets/frieren-1.webp';
import frieren2 from '../../assets/pets/frieren-2.webp';
import frieren3 from '../../assets/pets/frieren-3.webp';
import frieren4 from '../../assets/pets/frieren-4.webp';
import frieren5 from '../../assets/pets/frieren-5.webp';
import esther0 from '../../assets/pets/esther-0.webp';
import esther1 from '../../assets/pets/esther-1.webp';
import esther2 from '../../assets/pets/esther-2.webp';
import esther3 from '../../assets/pets/esther-3.webp';
import esther4 from '../../assets/pets/esther-4.webp';
import esther5 from '../../assets/pets/esther-5.webp';
import chidori0 from '../../assets/pets/chidori-0.webp';
import chidori1 from '../../assets/pets/chidori-1.webp';
import chidori2 from '../../assets/pets/chidori-2.webp';
import chidori3 from '../../assets/pets/chidori-3.webp';
import chidori4 from '../../assets/pets/chidori-4.webp';
import chidori5 from '../../assets/pets/chidori-5.webp';
import corgi0 from '../../assets/pets/corgi-0.webp';
import corgi1 from '../../assets/pets/corgi-1.webp';
import corgi2 from '../../assets/pets/corgi-2.webp';
import corgi3 from '../../assets/pets/corgi-3.webp';
import corgi4 from '../../assets/pets/corgi-4.webp';
import corgi5 from '../../assets/pets/corgi-5.webp';
import amy0 from '../../assets/pets/amy-0.webp';
import amy1 from '../../assets/pets/amy-1.webp';
import amy2 from '../../assets/pets/amy-2.webp';
import amy3 from '../../assets/pets/amy-3.webp';
import amy4 from '../../assets/pets/amy-4.webp';
import amy5 from '../../assets/pets/amy-5.webp';
import elma0 from '../../assets/pets/elma-0.webp';
import elma1 from '../../assets/pets/elma-1.webp';
import elma2 from '../../assets/pets/elma-2.webp';
import elma3 from '../../assets/pets/elma-3.webp';
import elma4 from '../../assets/pets/elma-4.webp';
import elma5 from '../../assets/pets/elma-5.webp';
import gento0 from '../../assets/pets/gento-0.webp';
import gento1 from '../../assets/pets/gento-1.webp';
import gento2 from '../../assets/pets/gento-2.webp';
import gento3 from '../../assets/pets/gento-3.webp';
import gento4 from '../../assets/pets/gento-4.webp';
import gento5 from '../../assets/pets/gento-5.webp';
import gento20 from '../../assets/pets/gento2-0.webp';
import gento21 from '../../assets/pets/gento2-1.webp';
import gento22 from '../../assets/pets/gento2-2.webp';
import gento23 from '../../assets/pets/gento2-3.webp';
import gento24 from '../../assets/pets/gento2-4.webp';
import gento25 from '../../assets/pets/gento2-5.webp';
import nininsho0 from '../../assets/pets/nininsho-0.webp';
import nininsho1 from '../../assets/pets/nininsho-1.webp';
import nininsho2 from '../../assets/pets/nininsho-2.webp';
import nininsho3 from '../../assets/pets/nininsho-3.webp';
import nininsho4 from '../../assets/pets/nininsho-4.webp';
import nininsho5 from '../../assets/pets/nininsho-5.webp';
import yorumembers0 from '../../assets/pets/yorumembers-0.webp';
import yorumembers1 from '../../assets/pets/yorumembers-1.webp';
import yorumembers2 from '../../assets/pets/yorumembers-2.webp';
import yorumembers3 from '../../assets/pets/yorumembers-3.webp';
import yorumembers4 from '../../assets/pets/yorumembers-4.webp';
import yorumembers5 from '../../assets/pets/yorumembers-5.webp';

const PET_IMAGES = {
  maomao: [maomao0, maomao1, maomao2, maomao3, maomao4, maomao5],
  frieren: [frieren0, frieren1, frieren2, frieren3, frieren4, frieren5],
  esther: [esther0, esther1, esther2, esther3, esther4, esther5],
  chidori: [chidori0, chidori1, chidori2, chidori3, chidori4, chidori5],
  corgi: [corgi0, corgi1, corgi2, corgi3, corgi4, corgi5],
  amy: [amy0, amy1, amy2, amy3, amy4, amy5],
  elma: [elma0, elma1, elma2, elma3, elma4, elma5],
  gento: [gento0, gento1, gento2, gento3, gento4, gento5],
  gento2: [gento20, gento21, gento22, gento23, gento24, gento25],
  nininsho: [nininsho0, nininsho1, nininsho2, nininsho3, nininsho4, nininsho5],
  yorumembers: [yorumembers0, yorumembers1, yorumembers2, yorumembers3, yorumembers4, yorumembers5],
};

export function petImageFor(petId, stage) {
  const stages = PET_IMAGES[petId];
  if (!stages) return null;
  const clamped = Math.max(0, Math.min(5, Math.floor(stage) || 0));
  return stages[clamped];
}
