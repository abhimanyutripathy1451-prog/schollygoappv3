import ChapterView from '../src/views/learning/ChapterView';
import ProfileView from '../src/views/dashboard/ProfileView';
import App from '../src/App';
import SignupView from '../src/views/auth/SignupView';
import LoginView from '../src/views/auth/LoginView';
import { signupRecoveryKey, hasPendingSignupRecovery, setPendingSignupRecovery } from '../src/utils/signupRecovery';
import { StrictMode, useState, type ComponentProps, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { PinInput } from '../src/components/ui/PinInput';
import { RecoveryCard } from '../src/components/ui/RecoveryCard';
import { AccountSecurity } from '../src/views/dashboard/AccountSecurity';
import { RecoveryCodeDisplay } from '../src/components/ui/RecoveryCodeDisplay';
import { API_BASE, onlineFetch } from '../src/config/api';
import { useAppStore } from '../src/stores/appStore';
import { AuthProvider, useAuthStore } from '../src/stores/auth';
import '../src/index.css';

const pause = (ms = 30) => new Promise(resolve => setTimeout(resolve, ms));
const fixture = document.querySelector<HTMLElement>('#fixture')!;
const root = createRoot(fixture);
const testWidth = Number(new URLSearchParams(location.search).get('width'));
if (testWidth > 0) fixture.style.maxWidth = `${testWidth}px`;
const cases: { name: string; error?: string }[] = [];
let renderKey = 0;

function check(condition: unknown, description: string) {
    if (!condition) throw new Error(description);
}

function render(node: ReactNode) {
    flushSync(() => root.render(<div key={++renderKey}>{node}</div>));
}

function query<T extends HTMLElement>(selector: string): T {
    const item = fixture.querySelector<T>(selector);
    if (!item) throw new Error(`Missing element: ${selector}`);
    return item;
}

function button(label: string) {
    const match = [...fixture.querySelectorAll('button')].find(item => item.textContent.trim() === label);
    if (!match) throw new Error(`Missing button: ${label}`);
    return match;
}

function click(item: HTMLElement) {
    flushSync(() => item.click());
}

async function run(name: string, task: () => unknown) {
    try {
        await task();
        cases.push({ name });
    } catch (cause) {
        cases.push({ name, error: cause instanceof Error ? cause.stack ?? cause.message : String(cause) });
    }
}

function ControlledPin(props: Partial<ComponentProps<typeof PinInput>>) {
    const [value, setValue] = useState(props.value ?? '');
    return <PinInput {...props} value={value} onChange={next => {
        props.onChange?.(next);
        setValue(next);
    }} />;
}

function enter(input: HTMLInputElement, value: string) {
    flushSync(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
    });
}

function paste(input: HTMLInputElement, value: string) {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', value);
    flushSync(() => input.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData })));
}

await run('PIN accepts six ASCII digits, preserves zeroes, and rejects extra characters', () => {
    const changes: string[] = [];
    render(<ControlledPin required onChange={value => changes.push(value)} />);
    const input = query<HTMLInputElement>('input');
    enter(input, '0');
    check(!input.checkValidity(), 'Partial PIN should fail native form validation');
    enter(input, '0xÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¯ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¼ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¹ÃƒÆ’Ã¢â‚¬Â¦ÃƒÂ¢Ã¢â€šÂ¬Ã…â€œÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¯ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¼ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¾ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢48267!');
    check(input.value === '048267' && input.checkValidity(), 'Expected a valid six-digit PIN with a leading zero');
    enter(input, '0482679');
    check(input.value === '048267', 'Digits beyond six should be discarded');
    enter(input, '04826');
    check(input.value === '04826', 'Deleting a digit should update the value');
    check(changes.join(',') === '0,048267,04826', 'onChange should receive changed digit strings only');
    check(input.inputMode === 'numeric' && input.maxLength === 6, 'Expected native numeric keyboard and length hints');
});

await run('PIN paste replaces selected digits and respects the length limit', () => {
    render(<ControlledPin value="0189" />);
    const input = query<HTMLInputElement>('input');
    input.focus();
    input.setSelectionRange(1, 3);
    paste(input, '0-24a789');
    check(input.value === '002479', 'Paste should filter, cap and preserve the unselected digits');
});

await run('PIN masks by default, toggles visibility, and renders accessible field errors', () => {
    render(<ControlledPin id="new-pin" autoComplete="new-password" label="New PIN" placeholder="Six digits" error="Enter six digits." />);
    const input = query<HTMLInputElement>('input');
    check(input.type === 'password' && input.autocomplete === 'new-password', 'Expected masked entry and configured autocomplete');
    check(query<HTMLLabelElement>('label').htmlFor === input.id && input.placeholder === 'Six digits', 'Expected a linked label and placeholder');
    check(input.getAttribute('aria-invalid') === 'true' && query('[role="alert"]').textContent === 'Enter six digits.', 'Expected accessible validation error');
    check(input.getAttribute('aria-describedby') === query('[role="alert"]').id, 'Expected the error to describe the field');
    input.focus();
    check(document.activeElement === input && getComputedStyle(input).boxShadow !== 'none', 'The focused field should have a visible ring');
    button('Show PIN').focus();
    check(document.activeElement === button('Show PIN'), 'The visibility button should be keyboard focusable');
    check(query('.pin-boxes').children.length === 6, 'Expected six segments');
    check(button('Show PIN').type === 'button', 'Eye must not submit');
    click(button('Show PIN'));
    check(button('Hide PIN').getAttribute('aria-pressed') === 'true', 'Reveal state must be accessible');
    check(input.type === 'text', 'Show PIN should reveal input');
    click(button('Hide PIN'));
    check(input.type === 'password', 'Hide PIN should mask input again');
});

await run('PIN supports disabled and read-only states', () => {
    let changes = 0;
    render(<ControlledPin disabled onChange={() => changes++} />);
    let input = query<HTMLInputElement>('input');
    check(input.disabled && button('Show PIN').disabled, 'Disabled field should also disable its toggle');
    paste(input, '048267');
    render(<ControlledPin readOnly value="048267" onChange={() => changes++} />);
    input = query<HTMLInputElement>('input');
    paste(input, '123456');
    input.focus();
    check(input.readOnly, 'Explicit read-only PIN must survive focus');
    render(<ControlledPin readOnly autoComplete="off" value="048267" onChange={() => changes++} />);
    input = query<HTMLInputElement>('input');
    input.blur();
    input.focus();
    paste(input, '123456');
    check(input.readOnly && input.value === '048267' && changes === 0, 'Disabled or read-only paste must not change the PIN');
});

const username = 'sample_student';
const code = '  aB-00-Xx' + 'z'.repeat(100) + '  ';
const recovery = {
    username,
    recoveryCode: code,
    title: 'New recovery code generated',
    description: 'Save the replacement code to regain access if you forget your PIN.',
    continueLabel: 'Back to Profile',
    isReplacementCode: true
};

await run('Recovery display preserves the code, renders workflow text, and waits for acknowledgement', () => {
    let continued = 0;
    render(<RecoveryCodeDisplay {...recovery} onContinue={() => continued++} />);
    const details = fixture.querySelectorAll('dd');
    check(details[0].textContent === username && details[1].textContent === code, 'Username and code must be displayed exactly');
    check(query('h3').textContent === recovery.title && fixture.textContent.includes(recovery.description), 'Expected configurable heading and description');
    check(fixture.textContent.includes('previous recovery code is no longer valid'), 'Expected replacement warning');
    check(query('section').scrollWidth <= query('section').clientWidth && fixture.scrollWidth <= fixture.clientWidth, 'A long code should wrap without horizontal overflow');
    const next = button('Back to Profile');
    click(next);
    check(next.disabled && continued === 0, 'Continue must be locked until acknowledgement');
    click(query('input[type="checkbox"]'));
    click(next);
    check(!next.disabled && continued === 1, 'Continue must call the parent after acknowledgement');
    click(query('input[type="checkbox"]'));
    check(next.disabled, 'Unchecking acknowledgement must lock Continue again');
});

