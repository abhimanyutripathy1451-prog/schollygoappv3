import { createServer } from 'node:http';
import { createSessionProxy } from './proxy.mjs';

const origin = new URL(process.env.APP_ORIGIN);
if (origin.protocol !== 'https:' || origin.origin !== process.env.APP_ORIGIN) throw new Error('APP_ORIGIN must use HTTPS');
process.umask(0o077);
const proxy = createSessionProxy({ origin: origin.origin, behindIngress: true, database: '/data/sessions.sqlite' });
createServer(proxy.handler).listen(8080);
