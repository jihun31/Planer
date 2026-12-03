import { useId, useMemo } from 'react';
import { petImageFor } from '../../features/pet/petImages';
import { petTypeById } from '../../features/pet/petModel.mjs';
import { petSvgMarkup } from '../../features/pet/petSvg.mjs';

export default function PetArt({ pet, stage, size = 44, className = '' }) {
  const rawId = useId();
  const prefix = `p${rawId.replace(/[^a-zA-Z0-9]/g, '')}-`;
  const type = petTypeById(pet);
  const clamped = Math.max(0, Math.min(5, Math.floor(stage) || 0));
  const image = petImageFor(type.id, clamped);
  const html = useMemo(() => (image ? '' : petSvgMarkup(type.id, clamped, prefix)), [image, type.id, clamped, prefix]);

  if (image) {
    return (
      <span
        className={`pet-art pet-art-img${image.muted ? ' is-muted' : ''} ${className}`.trim()}
        style={{ width: size, height: size }}
      >
        <img src={image.src} alt={`${clamped}단계 ${type.names[clamped]}`} draggable={false} />
      </span>
    );
  }

  return (
    <span
      className={`pet-art ${className}`.trim()}
      style={{ width: size, height: size }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