await run('Recovery copy and download include only recovery details and never write to storage', async () => {
    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const originalCreateUrl = URL.createObjectURL;
    const originalRevokeUrl = URL.revokeObjectURL;
    const originalClick = HTMLAnchorElement.prototype.click;
    const originalSetItem = Storage.prototype.setItem;
    let copied = '';
    let download: Blob | undefined;
    let filename = '';
    let writes = 0;
    try {
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (value: string) => { copied = value; } } });
        URL.createObjectURL = blob => { download = blob as Blob; return 'blob:recovery-test'; };
        URL.revokeObjectURL = () => {};
        HTMLAnchorElement.prototype.click = function () { filename = this.download; };
        Storage.prototype.setItem = () => { writes++; };
        render(<RecoveryCodeDisplay {...recovery} onContinue={() => {}} />);
        click(button('Copy Recovery Details'));
        await new Promise(resolve => setTimeout(resolve, 0));
        check(query('[role="status"]').textContent.includes('copied'), 'Expected clipboard success feedback');
        click(button('Save Recovery Details'));
        const content = await download?.text();
        check(filename === 'schollygo-recovery-details.txt', 'Expected the requested download filename');
        check(content === copied && content.includes(`Username: ${username}\nRecovery Code: ${code}\n`), 'Copy and download should contain the same recovery details');
        check(!/^(?:PIN|Session Token):/im.test(content), 'Download must omit PIN and token fields');
        check(writes === 0, 'Recovery details must not be written to browser storage');
        check(query('[role="status"]').textContent.includes('Download requested'), 'Download feedback should report the request rather than claim completion');
    } finally {
        if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard);
        else Reflect.deleteProperty(navigator, 'clipboard');
        URL.createObjectURL = originalCreateUrl;
        URL.revokeObjectURL = originalRevokeUrl;
        HTMLAnchorElement.prototype.click = originalClick;
        Storage.prototype.setItem = originalSetItem;
    }
});

await run('Recovery actions report clipboard and download failures', async () => {
    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const originalCreateUrl = URL.createObjectURL;
    try {
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('Denied'); } } });
        URL.createObjectURL = () => { throw new Error('Unavailable'); };
        render(<RecoveryCodeDisplay {...recovery} onContinue={() => {}} />);
        click(button('Copy Recovery Details'));
        await new Promise(resolve => setTimeout(resolve, 0));
        check(query('[role="status"]').textContent.includes('Could not copy'), 'Clipboard failure should be reported');
        click(button('Save Recovery Details'));
        check(query('[role="status"]').textContent.includes('Could not start the download'), 'Download failure should be reported');
    } finally {
        if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard);
        else Reflect.deleteProperty(navigator, 'clipboard');
        URL.createObjectURL = originalCreateUrl;
    }
});

await run('Recovery display preserves the existing caller-owned continuation', () => {
    let acknowledged = false;
    render(<RecoveryCodeDisplay username={username} code={code} onAcknowledge={value => { acknowledged = value; }} />);
    click(query('input[type="checkbox"]'));
    check(acknowledged && ![...fixture.querySelectorAll('button')].some(item => item.textContent.trim() === 'Continue'),
        'Legacy callers should receive acknowledgement and keep their own Continue button');
});

await run('Reset and regeneration preserve the returned code and clear it after continuation', async () => {
    const originalFetch = window.fetch;
    const sessionKey = 'schollygo_session';
    const requests: { url: URL; init?: RequestInit }[] = [];
    const settle = () => new Promise(resolve => setTimeout(resolve, 50));
    let returnedUsername = '';
    try {
        window.fetch = async (input, init) => {
            if (String(input).endsWith('/auth/me')) return Response.json({ username });
            if (String(input).endsWith('/auth/verify-recovery')) {
                const payload = JSON.parse(String(init?.body));
                check(payload.identifier === '9876543210' && payload.recovery_code === 'previous-code'
                    && !('new_pin' in payload), 'Verify only mobile and recovery code');
                return Response.json({ verified: true, username });
            }
            requests.push({ url: new URL(String(input), location.href), init });
            return Response.json({ recovery_code: code, username, login_required: true });
        };
        render(<AuthProvider><RecoveryCard apiBase={API_BASE} initialUsername={' Sample_Student '} onClose={() => {}}
            onReturnToLogin={value => { returnedUsername = value; }} /></AuthProvider>);
        const card = query<HTMLElement>('.recovery-card');
        check(card.scrollWidth <= card.clientWidth, 'Recovery card should fit without horizontal scroll');
        check(!fixture.querySelector('#recoveryPin') && fixture.textContent.includes('Detected username'), 'Identify username before requesting PIN');
        for (const numeric of ['123456', '1234567890', '123456789012']) {
            enter(query('#recoveryUsername'), numeric);
            check(fixture.textContent.includes('Detected username'), 'Legacy numeric username should be accepted');
        }
        enter(query('#recoveryUsername'), '+91 98765 43210');
        check(fixture.textContent.includes('Detected Indian mobile number'), 'Identify mobile without a toggle');
        const resetTop = button('Verify Code').getBoundingClientRect().top;
        click(button('Verify Code'));
        check(!requests.length && fixture.textContent.includes('Enter your recovery code.'), 'Missing recovery code must block reset');
        check(button('Verify Code').getBoundingClientRect().top === resetTop, 'Validation should not move the reset button');
        paste(query('#recoveryCode'), 'Recovery Code: previous-code');
        click(button('Verify Code'));
        await waitFor(() => fixture.querySelector('#recoveryPin'), 'Expected PIN after mobile verification');
        await settle(); // Let the newly mounted PIN fields initialize their masked state.
        check(card.querySelectorAll('.pin-boxes span').length === 12, 'Expected two segmented PIN fields');
        click(button('Show PIN'));
        check(query<HTMLInputElement>('#recoveryPin').type === 'text'
            && query<HTMLInputElement>('#recoveryConfirmation').type === 'password', 'Toggles must be independent');
        click(button('Hide PIN'));
        paste(query('#recoveryPin'), '09-3826');
        enter(query('#recoveryConfirmation'), '093826');
        click(button('Reset PIN'));
        await settle();
        check(requests[0]?.url.pathname.endsWith('/auth/reset-pin'), 'Expected the reset endpoint');
        check(JSON.stringify(JSON.parse(String(requests[0]?.init?.body))) === JSON.stringify({
            username, recovery_code: 'previous-code', new_pin: '093826', confirm_pin: '093826'
        }), 'Reset should send the normalized username, supplied code and both six-digit PIN values');
        check(query('dd:last-child').textContent === code && button('Continue to Login').disabled, 'Reset must display the exact code and wait for acknowledgement');
        click(query('input[type="checkbox"]'));
        click(button('Continue to Login'));
        check(returnedUsername === username && !fixture.textContent.includes(code), 'Reset should clear the code and return the username to login');

        render(<AuthProvider><AccountSecurity apiBase={API_BASE} username={username} isSigningOut={false}
            onSignOut={() => {}} onPinChanged={() => {}} /></AuthProvider>);
        click(button('Generate New Recovery Code'));
        paste(query('#securityCurrentPin'), '093826');
        click(query('dialog button[type="submit"]'));
        await settle();
        const regeneration = requests[1];
        check(regeneration?.url.pathname.endsWith('/auth/recovery-code/regenerate'), 'Expected the regeneration endpoint');
        check(JSON.parse(String(regeneration?.init?.body)).current_pin === '093826', 'Regeneration should send all six PIN digits');
        check(query('dd:last-child').textContent === code && button('Back to Profile').disabled, 'Regeneration must display the exact code and wait for acknowledgement');
        check(fixture.textContent.includes('previous recovery code is no longer valid'), 'Regeneration must warn that the old code is invalid');
        click(query('input[type="checkbox"]'));
        click(button('Back to Profile'));
        check(!fixture.querySelector('dialog') && !fixture.textContent.includes(code), 'Returning to Profile should clear the recovery result');
        check(!JSON.stringify({ ...localStorage, ...sessionStorage }).includes('093826')
            && !JSON.stringify({ ...localStorage, ...sessionStorage }).includes(code)
            && requests.every(request => !request.url.search), 'Credentials must stay out of Web Storage and query strings');
    } finally {
        render(null);
        window.fetch = originalFetch;
        localStorage.removeItem(sessionKey);
    }
});

