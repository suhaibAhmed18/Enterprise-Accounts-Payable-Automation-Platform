import { pino } from 'pino';
import { buildApp } from './app.js';
import { readConfig } from './core/config.js';
import { forLog } from './core/errors.js';
import { Jobs } from './core/jobs.js';
import { Worker } from './worker.js';

const role = process.env.ROLE ?? 'all';
const config = readConfig();
const log = pino({ level: config.LOG_LEVEL, base: { role }, serializers: { err: forLog }, redact: ['*.password', '*.token', '*.secret', 'req.headers.cookie', 'req.headers.authorization'] });

process.on('unhandledRejection', (err) => log.error({ err }, 'unhandled rejection'));

try {
  const app = await buildApp(config, log);
  if (role === 'worker') {
    await app.init();
    await app.get(Worker).start();
    log.info('worker started');
  } else {
    if (role === 'all') await app.get(Worker).start();
    else await app.get(Jobs).start(false);
    await app.listen({ port: config.PORT, host: config.HOST });
    log.info({ port: config.PORT }, 'server started');
  }
} catch (err) {
  log.fatal({ err }, 'could not start');
  process.exitCode = 1;
  setTimeout(() => process.exit(1), 200);
}
