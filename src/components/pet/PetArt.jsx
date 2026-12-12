import { petImageFor } from '../../features/pet/petImages';
import { petTypeById } from '../../features/pet/petModel.mjs';

export default function PetArt({ pet, stage, size = 44, className = '' }) {
  const type = petTypeById(pet);
  const clamped = Math.max(0, Math.min(5, Math.floor(stage) || 0));

  return (
    <span
      className={`pet-art pet-art-img ${className}`.trim()}
      style={{ width: size, height: size }}
    >
      <img src={petImageFor(type.id, clamped)} alt={`${type.label} · ${type.names[clamped]}`} draggable={false} />
    </span>
  );
}
