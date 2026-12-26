import React from 'react';
import { ArrowLeft } from 'lucide-react';

interface BackButtonProps {
  label: string;
  onClick: () => void;
}

export const BackButton: React.FC<BackButtonProps> = ({ label, onClick }) => {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group hidden md:inline-flex items-center gap-2.5 mb-5 px-4 py-2 rounded-full border border-border-subtle/80 bg-bg-surface/80 backdrop-blur-sm text-xs font-bold text-text-secondary hover:text-white hover:border-brand-primary/50 hover:bg-brand-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary transition-all cursor-pointer shadow-sm"
    >
      <ArrowLeft className="w-4 h-4 text-brand-primary group-hover:-translate-x-0.5 transition-transform" aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
};