async function waitFor(condition: () => unknown, description: string) {
    for (let attempt = 0; attempt < 100; attempt++) {
        if (condition()) return;
        await pause();
    }
    throw new Error(description);
}
function submit(form: HTMLFormElement) {
    flushSync(() => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
}

await run('Signup checks availability, rejects invalid input and duplicates, and gates the new session', async () => {
    const originalFetch = window.fetch;
    const sessionKey = 'schollygo_session';
    const signupUsername = 'sample_student';
    const signupPin = '000000';
    const requests: URL[] = [];
    let catalogAttempts = 0;
    const signupBodies: Record<string, unknown>[] = [];
    let releaseStale!: (response: Response) => void;
    let finishSignup!: (response: Response) => void;
    let dashboard = 0;
    let login = 0;
    try {
        window.fetch = async (input, init) => {
            const url = new URL(String(input), location.href);
            requests.push(url);
            if (url.pathname.endsWith('/curriculums')) {
                if (++catalogAttempts === 1) return new Response(null, { status: 503 });
                const base = { type: 'school_board', medium: 'English', stream: null, board: 'CBSE', grade: '8' };
                return Response.json([
                    { ...base, code: 'CBSE-8' },
                    { ...base, code: 'CGBSE-5', board: 'CGBSE', grade: '5' },
                    { ...base, code: 'SCI', grade: '11', stream: 'Science' },
                    { ...base, code: 'COM', grade: '11', stream: 'Commerce' },
                    { ...base, code: 'EXAM', grade: '9', type: 'competitive_exam' },
                    { ...base, code: 'HIN', grade: '10', medium: 'Hindi' },
                ]);
            }
            if (url.pathname.endsWith('/check-username')) {
                const value = url.searchParams.get('username');
                if (value === 'older_name') return new Promise(resolve => { releaseStale = resolve; });
                if (value === 'taken_name') return Response.json({ available: false, suggestions: [signupUsername] });
                return Response.json({ available: true });
            }
            if (url.pathname.endsWith('/check-mobile')) return Response.json({ available: url.searchParams.get('mobile') !== '6000000000' });
            if (url.pathname.endsWith('/check-invite-code')) return Response.json({ valid: url.searchParams.get('code') === 'SGVALID', type: 'student' });
            if (url.pathname.endsWith('/auth/signup')) {
                signupBodies.push(JSON.parse(String(init?.body)));
                return new Promise(resolve => { finishSignup = resolve; });
            }
            if (url.pathname.endsWith('/auth/me')) return Response.json({ username: signupUsername });
            throw new Error('Unexpected mock request');
        };
        render(<AuthProvider><SignupView onContinueToDashboard={() => dashboard++} onToggleLogin={() => login++} /></AuthProvider>);
        for (const invalid of ['1234567890', '9876543210', '123_456', '___']) {
            enter(query('#userId'), invalid);
            click(button('Continue'));
            check(fixture.textContent.includes('at least one letter in your username'), 'New usernames need a letter');
        }
        enter(query('#userId'), ' Older_Name ');
        await waitFor(() => releaseStale, 'Older username check did not start');
        enter(query('#userId'), ' Taken_Name ');
        await waitFor(() => fixture.textContent.includes(signupUsername), 'Backend suggestion did not appear');
        releaseStale(Response.json({ available: true }));
        await pause();
        check(fixture.textContent.includes('That username is taken'), 'Stale response overwrote the current availability');
        click(button(signupUsername));
        await waitFor(() => requests.some(url => url.searchParams.get('username') === signupUsername), 'Suggestion was not rechecked');
        await pause();
        click(button('Continue'));
        await waitFor(() => fixture.textContent.includes('Could not load curriculums'), 'Catalog error did not appear');
        check(!fixture.textContent.includes('Competitive Exams'), 'Exam card should be hidden');
        check(button('Continue').disabled, 'Cannot advance without the catalog');
        enter(query('#schoolName'), 'Sample School');
        click(button('Retry'));
        await waitFor(() => fixture.querySelector('#boardSelect'), 'Retry did not load the catalog');
        check(catalogAttempts === 2 && fixture.textContent.includes('Medium of instruction: English'), 'Missing English medium');
        check(query<HTMLInputElement>('#schoolName').value === 'Sample School', 'Retry cleared school name');
        function choose(id: string, value: string) {
            const radio = query<HTMLInputElement>(`#${id} input[type="radio"][value="${value}"]`);
            click(radio.closest('label')!);
            check(radio.checked, 'Selected pill must be checked');
            check(radio.closest('label')!.offsetHeight >= 44, 'Pill should be a comfortable tap target');
        }
        const grades = () => Array.from(fixture.querySelectorAll<HTMLInputElement>('#gradeSelect input'), o => o.value).join(',');
        check(!fixture.querySelector('#boardSelect select, #gradeSelect'), 'Only board pills should appear initially');
        choose('boardSelect', 'CBSE');
        check(grades() === '8,11', 'Excluded grades must stay hidden');
        choose('gradeSelect', '8');
        check(!fixture.querySelector('#streamSelect'), 'Grade without streams should skip the stream field');
        choose('gradeSelect', '11');
        click(button('Continue'));
        check(fixture.textContent.includes('Please select a stream'), 'Stream must be selected');
        choose('streamSelect', 'SCI');
        choose('boardSelect', 'CGBSE');
        check(grades() === '5' && !fixture.querySelector('#streamSelect'), 'Board change must reset grade and stream');
        choose('boardSelect', 'CBSE');
        choose('gradeSelect', '11');
        check(!fixture.querySelector('#streamSelect input:checked'), 'Old stream survived board change');
        choose('streamSelect', 'COM');
        click(button('Continue'));
        await waitFor(() => fixture.querySelector('#mobile'), 'Account details did not open');
        enter(query('#fullName'), 'Sample Student');
        enter(query('#mobile'), '5000000000');
        click(button('Create Account'));
        check(fixture.textContent.includes('10 digits starting with 6, 7, 8, or 9'), 'Invalid mobile should be rejected');
        check(!requests.some(url => url.searchParams.has('mobile')), 'Invalid mobile should not be checked');
        enter(query('#mobile'), '6000000000');
        await waitFor(() => fixture.textContent.includes('This mobile number is already registered'), 'Unavailable mobile was not shown');
        enter(query('#mobile'), '9876504321');
        await waitFor(() => fixture.textContent.includes('Mobile number is available'), 'Available mobile was not shown');
        check(fixture.querySelectorAll('.signup-pins .pin-boxes span').length === 12, 'Expected two sets of six PIN boxes');
        check(fixture.querySelectorAll('.signup-pins button[aria-label="Show PIN"]').length === 2, 'Missing signup PIN toggles');
        click(button('Show PIN'));
        check(query<HTMLInputElement>('#signupPin').type === 'text' && query<HTMLInputElement>('#signupPinConfirmation').type === 'password', 'Independent signup PIN visibility');
        click(button('Hide PIN'));
        enter(query('#signupPin'), signupPin);
        enter(query('#signupPinConfirmation'), '12345');
        click(button('Create Account'));
        check(signupBodies.length === 0, 'Incomplete confirmation must block signup');
        enter(query('#signupPinConfirmation'), '083926');
        click(button('Create Account'));
        check(fixture.textContent.includes('PINs do not match') && signupBodies.length === 0, 'Mismatched PIN should be rejected');
        enter(query('#signupPinConfirmation'), signupPin);
        click(button('Have an invite code?'));
        enter(query('#inviteCode'), 'invalid');
        await waitFor(() => fixture.textContent.includes('Invalid student code'), 'Invalid referral was not shown');
        click(button('Create Account'));
        check(signupBodies.length === 0, 'Invalid referral must block signup');
        enter(query('#inviteCode'), 'sgvalid');
        await waitFor(() => fixture.textContent.includes('Valid student invite code'), 'Valid referral was not shown');
        const create = button('Create Account');
        flushSync(() => { create.click(); create.click(); });
        await waitFor(() => signupBodies.length > 0, 'Signup did not start');
        check(signupBodies.length === 1, 'Only one signup request should be sent');
        check(signupBodies[0].username === signupUsername && signupBodies[0].pin === signupPin
            && signupBodies[0].pin_confirmation === signupPin && signupBodies[0].mobile === '9876504321' && signupBodies[0].invite_code === 'SGVALID'
            && signupBodies[0].school === 'Sample School' && signupBodies[0].curriculum_code === 'COM'
            && signupBodies[0].board === 'CBSE' && signupBodies[0].grade === '11'
            && signupBodies[0].medium === 'English' && signupBodies[0].stream === 'Commerce'
            && !('email' in signupBodies[0]), 'Signup body should match the approved contract');
        finishSignup(Response.json({ detail: 'Mobile number is already registered.' }, { status: 409 }));
        await waitFor(() => fixture.textContent.includes('This mobile number is already registered'), 'Mobile conflict did not bind to its field');
        check(!hasPendingSignupRecovery(await signupRecoveryKey(signupUsername)), 'Definitive rejection should clear the pending marker');
        enter(query('#mobile'), '9876504322');
        await waitFor(() => fixture.textContent.includes('Mobile number is available'), 'Updated mobile was not checked');
        enter(query('#signupPin'), signupPin);
        enter(query('#signupPinConfirmation'), signupPin);
        click(button('Create Account'));
        await waitFor(() => signupBodies.length === 2, 'Second signup did not start');
        finishSignup(Response.json({ username: signupUsername, roll_number: 'SG-8-001', recovery_code: code }));
        await waitFor(() => fixture.querySelector('dd'), 'Registration recovery code did not appear');
        const next = button('Continue to Dashboard');
        const content = query('.signup-content');
        const actions = query('.recovery-actions');
        check(content.scrollWidth <= content.clientWidth && getComputedStyle(content).overflowX === 'visible',
            'Recovery content must fit without an internal scrollbar');
        check(actions.children[0].getBoundingClientRect().top === actions.children[1].getBoundingClientRect().top,
            'Copy and Save should share one row');
        check(query('input[type=checkbox]').offsetHeight === 18 && next.offsetHeight === 50,
            'Recovery checkbox and primary action should use the auth dimensions');
        check(query('.signup-card').offsetWidth === Math.min(456, query('.auth-page').clientWidth - 32),
            'Signup should match the responsive login card width');
        check(next.disabled && dashboard === 0 && query('dd:last-child').textContent === code, 'Acknowledgement must gate the exact code');
        check(hasPendingSignupRecovery(await signupRecoveryKey(signupUsername)) && localStorage.getItem(sessionKey) === null, 'Only the pending marker should be stored');
        const stored = JSON.stringify({ ...localStorage, ...sessionStorage });
        check([signupUsername, signupPin, code, '9876504322'].every(value => !stored.includes(value)), 'Signup details leaked to storage');
        click(query('input[type="checkbox"]'));
        await waitFor(() => !next.disabled, 'Session readiness should enable acknowledged continuation');
        click(next);
        check(dashboard === 1 && login === 0 && !hasPendingSignupRecovery(await signupRecoveryKey(signupUsername)), 'Continue should open dashboard directly and clear the marker');
        check(!JSON.stringify({ ...localStorage, ...sessionStorage }).includes(code), 'No plaintext recovery code may be stored');
        check(fixture.scrollWidth <= fixture.clientWidth, 'Registration view should fit the tested width');
    } finally {
        render(null);
        window.fetch = originalFetch;
        setPendingSignupRecovery(await signupRecoveryKey(signupUsername), false);
        localStorage.removeItem(sessionKey);
    }
});

await run('Forgot PIN replaces the login card and Back preserves identity but clears the PIN', async () => {
    const originalFetch = window.fetch;
    try {
        window.fetch = async input => String(input).endsWith('/auth/verify-recovery')
            ? Response.json({ verified: true, username })
            : String(input).endsWith('/auth/reset-pin')
            ? Response.json({ recovery_code: code, username, login_required: true })
            : new Response(null, { status: 401 });
        render(<AuthProvider><App /></AuthProvider>);
        await waitFor(() => fixture.querySelector('#loginUsername'), 'Expected login');
        await pause();
        const layout = query('.auth-page');
        const bounds = query('.login-card').getBoundingClientRect();
        enter(query('#loginUsername'), username);
        enter(query('#loginPin'), '093826');
        for (const browserBack of [false, true]) {
            check(query<HTMLInputElement>('#loginUsername').value === username, 'Username missing before opening recovery');
            click(button('Forgot PIN?'));
            await waitFor(() => fixture.querySelector('#recoveryUsername'), 'Expected recovery');
            const recovery = query('.recovery-card').getBoundingClientRect();
            check(layout === query('.auth-page') && !fixture.querySelector('dialog, #loginPin'), 'Expected one shared layout');
            check(recovery.width === bounds.width && recovery.left === bounds.left, `Recovery card alignment changed ${bounds.left} ${bounds.width} -> ${recovery.left} ${recovery.width}`);
            check(query<HTMLInputElement>('#recoveryUsername').value === username, 'Expected username prefill');
            if (browserBack) window.history.back();
            else click(button('Back to Sign In'));
            await waitFor(() => fixture.querySelector('#loginUsername') && !history.state?.pinRecovery, 'Expected return to login');
            check(query<HTMLInputElement>('#loginUsername').value === username && !query<HTMLInputElement>('#loginPin').value,
                'Only the username should be retained');
        }
        click(button('Forgot PIN?'));
        await waitFor(() => fixture.querySelector('#recoveryCode'), 'Recovery should reopen');
        enter(query('#recoveryCode'), 'previous-code');
        click(button('Verify Code'));
        await waitFor(() => fixture.querySelector('#recoveryPin'), 'Expected PIN after verification');
        enter(query('#recoveryPin'), '093826');
        enter(query('#recoveryConfirmation'), '093826');
        click(button('Reset PIN'));
        await waitFor(() => fixture.textContent.includes(code), 'Expected replacement code');
        const back = new Promise<void>(resolve => window.addEventListener('popstate', () => resolve(), { once: true }));
        window.history.back();
        await back;
        check(fixture.textContent.includes(code) && button('Continue to Login').disabled,
            'Back should preserve the replacement code until saved');
        click(query('input[type="checkbox"]'));
        click(button('Continue to Login'));
        await waitFor(() => fixture.querySelector('#loginUsername') && !history.state?.pinRecovery, 'Return after saving');
        check(!fixture.textContent.includes(code) && fixture.textContent.includes('Sign in with your new PIN.'),
            'Expected a sign-in notice and no replacement code');
    } finally {
        render(null);
        window.fetch = originalFetch;
    }
});

await run('Login preserves PIN digits, protects against duplicate submits and handles failures', async () => {
    const originalFetch = window.fetch;
    const sessionKey = 'schollygo_session';
    const loginUsername = 'sample_student';
    let requests = 0;
    let signedIn = 0;
    let navigate = '';
    let credentials: unknown;
    let response: () => Promise<Response> = async () => Response.json({ detail: 'Internal fixture detail' }, { status: 401 });
    try {
        window.fetch = async (input, init) => {
            if (String(input).endsWith('/auth/me')) return Response.json({ username: loginUsername });
            requests++;
            credentials = JSON.parse(String(init?.body));
            return response();
        };
        const mount = () => render(<AuthProvider><LoginView prefilledUsername=" Sample_Student " onLoginSuccess={() => signedIn++}
            onNavigate={route => { navigate = route; }} /></AuthProvider>);
        const logIn = () => {
            enter(query('#loginPin'), '093826');
            flushSync(() => {
                const form = query<HTMLFormElement>('form');
                form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
                form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
            });
        };
        mount();
        const submitTop = button('Sign In').getBoundingClientRect().top;
        check(button('Sign In').getBoundingClientRect().bottom <= window.innerHeight, `Sign In should fit the viewport ${button('Sign In').getBoundingClientRect().bottom} of ${innerHeight} scroll ${scrollY}`);
        for (const target of [button('Forgot PIN?'), button('Show PIN'), button('Sign In')]) {
            check(target.offsetHeight >= 44 && target.offsetWidth >= 44, 'Login tap target too small');
        }
        click(button('Forgot PIN?'));
        check(navigate === 'recover-pin', 'Forgot PIN should open recovery');
        logIn();
        await waitFor(() => fixture.textContent.includes('Incorrect username or PIN'), 'Expected generic credential error');
        check(Math.abs(button('Sign In').getBoundingClientRect().top - submitTop) < 1, 'Feedback shifted sign in');
        check(requests === 1 && !fixture.textContent.includes('Internal fixture detail'), 'Duplicate login or internal error leaked');
        check(JSON.stringify(credentials) === JSON.stringify({ username: loginUsername, login_method: 'username', pin: '093826' }), 'Login should normalize username and preserve PIN');
        check(query<HTMLInputElement>('#loginPin').value === '', 'Failed login must clear PIN');
        response = async () => { throw new TypeError('fixture unavailable'); };
        logIn();
        await waitFor(() => fixture.textContent.includes('Could not connect to sign in'), 'Expected network feedback');
        response = async () => new Response(null, { status: 429, headers: { 'Retry-After': '90' } });
        logIn();
        await waitFor(() => fixture.textContent.includes('Try again in'), 'Expected rate-limit countdown');
        check(button('Sign In').disabled, 'Rate limit should disable sign-in');
        enter(query('#loginUsername'), 'other_student');
        check(!button('Sign In').disabled, 'Another student should be able to sign in');
        enter(query('#loginUsername'), loginUsername);
        check(button('Sign In').disabled, 'Returning to a limited account should restore the countdown');
        mount();
        response = async () => Response.json({ username: loginUsername, access_token: 'invalid-fixture', expires_in: 73 });
        logIn();
        await waitFor(() => fixture.textContent.includes('Could not start your session'), 'Incomplete grant should be rejected');
        check(localStorage.getItem(sessionKey) === null, 'Incomplete grant must not be persisted');
        const beforeSwitch = requests;
        enter(query('#loginUsername'), '9876543210');
        logIn();
        check(requests === beforeSwitch && fixture.textContent.includes('Choose Mobile Number'), 'Reject mobile in username mode');
        click(query('button[aria-label="Clear username"]'));
        check(!query<HTMLInputElement>('#loginUsername').value && document.activeElement === query('#loginUsername'),
            'Clear username and restore focus');
        click(button('Mobile Number'));
        check(query<HTMLInputElement>('#loginMobile').inputMode === 'numeric' && !query<HTMLInputElement>('#loginPin').value,
            'Switch to numeric keyboard and clear PIN');
        for (const invalid of ['1234567890', 'username', '987654321', '98765432101']) {
            enter(query('#loginMobile'), invalid);
            logIn();
            check(requests === beforeSwitch && fixture.textContent.includes('Enter 10 digits'), 'Invalid mobile submitted');
        }
        check(query('#loginCountry').textContent === 'IN +91', 'Expected fixed India prefix');
        check(!!button('Sign Up').closest('.login-card'), 'Signup belongs inside the card');
        check(Math.abs(button('Show PIN').getBoundingClientRect().top -
            query('label[for="loginPin"]').getBoundingClientRect().top) < 2, 'PIN toggle should align with label');
        const phone = query<HTMLInputElement>('#loginMobile');
        phone.focus();
        check(phone.maxLength === 10 && !phone.checkValidity(), 'Enforce ten digits');
        enter(phone, '98');
        enter(phone, '98a!');
        check(phone.value === '98', 'Ignore letters and punctuation');
        phone.select();
        paste(phone, '98765432109');
        check(phone.value === '98', 'Reject excessive pasted digits');
        click(query('button[aria-label="Clear mobile number"]'));
        check(!String(phone.value) && document.activeElement === phone, 'Clear mobile and restore focus');
        paste(phone, '+44 9876543210');
        check(!String(phone.value) && fixture.textContent.includes('Indian mobile'), 'Reject foreign prefix');
        enter(phone, '5123456789');
        check(!String(phone.value), 'Reject invalid Indian starting digit');
        check(button('Show PIN').querySelector('span')!.offsetWidth > 20, 'Show PIN label must be visible');
        phone.select();
        paste(phone, '+91 98765 43210');
        check(phone.checkValidity() && String(phone.value) === '9876543210', 'Store only ten national digits');
        response = async () => Response.json({ username: loginUsername, mobile_login: true });
        logIn();
        await waitFor(() => signedIn === 1, 'Valid login should initialize the session');
        check(JSON.stringify(credentials) === JSON.stringify({ username: '9876543210', login_method: 'mobile', pin: '093826' }), 'Mobile mode payload');
        check(query<HTMLInputElement>('#loginPin').value === '' && localStorage.getItem(sessionKey) === null, 'Successful login must clear PIN without storing a token');
        check(fixture.scrollWidth <= fixture.clientWidth, 'Login view should fit the tested width');
    } finally {
        render(null);
        window.fetch = originalFetch;
        localStorage.removeItem(sessionKey);
    }
});

await run('Interrupted signup restores the acknowledgement gate and regenerates through the authenticated endpoint', async () => {
    const originalFetch = window.fetch;
    const gateUsername = 'pending_student';
    const sessionKey = 'schollygo_session';
    let rotations = 0;
    try {
        setPendingSignupRecovery(await signupRecoveryKey(gateUsername), true);
        window.fetch = async (input, init) => {
            const url = String(input);
            if (url.endsWith('/auth/me')) return Response.json({ username: gateUsername });
            if (url.endsWith('/auth/recovery-code/regenerate')) {
                rotations++;
                check(init?.credentials === 'same-origin' && !new Headers(init?.headers).has('Authorization'), 'Regeneration must use authenticated fetch');
                return Response.json({ recovery_code: code });
            }
            return Response.json({});
        };
        render(<AuthProvider><App /></AuthProvider>);
        await waitFor(() => fixture.textContent.includes('Finish setting up account recovery'), 'Restored session bypassed the pending acknowledgement gate');
        click(button('Generate New Recovery Code'));
        await waitFor(() => fixture.querySelector('#securityCurrentPin'), 'Existing regeneration dialog did not open');
        paste(query('#securityCurrentPin'), '093826');
        click(query('dialog button[type="submit"]'));
        await waitFor(() => fixture.querySelector('dd'), 'Replacement code did not appear');
        check(rotations === 1 && button('Continue to Dashboard').disabled, 'Replacement code must be acknowledged');
        click(query('input[type="checkbox"]'));
        click(button('Continue to Dashboard'));
        await waitFor(() => !fixture.textContent.includes('Finish setting up account recovery'), 'Acknowledgement should unblock navigation');
        check(!hasPendingSignupRecovery(await signupRecoveryKey(gateUsername)), 'Acknowledgement must clear the pending marker');
    } finally {
        render(null);
        window.fetch = originalFetch;
        setPendingSignupRecovery(await signupRecoveryKey(gateUsername), false);
        localStorage.removeItem(sessionKey);
    }
});

await run('Recovery rejects invalid input, hides credential details and rejects incomplete success', async () => {
    const originalFetch = window.fetch;
    let requests = 0;
    let mode = 401;
    let returned = false;
    try {
        window.fetch = async input => {
            if (String(input).endsWith('/auth/me')) return new Response(null, { status: 401 });
            if (String(input).endsWith('/auth/verify-recovery') && mode === 200) {
                return Response.json({ verified: true, username });
            }
            requests++;
            return Response.json({ detail: 'Internal fixture detail' }, { status: mode });
        };
        render(<AuthProvider><RecoveryCard apiBase={API_BASE} initialUsername=" Sample_Student " onClose={() => {}}
            onReturnToLogin={(_, confirmed = true) => { returned = !confirmed; }} /></AuthProvider>);
        click(button('Verify Code'));
        check(requests === 0 && fixture.textContent.includes('Enter your recovery code'), 'Missing code must block verification');
        enter(query('#recoveryCode'), 'example-recovery-code');
        submit(query('form'));
        submit(query('form'));
        await waitFor(() => fixture.textContent.includes('Check your username or mobile number'), 'Expected generic recovery error');
        check(requests === 1 && !fixture.textContent.includes('Internal fixture detail') && !fixture.querySelector('#recoveryPin'),
            'Failed verification must not expose PIN inputs or internal details');
        mode = 200;
        click(button('Verify Code'));
        await waitFor(() => fixture.querySelector('#recoveryPin'), 'Expected PIN after verification');
        enter(query('#recoveryPin'), '258000');
        enter(query('#recoveryConfirmation'), '258000');
        click(button('Reset PIN'));
        await waitFor(() => fixture.textContent.includes('Could not confirm PIN reset'), 'Incomplete reset response must not claim success');
        click(button('Go to Login'));
        check(returned, 'Incomplete reset must return without a success notice');
    } finally {
        render(null);
        window.fetch = originalFetch;
    }
});

await run('Profile edits use the authenticated student, preserve email semantics and keep the registered mobile read-only', async () => {
    const originalFetch = window.fetch;
    const sessionKey = 'schollygo_session';
    const studentId = 'profile-fixture-uuid';
    let saved = { id: studentId, username, full_name: 'Sample Student', mobile: '6000000100', grade: '8',
        curriculum_code: 'CBSE-8', email: null as string | null };
    const changes: Record<string, unknown>[] = [];
    let auth!: ReturnType<typeof useAuthStore>;
    function ProfileProbe() {
        auth = useAuthStore();
        return auth.user ? <ProfileView apiBase={API_BASE} isSigningOut={false} onSignOut={() => {}} onPinChanged={() => {}} /> : null;
    }
    try {
        const before = localStorage.getItem(sessionKey);
        window.fetch = async (input, init) => {
            const url = new URL(String(input), location.href);
            check(init?.credentials === 'same-origin' && !new Headers(init?.headers).has('Authorization'), 'Profile request must authenticate');
            check(url.search === '', 'Protected profile requests must omit identity and credential query parameters');
            if (url.pathname.endsWith('/auth/me')) return Response.json(saved);
            if (init?.method !== 'PATCH') return Response.json(saved);
            const change = JSON.parse(String(init.body));
            changes.push(change);
            check(!('username' in change) && !('student_id' in change), 'Profile writes must not supply identity fields');
            check(!('mobile' in change) && !('current_pin' in change), 'Profile writes cannot change mobile');
            saved = { ...saved, ...change };
            return Response.json({ user: saved });
        };
        render(<AuthProvider><ProfileProbe /></AuthProvider>);
        await waitFor(() => fixture.textContent.includes('@' + username), 'Profile should render the current student');
        click(button('Edit Profile'));
        await waitFor(() => fixture.querySelector('input[type="email"]:enabled'), 'Editable email field was not shown');
        enter(query('input[type="email"]'), 'bad-email');
        click(button('Save Changes'));
        check(changes.length === 0 && fixture.querySelector('input[type="email"]')?.getAttribute('aria-invalid') === 'true', 'Email shape should be validated at the field');
        enter(query('input[type="email"]'), 'student@example.invalid');
        click(button('Save Changes'));
        await waitFor(() => changes[0]?.email === 'student@example.invalid' && fixture.textContent.includes('Edit Profile'), 'Email did not save');
        click(button('Edit Profile'));
        await waitFor(() => fixture.querySelector('input[type="email"]:enabled'), 'Editable email field was not shown again');
        enter(query('input[type="email"]'), '');
        click(button('Save Changes'));
        await waitFor(() => changes[1]?.email === null && fixture.textContent.includes('Edit Profile'), 'Clearing email should send null');
        click(button('CONTINUE'));
        await waitFor(() => fixture.querySelector('#input-registered-mobile-number'), 'Contact section did not open');
        const mobile = query<HTMLInputElement>('#input-registered-mobile-number');
        check(mobile.readOnly && mobile.disabled && mobile.value === saved.mobile, 'Registered mobile must be read-only');
        check(!fixture.textContent.includes('Change Mobile Number') && !fixture.querySelector('#newProfileMobile'),
            'Mobile editing controls should be absent');
        check(changes.length === 2 && auth.user?.mobile === saved.mobile && localStorage.getItem(sessionKey) === before,
            'Profile edits should preserve mobile and session');
        click(button('CONTINUE'));
        await waitFor(() => fixture.querySelector('#input-username'), 'Account section did not open');
        check(query<HTMLInputElement>('#input-username[readonly]').value === username, 'Username must remain read-only');
        check(fixture.scrollWidth <= fixture.clientWidth, 'Profile should fit the tested width');
    } finally {
        render(null);
        window.fetch = originalFetch;
        localStorage.removeItem(sessionKey);
    }
});

await run('Account Security validates PIN changes, rejects incomplete responses and preserves recovery sessions', async () => {
    const originalFetch = window.fetch;
    const sessionKey = 'schollygo_session';
    let action: 'wrong' | 'throttled' | 'offline' | 'change' | 'rotate' | 'incomplete' = 'wrong';
    const bodies: Record<string, unknown>[] = [];
    let loginName = '';
    function SecurityProbe() {
        const auth = useAuthStore();
        return <AccountSecurity username={' Sample_Student '} apiBase={API_BASE} isSigningOut={false} onSignOut={() => {}}
            onPinChanged={value => { auth.logout(); loginName = value; }} />;
    }
    try {

        const before = localStorage.getItem(sessionKey);
        window.fetch = async (input, init) => {
            if (String(input).endsWith('/auth/me')) return Response.json({ username });
            bodies.push(JSON.parse(String(init?.body)));
            if (action === 'wrong') return new Response(null, { status: 401 });
            if (action === 'throttled') return new Response(null, { status: 429 });
            if (action === 'offline') throw new TypeError('fixture network error');
            if (action === 'incomplete') return Response.json({});
            if (action === 'rotate') return Response.json({ recovery_code: code });
            return Response.json({ login_required: true });
        };
        render(<AuthProvider><SecurityProbe /></AuthProvider>);
        click(button('Generate New Recovery Code'));
        check(fixture.textContent.includes('immediately invalidates'), 'Pre-submit warning must be visible');
        action = 'incomplete';
        enter(query('#securityCurrentPin'), '043826');
        click(query('dialog button[type="submit"]'));
        await waitFor(() => fixture.textContent.includes('No replacement code was returned'), 'Malformed rotation must report uncertainty');
        check(!fixture.textContent.includes('Recovery code replaced'), 'Malformed rotation must not claim success');
        action = 'rotate';
        enter(query('#securityCurrentPin'), '043826');
        click(query('dialog button[type="submit"]'));
        await waitFor(() => fixture.querySelector('dd'), 'Replacement code should be shown');
        check(query('dd:last-child').textContent === code && button('Back to Profile').disabled, 'Exact replacement must wait for acknowledgement');
        check(fixture.textContent.includes('previous recovery code is no longer valid'), 'Replacement invalidation warning missing');
        click(query('input[type="checkbox"]'));
        click(button('Back to Profile'));
        check(localStorage.getItem(sessionKey) === before && !fixture.querySelector('dialog'), 'Regeneration must preserve token and expiry and discard the code');

        click(button('Change PIN'));
        enter(query('#securityCurrentPin'), '043826');
        enter(query('#securityNewPin'), '123456');
        enter(query('#securityConfirmPin'), '091827');
        click(query('dialog button[type="submit"]'));
        check(bodies.length === 2 && fixture.textContent.includes('same six digits'), 'Confirmation mismatch must prevent submission');
        enter(query('#securityConfirmPin'), '123456');
        const changePin = () => {
            enter(query('#securityCurrentPin'), '043826');
            submit(query('form'));
        };
        action = 'wrong';
        changePin();
        submit(query('form'));
        await waitFor(() => fixture.textContent.includes('Check your current PIN'), 'Wrong PIN should get safe feedback');
        check(bodies.length === 3 && localStorage.getItem(sessionKey) === before, 'Wrong PIN must preserve the session and duplicate submit must be ignored');
        action = 'throttled';
        changePin();
        await waitFor(() => fixture.textContent.includes('Too many attempts'), '429 feedback should advise waiting');
        action = 'offline';
        changePin();
        await waitFor(() => fixture.textContent.includes('Check your connection'), 'Network failure should give retry guidance');
        action = 'incomplete';
        changePin();
        await waitFor(() => fixture.textContent.includes('Sign out and check which PIN'), 'Incomplete response should not claim completion');
        check(!loginName && localStorage.getItem(sessionKey) === before, 'Incomplete change must not invoke successful return');
        action = 'change';
        changePin();
        await waitFor(() => loginName === username, 'Confirmed PIN change should pass normalized username to login handoff');
        check(localStorage.getItem(sessionKey) === null && bodies.at(-1)?.new_pin === '123456'
            && bodies.at(-1)?.confirm_pin === '123456', 'Change PIN must clear session and use the exact string payload');
        check(query<HTMLInputElement>('#securityCurrentPin').value === '' && query<HTMLInputElement>('#securityNewPin').value === ''
            && query<HTMLInputElement>('#securityConfirmPin').value === '', 'Change PIN must clear form secrets');
    } finally {
        render(null);
        window.fetch = originalFetch;
        localStorage.removeItem(sessionKey);
    }
});

await run('Unconfirmed logout clears local session without reporting server revocation', async () => {
    const originalFetch = window.fetch;
    const sessionKey = 'schollygo_session';
    let auth!: ReturnType<typeof useAuthStore>;
    function SignOutProbe() {
        auth = useAuthStore();
        return null;
    }
    try {

        window.fetch = async input => String(input).endsWith('/auth/logout') ? Response.json({})
            : Response.json({ id: 'logout-fixture', username });
        render(<AuthProvider><SignOutProbe /></AuthProvider>);
        check(await auth.startSession(username), 'Fixture session should initialize');
        check(!await auth.signOut(), 'Malformed logout response must not acknowledge server revocation');
        check(localStorage.getItem(sessionKey) === null, 'Unconfirmed logout must still clear local session');
        check(!await auth.startSession(username), 'Starting another session must not bypass pending logout');
        window.fetch = async () => { throw new TypeError('fixture network error'); };
        render(<AuthProvider><SignOutProbe /></AuthProvider>);
        check(!await auth.signOut() && localStorage.getItem('schollygo_logout_pending') === '1', 'Network failure must lock restoration');
        window.fetch = async input => {
            check(String(input).endsWith('/auth/logout'), 'Pending logout must precede restoration');
            return new Response(null, { status: 401 });
        };
        await auth.restoreSession();
        check(!localStorage.getItem('schollygo_logout_pending'), 'Revoked session should clear the pending flag');
    } finally {
        render(null);
        window.fetch = originalFetch;
        localStorage.removeItem('schollygo_logout_pending');
        localStorage.removeItem(sessionKey);
    }
});

await run('Session confines cookie requests to the V2 API', async () => {
    const originalFetch = window.fetch;
    const sessionKey = 'schollygo_session';
    const requests: { url: string; init?: RequestInit }[] = [];
    let auth!: ReturnType<typeof useAuthStore>;
    function SessionProbe() {
        auth = useAuthStore();
        return null;
    }
    try {
        window.fetch = async (input, init) => {
            requests.push({ url: String(input), init });
            return String(input).endsWith('/auth/logout') ? Response.json({ message: 'Logged out successfully' }) : Response.json({ username: 'student' });
        };
        render(<AuthProvider><SessionProbe /></AuthProvider>);
        await auth.restoreSession();
        check(localStorage.getItem(sessionKey) === null, 'No credential may be stored');
        const origin = new URL(API_BASE, location.href).origin;
        for (const url of ['https://outside.invalid/api/v2/dashboard', origin + '/api/v20/dashboard',
            origin + '/api/v2/%2e%2e/dashboard', origin + '/api/v2/%2f..%2fdashboard']) {
            const reachedFetch = await auth.authenticatedFetch(url).then(() => true, () => false);
            check(!reachedFetch, 'An invalid API destination must be rejected');
        }
        check(requests.length === 1, 'Only the profile request should have reached fetch');
        await auth.authenticatedFetch(API_BASE + '/dashboard', { redirect: 'follow', headers: { Authorization: 'Bearer obsolete' } });
        const request = requests[1];
        check(request.url === new URL(API_BASE + '/dashboard', location.href).href, 'Academic request should reach V2');
        check(request.init?.credentials === 'same-origin' && !new Headers(request.init?.headers).has('Authorization'), 'Expected cookie authentication');
        check(request.init?.redirect === 'error' && request.init?.cache === 'no-store', 'Redirect and cache policy must be enforced');
        check(await auth.signOut(), 'Server logout should succeed');
        check(localStorage.getItem(sessionKey) === null, 'Sign-out must remove the persisted token');
    } finally {
        render(null);
        window.fetch = originalFetch;
        localStorage.removeItem(sessionKey);
    }
});

await run('Startup retires obsolete storage, deduplicates restore, and discards a profile after sign-out', async () => {
    const originalFetch = window.fetch;
    const sessionKey = 'schollygo_session';
    const legacyKeys = ['token', 'access_token', 'student_id'];
    const legacyExpiry = 'schollygo_session_expires_at';
    const pendingUsername = 'legacy_cleanup_fixture';
    let finishProfile!: (response: Response) => void;
    let requests = 0;
    let auth!: ReturnType<typeof useAuthStore>;
    function SessionProbe() {
        auth = useAuthStore();
        return null;
    }
    try {
        const currentSession = JSON.stringify({ token: 'v2-fixture', expiresAt: Date.now() + 60_000 });
        localStorage.setItem(sessionKey, currentSession);
        localStorage.setItem(legacyExpiry, String(Date.now() + 30_000));
        for (const key of legacyKeys) {
            localStorage.setItem(key, 'obsolete-fixture');
            sessionStorage.setItem(key, 'obsolete-fixture');
        }
        localStorage.setItem('schollygo_signup_recovery_pending:' + pendingUsername, '1');
        window.fetch = (_, init) => {
            check(init?.credentials === 'same-origin' && !new Headers(init?.headers).has('Authorization'), 'Restoration must ignore legacy tokens');
            requests++;
            return new Promise(resolve => { finishProfile = resolve; });
        };
        render(<StrictMode><AuthProvider><SessionProbe /></AuthProvider></StrictMode>);
        check(legacyKeys.every(key => localStorage.getItem(key) === null && sessionStorage.getItem(key) === null)
            && localStorage.getItem(legacyExpiry) === null, 'Legacy identity, token and expiry keys must be cleared');
        check(localStorage.getItem(sessionKey) === null, 'Cleanup must remove the old Bearer session');
        const restore = auth.restoreSession();
        check(requests === 1, 'Strict Mode startup and concurrent restore must share a profile request');
        flushSync(() => auth.logout());
        finishProfile(Response.json({ username: 'old-student' }));
        await restore;
        await new Promise(resolve => setTimeout(resolve, 0));
        check(auth.user === null && !auth.isLoading, 'Late profile must not restore a signed-out user');
        await waitFor(() => !JSON.stringify(localStorage).includes(pendingUsername), 'Legacy username marker must be retired');
        check(hasPendingSignupRecovery(await signupRecoveryKey(pendingUsername)), 'Session cleanup must preserve outstanding registration acknowledgement');
    } finally {
        render(null);
        window.fetch = originalFetch;
        localStorage.removeItem(sessionKey);
        localStorage.removeItem(legacyExpiry);
        for (const key of legacyKeys) {
            localStorage.removeItem(key);
            sessionStorage.removeItem(key);
        }
        setPendingSignupRecovery(await signupRecoveryKey(pendingUsername), false);
    }
});

await run('Launch blocks protected requests until validation, retries failures and redirects on a protected 401', async () => {
    const originalFetch = window.fetch;
    const calls: string[] = [];
    let finish!: (response: Response) => void;
    let checks = 0;
    try {
        window.fetch = async (input, init) => {
            const path = new URL(String(input), location.href).pathname;
            calls.push(path);
            if (path === API_BASE + '/auth/me') {
                checks++;
                if (checks === 1) return new Promise(resolve => { finish = resolve; });
                if (checks === 2) throw new DOMException('Timed out', 'TimeoutError');
                if (checks === 3) return Response.json({ username: '   ' });
                return Response.json({ username, id: 'student-fixture' });
            }
            return new Response(null, { status: 401 });
        };
        render(<StrictMode><AuthProvider><App /></AuthProvider></StrictMode>);
        await pause();
        check(calls.length === 1 && checks === 1 && !fixture.querySelector('#loginUsername')
            && fixture.querySelector('[aria-label="Loading your learning space"]'), 'Launch should wait for a single profile check');
        finish(new Response(null, { status: 503 }));
        for (const failure of ['server error', 'timeout', 'invalid profile']) {
            await waitFor(() => fixture.textContent.includes('Retry'), 'Missing Retry after ' + failure);
            check(calls.length === checks && !fixture.querySelector('#loginUsername'), 'Validation failure must not sign out or fetch protected data');
            click(button('Retry'));
        }
        await waitFor(() => fixture.querySelector('#loginUsername'), 'Dashboard 401 should open login');
        check(checks === 4 && calls.includes(API_BASE + '/dashboard') && !calls.includes(API_BASE + '/auth/logout'),
            'Successful retry should open dashboard and handle rejection without posting logout');
    } finally {
        render(null);
        window.fetch = originalFetch;
    }
});

await run('Launch 401 shows login and post-login timeout retries only the cookie check', async () => {
    const originalFetch = window.fetch;
    let checks = 0;
    let logins = 0;
    try {
        window.fetch = async input => {
            const path = new URL(String(input), location.href).pathname;
            if (path.endsWith('/auth/me')) {
                checks++;
                if (checks === 1) return new Response(null, { status: 401 });
                if (checks === 2) throw new DOMException('Timed out', 'TimeoutError');
                return Response.json({ username, full_name: 'Sample Student', id: 'student-fixture' });
            }
            if (path.endsWith('/auth/login')) {
                logins++;
                return Response.json({ username });
            }
            if (path.endsWith('/dashboard')) return Response.json({ subjects: [{ code: 'EN', name: 'Restored subject' }] });
            throw new Error('Unexpected request');
        };
        render(<AuthProvider><App /></AuthProvider>);
        await waitFor(() => fixture.querySelector('#loginUsername'), 'Startup 401 did not return to login');
        enter(query('#loginUsername'), username);
        enter(query('#loginPin'), '093826');
        submit(query('form'));
        await waitFor(() => fixture.textContent.includes('Retry'), 'Login validation timeout should offer Retry');
        check(!fixture.querySelector('#loginPin'), 'The PIN form should be cleared');
        click(button('Retry'));
        await waitFor(() => fixture.textContent.includes('Restored subject'), 'Validated session should open dashboard');
        const profileLink = query('header button[aria-label^="Open profile"]');
        check(profileLink.textContent.includes('Sample Student') && profileLink.textContent.includes('@' + username),
            'Header should show the student name and username');
        check(query('header').scrollWidth <= query('header').clientWidth, 'Profile should fit beside the mobile logo');
        check(logins === 1 && checks === 3, 'Retry must validate without resubmitting credentials');
    } finally {
        render(null);
        window.fetch = originalFetch;
    }
});

await run('Resume pauses the mounted page at five minutes, retries online and rejects a revoked session', async () => {
    const originalFetch = window.fetch;
    const originalNow = Date.now;
    let time = originalNow();
    let checks = 0;
    let dashboards = 0;
    let finish!: (response: Response) => void;
    let auth!: ReturnType<typeof useAuthStore>;
    function Probe() {
        auth = useAuthStore();
        return <App />;
    }
    const visibility = (state: 'hidden' | 'visible') => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
        document.dispatchEvent(new Event('visibilitychange'));
    };
    const profile = () => Response.json({ username, id: 'resume' }, { headers: { 'X-Session-Remaining': '3600000' } });
    try {
        window.fetch = async input => {
            if (String(input).endsWith('/auth/me')) {
                checks++;
                if (checks === 2 || checks === 3) return new Promise(resolve => { finish = resolve; });
                if (checks === 5) return new Response(null, { status: 401 });
                return profile();
            }
            dashboards++;
            return Response.json({ subjects: [{ code: 'EN', name: 'Resume fixture' }] });
        };
        render(<AuthProvider><Probe /></AuthProvider>);
        await waitFor(() => fixture.textContent.includes('Resume fixture'), 'Dashboard did not load');
        const mountedButton = button('Basecamp');
        Date.now = () => time;
        visibility('hidden');
        time += 299999;
        visibility('visible');
        window.dispatchEvent(new Event('pageshow'));
        check(checks === 1 && !auth.resumeStatus, 'Short switches should not revalidate');
        visibility('hidden');
        time += 200000;
        window.dispatchEvent(new Event('pagehide'));
        time += 100000;
        visibility('visible');
        window.dispatchEvent(new Event('pageshow'));
        window.dispatchEvent(new Event('online'));
        await waitFor(() => fixture.querySelector('dialog:modal'), 'Protected interactions must be blocked');
        check(checks === 2 && auth.resumeStatus === 'checking', 'Resume notifications must share a single request');
        check(await auth.authenticatedFetch(API_BASE + '/dashboard').then(() => false, () => true), 'Protected fetch should be blocked');
        const previous = finish;
        visibility('hidden');
        time += 300000;
        visibility('visible');
        previous(profile());
        await pause();
        check(checks === 3 && auth.resumeStatus === 'checking', 'Stale response after a second suspension must not unlock the page');
        finish(new Response(null, { status: 503 }));
        await waitFor(() => auth.resumeStatus === 'failed', 'Server failure should leave the screen paused');
        check(fixture.querySelector('dialog:modal') && button('Retry'), 'Retry must be available while locked');
        window.dispatchEvent(new Event('online'));
        await waitFor(() => !auth.resumeStatus, 'Reconnect did not unlock the valid session');
        check(checks === 4 && dashboards === 1 && mountedButton.isConnected, 'Resume must preserve the current page without replaying calls');
        window.dispatchEvent(new Event('pagehide'));
        time += 300001;
        window.dispatchEvent(new Event('pageshow'));
        await waitFor(() => fixture.querySelector('#loginUsername'), 'Revoked session should return to login');
        check(checks === 5 && !fixture.querySelector('dialog:modal'), '401 should clear the resume lock');
    } finally {
        Date.now = originalNow;
        Reflect.deleteProperty(document, 'visibilityState');
        render(null);
        window.fetch = originalFetch;
    }
});

