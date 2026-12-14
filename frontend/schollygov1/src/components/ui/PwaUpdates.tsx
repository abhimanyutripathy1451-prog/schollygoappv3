import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type Dispatch, type SetStateAction, type ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button } from './Button';

const IDLE_MS = 3000;
const REMIND_MS = 30 * 60 * 1000;
const UpdateBlocks = createContext<Dispatch<SetStateAction<number>> | null>(null);

// Independent routes, forms and dialogs may overlap. Each releases only its own block.
export function useDeferUpdate(active: boolean) {
    const change = useContext(UpdateBlocks);
    useLayoutEffect(() => {
        if (!active || !change) return;
        change(count => count + 1);
        return () => change(count => count - 1);
    }, [active, change]);
}

export function PwaUpdates({ blocked, children }: { blocked: boolean; children: ReactNode }) {
    const [blocks, setBlocks] = useState(0);
    const [update, setUpdate] = useState<{ worker: ServiceWorker; active: boolean } | null>(null);
    const [idle, setIdle] = useState(false);
    const [laterUntil, setLaterUntil] = useState(0);
    const [applying, setApplying] = useState(false);
    const [failed, setFailed] = useState(false);
    const banner = useRef<HTMLElement>(null);
    const safe = !blocked && blocks === 0;

    useEffect(() => {
        if (!('serviceWorker' in navigator)) return;
        const container = navigator.serviceWorker;
        let disposed = false;
        let registration: ServiceWorkerRegistration | undefined;
        let installing: ServiceWorker | null = null;
        let controller = container.controller;
        let lastCheck = Date.now();

        const inspect = () => {
            if (registration?.waiting && registration.active) setUpdate({ worker: registration.waiting, active: false });
        };
        const watch = () => {
            installing?.removeEventListener('statechange', inspect);
            installing = registration?.installing ?? null;
            installing?.addEventListener('statechange', inspect);
            inspect();
        };
        const changed = () => {
            // Another tab can activate an update. Never reload this tab without consent.
            if (controller && container.controller && controller !== container.controller) {
                setUpdate({ worker: container.controller, active: true });
            }
            controller = container.controller;
        };
        const checkOnReturn = () => {
            if (!registration || document.hidden || !navigator.onLine || Date.now() - lastCheck < 3600000) return;
            lastCheck = Date.now();
            void registration.update().catch(() => { /* Keep the current version if offline. */ });
        };
        container.addEventListener('controllerchange', changed);
        document.addEventListener('visibilitychange', checkOnReturn);
        void container.ready.then(ready => {
            if (disposed) return;
            registration = ready;
            registration.addEventListener('updatefound', watch);
            watch();
        });
        return () => {
            disposed = true;
            container.removeEventListener('controllerchange', changed);
            document.removeEventListener('visibilitychange', checkOnReturn);
            registration?.removeEventListener('updatefound', watch);
            installing?.removeEventListener('statechange', inspect);
        };
    }, []);

    useEffect(() => {
        setIdle(false);
        if (!update || !safe || applying) return;
        let timer: number;
        const activity = (event?: Event) => {
            if (event instanceof KeyboardEvent && event.key === 'Tab') return;
            if (event?.target instanceof Node && banner.current?.contains(event.target)) return;
            window.clearTimeout(timer);
            setIdle(false);
            if (!document.hidden) {
                timer = window.setTimeout(() => setIdle(true), Math.max(IDLE_MS, laterUntil - Date.now()));
            }
        };
        const events = ['pointerdown', 'keydown', 'scroll', 'visibilitychange'];
        for (const event of events) document.addEventListener(event, activity, true);
        activity();
        return () => {
            window.clearTimeout(timer);
            for (const event of events) document.removeEventListener(event, activity, true);
        };
    }, [safe, update, applying, laterUntil]);

    useEffect(() => {
        if (!applying || !update) return;
        if (!safe || document.hidden || !navigator.onLine) {
            setApplying(false);
            return;
        }
        if (update.active) {
            window.location.reload();
            return;
        }
        const timer = window.setTimeout(() => {
            setApplying(false);
            setFailed(true);
        }, 15000);
        return () => window.clearTimeout(timer);
    }, [applying, update, safe]);

    function apply() {
        if (!safe || !update || document.hidden || !navigator.onLine) return;
        setFailed(false);
        setApplying(true);
        if (update.worker.state === 'installed') update.worker.postMessage({ type: 'SKIP_WAITING' });
    }

    return (
        <UpdateBlocks.Provider value={setBlocks}>
            {children}
            {safe && update && (idle || applying) && (
                <aside ref={banner} aria-label="App update" aria-live="polite"
                    className="fixed inset-x-4 bottom-24 z-[110] mx-auto max-w-sm rounded-2xl border border-border-subtle bg-bg-surface p-5 text-text-primary shadow-2xl sm:left-auto sm:right-6 md:bottom-6">
                    <div className="flex items-center gap-3">
                        <RefreshCw aria-hidden="true" className="size-5 shrink-0 text-brand-primary" />
                        <h2 className="font-bold">{applying ? 'Updating SchollyGo…' : 'A SchollyGo update is ready'}</h2>
                    </div>
                    <p className="mt-2 text-sm text-text-secondary">
                        {failed ? 'The update took too long. Try again when connected.' : 'The app will reload when you update.'}
                    </p>
                    <div className="mt-4 flex flex-wrap justify-end gap-2">
                        <Button size="sm" variant="ghost" disabled={applying}
                            onClick={() => setLaterUntil(Date.now() + REMIND_MS)}>Later</Button>
                        <Button size="sm" onClick={apply} isLoading={applying}>Update Now</Button>
                    </div>
                </aside>
            )}
        </UpdateBlocks.Provider>
    );
}
