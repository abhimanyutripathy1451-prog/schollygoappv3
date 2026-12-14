const commonPins = new Set([
    '000007', '101010', '111222', '112233', '121314', '123123', '123321',
    '123987', '159753', '222333', '258000', '520131', '654123', '696969',
    '741852', '789456',
]);

export function validatePin(pin: string): string | undefined {
    if (!/^[0-9]{6}$/.test(pin)) return 'Enter a six-digit PIN.';

    const repeats = /^(\d)\1{5}$|^(\d{2})\2{2}$|^(\d{3})\3$/.test(pin);
    const isSequence = '012345678901234'.includes(pin) || '987654321098765'.includes(pin);
    if (repeats || isSequence || commonPins.has(pin)) return 'Choose a less predictable PIN. Avoid sequences and repeated patterns.';
}