await run('Resume retries do not extend the original session deadline', async () => {
    const originalFetch = window.fetch;
    const originalNow = Date.now;
    let time = originalNow();
    let checks = 0;
    let auth!: ReturnType<typeof useAuthStore>;
    function Probe() {
        auth = useAuthStore();
        return <App />;
    }
    try {
        Date.now = () => time;
        window.fetch = async input => {
            if (!String(input).endsWith('/auth/me')) return Response.json({ subjects: [] });
            checks++;
            if (checks === 2) throw new DOMException('Timeout', 'TimeoutError');
            return Response.json({ username }, { headers: { 'X-Session-Remaining': '310000' } });
        };
        render(<AuthProvider><Probe /></AuthProvider>);
        await waitFor(() => auth.user, 'Missing student');
        window.dispatchEvent(new Event('pagehide'));
        time += 300000;
        window.dispatchEvent(new Event('pageshow'));
        await waitFor(() => auth.resumeStatus === 'failed', 'Timeout must leave interactions blocked');
        click(button('Retry'));
        await waitFor(() => checks === 3 && !auth.resumeStatus, 'Manual retry failed');
        window.dispatchEvent(new Event('pagehide'));
        time += 10001;
        window.dispatchEvent(new Event('pageshow'));
        await waitFor(() => fixture.querySelector('#loginUsername'), 'Resume incorrectly renewed expiry');
        check(checks === 3, 'Locally expired sessions must return to login immediately');
    } finally {
        Date.now = originalNow;
        render(null);
        window.fetch = originalFetch;
    }
});

