import React from 'react';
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
  return (
    <img
      src={STATION_DECK_ICONS[deckId]}
      alt=""
      aria-hidden="true"
      decoding="async"
      draggable={false}
      className={className}
    />
  );
};
