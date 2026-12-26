import React from 'react';

interface MidnightSkeletonProps {
  className?: string;
}

export const MidnightSkeleton: React.FC<MidnightSkeletonProps> = ({ className = '' }) => {
  return (
    <div
      className={`relative overflow-hidden bg-bg-surface-elevated/90 rounded-lg border border-brand-primary/15 shadow-inner ${className}`}
      aria-hidden="true"
    >
      <div className="absolute inset-0 -translate-x-full animate-[shimmer_1.4s_infinite] bg-gradient-to-r from-transparent via-brand-primary/15 to-transparent" />
      <style>{`
        @keyframes shimmer {
          100% { transform: translateX(100%); }
        }
      `}</style>
    </div>
  );
};