await run('Offline actions stay blocked and restart retries only pending logout', async () => {
    const originalFetch = window.fetch;
    const flag = 'schollygo_logout_pending';
    const calls: string[] = [];
    let auth!: ReturnType<typeof useAuthStore>;
    function Probe() {
        auth = useAuthStore();
        return null;
    }
    try {
        window.fetch = async input => {
            const path = new URL(String(input), location.href).pathname;
            calls.push(path);
            return path.endsWith('/logout') ? new Response(null, { status: 204 }) : Response.json({ username });
        };
        render(<AuthProvider><Probe /></AuthProvider>);
        await waitFor(() => auth.user, 'Session missing');
        useAppStore.setState({ selectedChapter: { id: 'private' }, chaptersCache: { private: [] } });
        Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
        window.dispatchEvent(new Event('offline'));
        for (const path of ['/auth/login', '/auth/signup', '/auth/verify-recovery', '/auth/reset-pin']) {
            check(await onlineFetch(API_BASE + path, { method: 'POST' }).then(() => false, () => true), 'Offline identity write accepted');
        }
        for (const path of ['/auth/profile', '/practice/topics/T/sessions', '/practice/sessions/S/answers/1', '/quiz-sessions/S/complete']) {
            const method = path === '/auth/profile' ? 'PATCH' : 'POST';
            check(await auth.authenticatedFetch(API_BASE + path, { method }).then(() => false, () => true), 'Offline protected write accepted');
        }
        await auth.signOut();
        await waitFor(() => auth.logoutPending && !auth.user, 'Local sign-out did not lock the app');
        const state = useAppStore.getState();
        check(!state.selectedChapter && !Object.keys(state.chaptersCache).length, 'Private learning state survived logout');
        check(calls.length === 1 && localStorage.getItem(flag) === '1', 'Offline actions reached the network');
        render(null);
        Reflect.deleteProperty(navigator, 'onLine');
        render(<AuthProvider><App /></AuthProvider>);
        await waitFor(() => fixture.querySelector('#loginUsername'), 'Confirmed logout should allow login');
        check(calls.join() === [API_BASE + '/auth/me', API_BASE + '/auth/logout'].join(), 'Restart must finish logout without any other requests');
        check(localStorage.getItem(flag) === null, 'Confirmed logout left a stale lock');
    } finally {
        render(null);
        Reflect.deleteProperty(navigator, 'onLine');
        window.fetch = originalFetch;
        localStorage.removeItem(flag);
    }
});

