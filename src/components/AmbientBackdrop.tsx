import React from 'react';

interface AmbientBackdropProps {
  coverSrc: string;
  hasCustomCover: boolean;
  variant?: 'default' | 'fullscreen';
  className?: string;
}

export const AmbientBackdrop: React.FC<AmbientBackdropProps> = ({
  coverSrc,
  hasCustomCover,
  variant = 'default',
  className = 'fixed inset-0 z-0',
}) => {
  // Deep calibrated scrim keeps light/pastel/white album covers legible (>= 5:1 contrast)
  // while preserving rich ambient hue behind frameless text and translucent surfaces.
  const scrimGradient =
    variant === 'fullscreen'
      ? 'linear-gradient(180deg, rgba(4, 6, 10, 0.64) 0%, rgba(4, 6, 10, 0.66) 46%, rgba(4, 6, 10, 0.90) 100%)'
      : 'linear-gradient(180deg, rgba(4, 6, 10, 0.62) 0%, rgba(4, 6, 10, 0.58) 48%, rgba(4, 6, 10, 0.88) 100%)';

  return (
    <div
      aria-hidden="true"
      className={`${className} overflow-hidden pointer-events-none bg-[#04060A]`}
    >
      {hasCustomCover && coverSrc ? (
        <>
          <img
            src={coverSrc}
            alt=""
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover scale-125 blur-[96px] saturate-[1.55] opacity-70 transition-opacity duration-700"
          />
          <div
            className="absolute inset-0"
            style={{ background: scrimGradient }}
          />
        </>
      ) : (
        <div
          className="w-full h-full"
          style={{
            background:
              'radial-gradient(circle at 75% 24%, rgba(34, 211, 238, 0.24) 0%, rgba(8, 51, 68, 0.36) 36%, rgba(4, 7, 11, 0.94) 72%, #030508 100%), linear-gradient(135deg, #030508 0%, #061826 52%, #083344 100%)',
          }}
        />
      )}
    </div>
  );
};
