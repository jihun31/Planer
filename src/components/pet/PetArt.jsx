import { useId, useMemo } from 'react';
import { petSvgMarkup } from '../../features/pet/petSvg.mjs';

export default function PetArt({ pet, stage, size = 44, className = '' }) {
  const rawId = useId();
  const prefix = `p${rawId.replace(/[^a-zA-Z0-9]/g, '')}-`;
  const html = useMemo(() => petSvgMarkup(pet, stage, prefix), [pet, stage, prefix]);
  return (
    <span
      className={`pet-art ${className}`.trim()}
      style={{ width: size, height: size }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
