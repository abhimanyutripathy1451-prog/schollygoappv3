import type { FC, ReactNode } from 'react';
import { ChevronRight, Lock, Play } from 'lucide-react';
import { Card } from './Card';

interface LearningCardProps {
    heading: ReactNode;
    children: ReactNode;
    onOpen: () => void;
    lockedReason?: string;
    practice?: boolean;
}

export const NO_QUESTIONS = 'No questions available yet';

export const LearningCard: FC<LearningCardProps> = ({ heading, children, onOpen, lockedReason, practice }) => {
    const locked = lockedReason !== undefined;
    return (
        <Card
            variant={locked ? 'locked' : 'interactive'}
            role="button"
            aria-disabled={locked}
            tabIndex={locked ? -1 : 0}
            onClick={locked ? undefined : onOpen}
            onKeyDown={locked ? undefined : event => {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onOpen();
                }
            }}
            className={`w-full flex flex-col gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2 focus-visible:ring-offset-bg-app ${locked ? '' : 'group/learning'} ${practice ? 'p-5' : ''}`}
        >
            <div className="flex items-start justify-between w-full gap-2">
                {heading}
                <span aria-hidden="true" className={`shrink-0 size-8 sm:size-10 rounded-lg sm:rounded-xl border-2 flex items-center justify-center transition-colors ${locked
                    ? 'border-border-subtle bg-bg-surface-elevated text-text-secondary'
                    : 'bg-bg-surface border-brand-primary text-brand-primary group-hover/learning:bg-brand-primary group-hover/learning:text-black'}`}>
                    {locked ? <Lock size={17} /> : practice
                        ? <Play className="size-3 sm:size-4 fill-current ml-0.5" />
                        : <ChevronRight className="size-4 sm:size-5 ml-0.5" />}
                </span>
            </div>
            {locked && <p className="mt-2 text-sm font-medium text-text-secondary">Locked &middot; {lockedReason}</p>}
            {children}
        </Card>
    );
};
