import React from 'react';
import { Landmark, Sprout } from 'lucide-react';
import { STATION_DECK_ICONS } from '../../assets/deckIcons';
import { StationDeckLevelId } from '../../types/universe';

export interface StationDeckIconProps {
  deckId: StationDeckLevelId;
  className?: string;
}

export const StationDeckIcon: React.FC<StationDeckIconProps> = ({
  deckId,
  className = 'w-full h-full object-cover',
}) => {
  const src = STATION_DECK_ICONS[deckId];
  if (!src) {
    if (deckId === 'TREASURY') {
      return (
        <span
          aria-hidden="true"
          className={`${className} inline-flex items-center justify-center bg-amber-950/80 text-amber-300`}
        >
          <Landmark className="w-[65%] h-[65%]" />
        </span>
      );
    }
    return (
      <span
        aria-hidden="true"
        className={`${className} inline-flex items-center justify-center bg-emerald-950/80 text-emerald-300`}
      >
        <Sprout className="w-[70%] h-[70%]" />
      </span>
    );
  }
  return (
    <img
      src={src}
      alt=""
      aria-hidden="true"
      decoding="async"
      draggable={false}
      className={className}
    />
  );
};
