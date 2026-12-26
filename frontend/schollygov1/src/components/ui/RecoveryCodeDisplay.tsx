import { useId, useState } from 'react';
import { Button } from './Button';

type RecoveryCodeDisplayProps = {
    username: string;
    title?: string;
    description?: string;
    continueLabel?: string;
    isReplacementCode?: boolean;
} & (
    { recoveryCode: string; onContinue: () => void; code?: never; onAcknowledge?: never }
    // Existing pages own their Continue button until they move to the shared interface.
    | { code: string; onAcknowledge: (saved: boolean) => void; recoveryCode?: never; onContinue?: never }
);

export function RecoveryCodeDisplay({
    username, recoveryCode, code, title = 'Save your recovery code', description,
    continueLabel = 'Continue', isReplacementCode, onContinue, onAcknowledge
}: RecoveryCodeDisplayProps) {
    const titleId = useId();
    const recoveryValue = recoveryCode ?? code;
    const [savedDetails, setSavedDetails] = useState<{ username: string; recoveryCode: string } | null>(null);
    const acknowledged = savedDetails?.username === username && savedDetails.recoveryCode === recoveryValue;
    const [feedback, setFeedback] = useState('');

    const recoveryDetails = [
        'SchollyGo — Account Recovery Details',
        '',
        `Username: ${username}`,
        `Recovery Code: ${recoveryValue}`,
        '',
        'Keep these details private and store them somewhere safe.',
        'You will need your recovery code if you forget your PIN.',
        'Never share your recovery code with anyone.',
        ''
    ].join('\n');

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(recoveryDetails);
            setFeedback('Recovery details copied.');
        } catch {
            setFeedback('Could not copy recovery details. You can select the text or try saving a copy.');
        }
    };

    const save = () => {
        let url: string | undefined;
        const link = document.createElement('a');
        try {
            url = URL.createObjectURL(new Blob([recoveryDetails], { type: 'text/plain;charset=utf-8' }));
            link.href = url;
            link.download = 'schollygo-recovery-details.txt';
            document.body.appendChild(link);
            link.click();
            setFeedback('Download requested. Check your downloads and store the file securely.');
        } catch {
            setFeedback('Could not start the download. You can copy the recovery details instead.');
        } finally {
            link.remove();
            if (url) {
                const temporaryUrl = url;
                window.setTimeout(() => URL.revokeObjectURL(temporaryUrl), 1000);
            }
        }
    };

    return (
        <section aria-labelledby={titleId} className="recovery-details mb-6 min-w-0 space-y-3 rounded-card border border-border-subtle bg-bg-surface-elevated p-4 text-left">
            <h3 id={titleId} className="font-semibold">{title}</h3>
            {description && <p className="text-sm text-text-secondary">{description}</p>}
            {isReplacementCode && <p className="text-sm font-semibold text-brand-primary">Your previous recovery code is no longer valid.</p>}
            <dl className="space-y-1">
                <dt className="text-sm text-text-secondary">Username</dt>
                <dd className="select-all whitespace-pre-wrap break-all font-mono">{username}</dd>
                <dt className="text-sm text-text-secondary">Recovery code</dt>
                <dd className="select-all whitespace-pre-wrap break-all font-mono text-brand-primary">{recoveryValue}</dd>
            </dl>
            <p className="text-sm text-text-secondary">
                This code is shown once. Keep it private and store any downloaded copy securely. You’ll need it if you forget your PIN.
            </p>
            <div className="recovery-actions grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
                <Button type="button" variant="secondary" size="sm" onClick={copy} aria-label="Copy Recovery Details">Copy <span className="ml-1">Recovery Details</span></Button>
                <Button type="button" variant="secondary" size="sm" onClick={save} aria-label="Save Recovery Details">Save <span className="ml-1">Recovery Details</span></Button>
            </div>
            <p role="status" className="text-sm text-text-secondary">{feedback}</p>
            <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={acknowledged} onChange={event => {
                    const checked = event.target.checked;
                    setSavedDetails(checked ? { username, recoveryCode: recoveryValue } : null);
                    onAcknowledge?.(checked);
                }} />
                I saved my recovery code
            </label>
            {onContinue && (
                <Button type="button" disabled={!acknowledged} fullWidth onClick={() => {
                    if (acknowledged) onContinue();
                }}>
                    {continueLabel}
                </Button>
            )}
        </section>
    );
}
