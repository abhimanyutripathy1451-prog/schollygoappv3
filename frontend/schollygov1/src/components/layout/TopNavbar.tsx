import React from 'react';
import { Menu } from 'lucide-react';
import { AvatarContainer } from '../ui/AvatarContainer';
import { Logo } from '../ui/Logo';

interface TopNavbarProps {
  currentRoute?: string;
  fullName?: string;
  username?: string;
  avatar?: string;
  onNavigate: (route: string) => void;
  onToggleMenu?: () => void;
  onLogout?: () => void;
}

export const TopNavbar: React.FC<TopNavbarProps> = ({
  fullName,
  username,
  avatar,
  onNavigate,
  onToggleMenu,
}) => {
  const name = fullName?.trim() || username || 'Player One';
  const handle = username && name !== username ? '@' + username : '';
  return (
    <header className="sticky top-0 z-40 w-full flex items-center justify-between gap-3 px-4 md:px-6 py-2 h-16 backdrop-blur-md bg-bg-app/80 border-b border-border-subtle/50">
      {/* Left Side: Mobile Menu Toggle + Logo */}
      <div className="flex items-center gap-3 shrink-0">
        <button
          onClick={onToggleMenu}
          aria-label="Open menu"
          className="md:hidden p-1.5 -ml-1 text-text-secondary hover:text-brand-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary rounded-lg"
        >
          <Menu className="w-6 h-6" />
        </button>
        <button
          type="button"
          onClick={() => onNavigate('dashboard')}
          className="cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary rounded-lg"
        >
          <Logo className="h-6 md:h-7" />
        </button>
      </div>

      {/* Right Side: Profile */}
      <button
        type="button"
        onClick={() => onNavigate('profile')}
        aria-label={`Open profile for ${name} ${handle}`.trim()}
        title={[name, handle].filter(Boolean).join(' ')}
        className="ml-auto flex min-w-0 items-center gap-2.5 rounded-xl text-right cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2 focus-visible:ring-offset-bg-app"
      >
        <span className="hidden sm:block min-w-0">
          <span className="block truncate text-xs font-bold leading-4 text-text-primary">{name}</span>
          {handle && <span className="block truncate font-mono text-[11px] font-semibold leading-4 text-text-secondary">{handle}</span>}
        </span>
        <AvatarContainer size="sm" src={avatar} alt="" className="size-10! md:size-11! rounded-xl! border!" />
      </button>
    </header>
  );
};
