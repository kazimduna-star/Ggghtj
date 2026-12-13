import React from 'react';
import { MB_LOGO_DATA_URI } from '../assets/logoDataUri';

interface AnimeOnLogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  showText?: boolean;
}

export const MB_UNIVERSE_LOGO_URL = MB_LOGO_DATA_URI;

export const AnimeOnLogo: React.FC<AnimeOnLogoProps> = ({
  className = '',
  size = 'md',
  showText = true,
}) => {
  const iconSizes = {
    sm: 'w-8 h-8',
    md: 'w-10 h-10 sm:w-11 sm:h-11',
    lg: 'w-14 h-14',
  };

  const textSizes = {
    sm: 'text-base sm:text-lg',
    md: 'text-lg sm:text-xl',
    lg: 'text-2xl sm:text-3xl',
  };

  return (
    <div className={`flex items-center gap-2.5 select-none ${className}`}>
      <div
        className={`relative ${iconSizes[size]} flex-shrink-0 rounded-full overflow-hidden ring-2 ring-purple-500/60 shadow-[0_0_16px_rgba(168,85,247,0.55)] bg-[#0b0a14]`}
      >
        <img
          src={MB_UNIVERSE_LOGO_URL}
          alt="MB UNIVERSE"
          className="w-full h-full object-cover scale-[1.06]"
        />
      </div>

      {showText && (
        <div className="flex items-center gap-1 tracking-tight font-black select-none leading-none">
          <span className={`text-white ${textSizes[size]}`}>MB</span>
          <span
            className={`bg-clip-text text-transparent bg-gradient-to-r from-purple-400 via-violet-400 to-fuchsia-400 font-black ${textSizes[size]}`}
          >
            UNIVERSE
          </span>
        </div>
      )}
    </div>
  );
};
