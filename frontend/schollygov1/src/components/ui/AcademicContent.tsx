import { memo, useLayoutEffect, useRef, useState } from 'react';
import { Fragment, type ReactNode } from 'react';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import type { Nodes } from 'mdast';
import gfm from 'remark-gfm';
import math from 'remark-math';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import './AcademicContent.css';

export interface AcademicContentProps {
    source: string;
    variant?: 'question' | 'option' | 'explanation';
    imageUrl?: string | null;
    imageAlt?: string | null;
    format?: string;
}

const parser = unified().use(remarkParse).use(gfm).use(math);

function renderNode(node: Nodes, source: string, depth = 0): ReactNode {
    const raw = () => source.slice(node.position?.start.offset, node.position?.end.offset);
    if (depth > 32) return raw();
    const children = () => 'children' in node && node.children.map((child, i) =>
        <Fragment key={i}>{renderNode(child, source, depth + 1)}</Fragment>);
    switch (node.type) {
        case 'root': return children();
        case 'paragraph': return <p>{children()}</p>;
        case 'text': {
            // Escaped plus signs have already been decoded by CommonMark.
            const literal = raw();
            if (!literal.includes('++')) return node.value;
            const parts = literal.split(/(?<![\p{L}\p{N}_+\\])\+\+([^\s+](?:[^+\n]*[^\s+])?)\+\+(?![\p{L}\p{N}_+])/gu);
            const decoded = parts.map(part => part.replace(/\\([!-/:-@[-`{-~])/g, '$1'));
            if (decoded.map((part, i) => i % 2 ? '++' + part + '++' : part).join('') !== node.value)
                return node.value;
            return decoded.map((part, i) => i % 2 ? <u key={i}>{part}</u> : part);
        }
        case 'break': return <br />;
        case 'strong': return <strong>{children()}</strong>;
        case 'emphasis': return <em>{children()}</em>;
        case 'list': return node.ordered ? <ol start={node.start ?? 1}>{children()}</ol> : <ul>{children()}</ul>;
        case 'listItem': return <li>{children()}</li>;
        case 'inlineCode': return <code>{node.value}</code>;
        case 'code': return <pre className="academic-scroll"><code>{node.value}</code></pre>;
        case 'math':
        case 'inlineMath': {
            const literal = raw();
            const display = literal.startsWith('$$');
            if (display && (!literal.trimEnd().endsWith('$$') || literal.trim() === '$$' ||
                (node.type === 'math' && node.meta))) return literal;
            if (!display && (/^\$\s|\s\$$/.test(literal) || /^\d[\d,.]*\s/.test(node.value))) return literal;
            return <Formula display={display} value={node.value} />;
        }
        case 'table': {
            const rows = node.children.map((row, i) => {
                const Cell = i ? 'td' : 'th';
                return <tr key={i}>{row.children.map((cell, j) =>
                    <Cell key={j} scope={i ? undefined : 'col'} style={{ textAlign: node.align?.[j] || 'start' }}>
                        {renderNode(cell, source, depth + 1)}
                    </Cell>)}</tr>;
            });
            return <div className="academic-scroll"><table><thead>{rows[0]}</thead>
                <tbody>{rows.slice(1)}</tbody></table></div>;
        }
        case 'tableCell':
        case 'link':
        case 'linkReference': return children();
        case 'image':
        case 'imageReference':
        case 'definition':
        case 'html': return null;
        default: return raw();
    }
}

function content(source: string) {
    try {
        return renderNode(parser.parse(source), source);
    } catch {
        return source;
    }
}

function Formula({ value, display }: { value: string; display: boolean }) {
    const target = useRef<HTMLSpanElement>(null);
    useLayoutEffect(() => {
        const element = target.current!;
        try {
            if (value.length > 2048 || /\\(?:html|href|url|include|input|write|def|gdef|newcommand|renewcommand)/i.test(value))
                throw new Error('Unsupported math');
            katex.render(value, element, { displayMode: display, trust: false, strict: 'error',
                throwOnError: true, maxExpand: 300, maxSize: 10, output: 'htmlAndMathml' });
        } catch {
            element.textContent = value;
        }
    }, [value, display]);
    return <span className={display ? 'academic-display' : 'academic-inline'} ref={target} />;
}

const prefix = import.meta.env.VITE_QUESTION_IMAGE_PATH_PREFIX || '/question-assets/';

function AcademicImage({ url, alt }: { url: string; alt?: string | null }) {
    const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
    const valid = /^\/(?:[\w-]+\/)+$/.test(prefix) && url.startsWith(prefix) &&
        /^(?:[\w-]+\/)*[\w-]+(?:\.[\w-]+)*$/.test(url.slice(prefix.length)) &&
        url.length <= 500 && alt?.trim();
    if (!valid || state === 'failed') return <span role="status">Image unavailable{alt?.trim() && ' — ' + alt}</span>;
    return <span className="academic-image" aria-busy={state === 'loading'}>
        {state === 'loading' && <span role="status">Loading image…</span>}
        <img src={url} alt={alt!} decoding="async" draggable={false}
            onLoad={() => setState('ready')} onError={() => setState('failed')} />
    </span>;
}

export const AcademicContent = memo(function AcademicContent({
    source, variant = 'question', imageUrl, imageAlt, format = 'markdown-v1',
}: AcademicContentProps) {
    if (format !== 'markdown-v1' || source.length > 65535)
        return <span role="status">Unsupported academic content</span>;
    return <div key={imageUrl} className={'academic academic-' + variant}>
        {content(source)}
        {imageUrl && <AcademicImage url={imageUrl} alt={imageAlt} />}
    </div>;
});



