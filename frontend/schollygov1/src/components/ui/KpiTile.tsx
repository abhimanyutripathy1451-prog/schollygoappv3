import React from 'react';

interface KpiTileProps {
  label: string;
  value: React.ReactNode;
  valueClassName?: string;
  className?: string;
}

export const KpiTile: React.FC<KpiTileProps> = ({
  label,
  value,
  valueClassName = 'text-white',
  className = '',
}) => {
  return (
    <div className={`bg-black/20 backdrop-blur-sm border border-white/5 rounded-xl px-2 py-3 md:px-5 md:py-4 flex-1 min-w-0 text-center ${className}`}>
      <div className={`font-black text-xl sm:text-2xl md:text-3xl leading-none mb-1.5 ${valueClassName}`}>
        {value}
      </div>
      <div className="text-[10px] sm:text-xs font-semibold tracking-wider text-text-secondary uppercase">
        {label}
      </div>
    </div>
  );
};
