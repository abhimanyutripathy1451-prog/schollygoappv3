import { BookOpen, Sparkles } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';

interface StudyPageLoaderProps {
  overlay?: boolean;
}

export default function StudyPageLoader({ overlay = false }: StudyPageLoaderProps) {
  const reduceMotion = useReducedMotion();

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading your learning space"
      className={`${overlay ? 'fixed inset-0 z-[70]' : 'min-h-screen w-full'} flex items-center justify-center bg-bg-app px-5 py-10 text-center text-white`}
    >
      <div className="flex w-full max-w-xs flex-col items-center gap-5 sm:max-w-sm sm:gap-6">
        <motion.div
          animate={reduceMotion ? undefined : { y: [0, -6, 0] }}
          transition={reduceMotion ? undefined : { duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
          className="relative flex h-20 w-20 items-center justify-center rounded-3xl border border-brand-primary/40 bg-bg-surface shadow-[0_12px_40px_rgba(250,204,21,0.12)] sm:h-24 sm:w-24"
          aria-hidden="true"
        >
          <BookOpen className="h-10 w-10 text-brand-primary sm:h-12 sm:w-12" strokeWidth={1.8} />
          <Sparkles className="absolute -right-3 -top-3 h-6 w-6 text-brand-primary sm:h-7 sm:w-7" />
        </motion.div>
        <div className="space-y-1.5">
          <p className="text-lg font-black tracking-tight sm:text-xl">Getting your learning space ready</p>
          <p className="text-sm text-text-secondary">Your next chapter is just ahead.</p>
        </div>
        <div className="h-1.5 w-36 overflow-hidden rounded-full bg-white/10 sm:w-44" aria-hidden="true">
          <motion.div
            className="h-full w-1/2 rounded-full bg-brand-primary"
            animate={reduceMotion ? undefined : { x: ['-100%', '200%'] }}
            transition={reduceMotion ? undefined : { duration: 1.1, repeat: Infinity, ease: 'easeInOut' }}
          />
        </div>
      </div>
    </div>
  );
}
