export function validatePin(pin: string): string | undefined {
    if (!/^[0-9]{6}$/.test(pin)) return 'Enter a six-digit PIN.';
}
