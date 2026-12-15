import { flattenGarden } from './gardenLayers';
import campfire from './campfire.svg?raw';
import campfireProp from './campfire-prop.svg?raw';
import garden from './garden.svg?raw';
import gardenProp from './garden-prop.svg?raw';

// 테마 id → 배경 + 가운데 소품(기차 테마는 FocusTrain이 그린다). 객체를 한 번만 만들어 다시 그릴 때 SVG가 새로 끼워지지 않게 한다(전환·움직임 유지).
export const ART = {
  campfire: { __html: campfire + campfireProp },
  garden: { __html: flattenGarden(garden) + gardenProp },
};
