const reservedUsernames = new Set(['admin', 'administrator', 'api', 'root', 'schollygo', 'support', 'system']);

export function normalizeUsername(value: string) {
    return value.trim().replace(/[A-Z]/g, letter => letter.toLowerCase());
}

export function validateUsername(value: string) {
    if (!/^[a-z0-9_]{3,50}$/.test(value)) return 'Use 3–50 ASCII letters, digits or underscores for your username.';
    if (reservedUsernames.has(value)) return 'This username is reserved.';
}

export function isMobileNumber(value: string) {
    return /^[6-9][0-9]{9}$/.test(value);
}

export function hasSessionGrant(value: unknown, username: string) {
    return !!value && typeof value === 'object' && 'username' in value && value.username === username
        && !('access_token' in value);
}
