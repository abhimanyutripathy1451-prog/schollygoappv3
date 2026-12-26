import React from 'react';
import { createRoot } from 'react-dom/client';
import '../src/index.css';
import { AcademicContent as Content } from '../src/components/ui/AcademicContent';

const table = '| Ledger | Debit | Credit | Opening balance | Closing balance |\n' +
    '|:---|---:|---:|:---:|---:|\n| Cash | ₹800 | ₹200 | €100 | £700 |';
const malicious = '<script>window.bad=true</script>\n\n[x](javascript:alert(1)) ![bad](https://bad.invalid/x)\n\n' +
    '<iframe src="/bad"></iframe>\n\n$\\href{javascript:evil}{x}$ $\\badcommand$ **unfinished';
createRoot(document.getElementById('fixture')!).render(
    <main style={{ padding: 16, maxWidth: 760, margin: 'auto', background: 'var(--bg-app)' }}>
        <Content source={'**Assertion** — Find $x_1^2$.\n*Reason* — ++subtract++ 3.\n\n$$\\frac{\\sqrt{16}}{2}=2$$'} />
        <Content source={'Match the journal entries to the trial balance.\n\n' + table} />
        <Content source={'1. Read the ledger\n2. Choose the sequence\n\n- Fill \\_\\_\\_ with \\*.\n- $5 and $10 or \\$25.'} />
        {['mcq','msq','true_false'].map(kind =>
            <section key={kind} aria-label={kind} style={{ marginBlock: 12 }}>
                <button style={{ width:'100%', padding: 10, border:'1px solid var(--border-subtle)', borderRadius:10 }}
                    onClick={e => e.currentTarget.setAttribute('aria-pressed','true')}>
                    <Content variant="option" source={kind === 'true_false' ? 'True' : '**Select** `x` or $a^2$'} />
                </button>
            </section>)}
        <Content variant="explanation" source={'```python\n    print("<html>")\n```\n\n```\n' + 'x'.repeat(150) + '\n```'} />
        <Content source={'$$' + 'x+'.repeat(100) + '1$$'} />
        <Content source={'C++ i++ + j++ \\+\\+literal\\+\\+ `x++`'} />
        <Content source={malicious} imageUrl="https://bad.invalid/x" imageAlt="External" />
        <Content source="Diagram" imageUrl="/question-assets/chart.png" imageAlt="Sales chart" />
        <Content variant="option" source="" imageUrl="/question-assets/missing.png" imageAlt="Missing chart" />
    </main>);