await run('Chapter filters use codes, preserve sequence and disappear for flat lists', async () => {
    const originalFetch = window.fetch;
    const { selectedSubject, chaptersCache } = useAppStore.getState();
    const flat = { code: 'C0', title: 'Standalone', module_code: null, module_name: null };
    let chapters: object[] = [flat];
    try {
        window.fetch = async input => String(input).endsWith('/chapters')
            ? Response.json({ subject: { code: 'TEST', name: 'Sample' }, chapters })
            : Response.json({}, { status: 401 });
        useAppStore.setState({ selectedSubject: 'TEST', chaptersCache: {} });
        const mount = () => render(<AuthProvider><ChapterView onNavigate={() => {}} /></AuthProvider>);
        mount();
        await waitFor(() => fixture.textContent.includes('Standalone'), 'Flat chapter missing');
        check(!fixture.textContent.includes('All Modules') && !fixture.textContent.includes('General'), 'Synthetic module displayed');
        chapters = [
            { code: 'C1', title: 'First', module_code: 'Z', module_name: 'Shared' },
            flat,
            { code: 'C2', title: 'Second', module_code: 'A', module_name: 'Alpha' },
            { code: 'C3', title: 'Third', module_code: 'B', module_name: 'Shared' },
            { code: 'C4', title: 'Fourth', module_code: 'Z', module_name: 'Shared' },
        ];
        mount();
        await waitFor(() => fixture.textContent.includes('Fourth'), 'Grouped chapters missing');
        click(query('button[aria-expanded]'));
        const labels = [...fixture.querySelectorAll('button')].map(b => b.textContent.trim());
        check(labels.indexOf('Shared (Z)') < labels.indexOf('Alpha') && labels.includes('Shared (B)'), 'Module order or identity lost');
        click(button('Shared (Z)'));
        const titles = [...fixture.querySelectorAll('h4')].map(h => h.textContent.trim());
        check(titles.join(',') === 'First,Fourth', 'Incorrect module filter: ' + titles);
    } finally {
        render(null);
        window.fetch = originalFetch;
        useAppStore.setState({ selectedSubject, chaptersCache });
    }
});

root.unmount();
document.body.dataset.testResults = encodeURIComponent(JSON.stringify(cases));
