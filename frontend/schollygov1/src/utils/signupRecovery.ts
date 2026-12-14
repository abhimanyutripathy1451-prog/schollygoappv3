const legacyPrefix = 'schollygo_signup_recovery_pending:';
const prefix = 'schollygo_recovery_pending_v2:';

// Only a pending flag goes to storage. This digest is a lookup key, never proof of identity.
export async function signupRecoveryKey(username: string) {
    const bytes = new TextEncoder().encode(prefix + username);
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    return prefix + btoa(String.fromCharCode(...new Uint8Array(hash)));
}

export async function migrateRecoveryFlags() {
    for (const key of Object.keys(localStorage).filter(key => key.startsWith(legacyPrefix))) {
        const replacement = await signupRecoveryKey(key.slice(legacyPrefix.length));
        if (localStorage.getItem(key) === '1') setPendingSignupRecovery(replacement, true);
        localStorage.removeItem(key);
    }
}

export function hasPendingSignupRecovery(key: string) {
    return localStorage.getItem(key) === '1';
}

export function setPendingSignupRecovery(key: string, pending: boolean) {
    if (!key.startsWith(prefix)) throw new Error('Invalid recovery marker');
    if (pending) localStorage.setItem(key, '1');
    else localStorage.removeItem(key);
}
