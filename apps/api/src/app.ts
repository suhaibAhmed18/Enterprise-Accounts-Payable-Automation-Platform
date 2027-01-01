import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import { type LoggerService, RequestMethod } from '@nestjs/common';
import { ModulesContainer, NestFactory, Reflector } from '@nestjs/core';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { DocumentBuilder, type OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import { AppModule, type Parts } from './app.module.js';
import { ACCESS } from './core/access.js';
import type { Config } from './core/config.js';
import type { Log } from './core/tokens.js';

/** Addresses where somebody could try out passwords, codes or links. They have a counter of their own. */
const GUESSABLE = /^\/api\/auth\/(sign-in|code|forgot-password|new-password|link|confirm)\b(?!s)/;
/** Nothing can be guessed here, but every start is kept for a while. Enough for an office that begins its day at the same minute. */
const STARTS = /^\/api\/auth\/sso\/start\b/;
const kindOf = (url: string) => (GUESSABLE.test(url) ? 'sign-in' : STARTS.test(url) ? 'start' : 'rest');
const PER_MINUTE = { 'sign-in': 60, start: 300, rest: 3000 };

export async function buildApp(config: Config, log: Log, parts: Parts = {}): Promise<NestFastifyApplication> {
  const adapter = new FastifyAdapter({ trustProxy: config.PROXIES || false, bodyLimit: 1024 * 1024, genReqId: () => randomUUID(), logger: false } as object);
  const app = await NestFactory.create<NestFastifyApplication>(AppModule.with(config, log, parts), adapter, { logger: nestLog(log), abortOnError: false });
  app.setGlobalPrefix('api', { exclude: [{ path: 'healthz', method: RequestMethod.GET }, { path: 'readyz', method: RequestMethod.GET }] });

  // These answers are data, never pages: nothing in them may run or be framed.
  await app.register(helmet, {
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"], baseUri: ["'none'"], formAction: ["'none'"] } },
    hsts: config.secure ? { maxAge: 63_072_000, includeSubDomains: true } : false,
    referrerPolicy: { policy: 'no-referrer' },
    frameguard: { action: 'deny' },
  });
  await app.register(cookie);
  await app.register(multipart, { limits: { files: 50, fields: 10, fileSize: config.MAX_FILE_MB * 1024 * 1024, parts: 60 }, throwFileSizeLimit: true });
  await app.register(rateLimit, {
    global: true,
    timeWindow: 60_000,
    // A whole office can share one address, so these are generous. Guessing passwords is slowed down by Attempts.
    max: (req) => PER_MINUTE[kindOf(req.url)],
    keyGenerator: (req) => `${req.ip} ${kindOf(req.url)}`,
    enableDraftSpec: true,
  });
  const fastify = app.getHttpAdapter().getInstance();
  fastify.addHook('onSend', async (_req, reply) => {
    if (!reply.hasHeader('cache-control')) void reply.header('cache-control', 'no-store');
  });
  fastify.addHook('onResponse', async (req, reply) => {
    // The route, not the address: addresses can hold names and numbers that do not belong in a log.
    if (!req.url.endsWith('z')) log.info({ method: req.method, route: req.routeOptions.url, status: reply.statusCode, ms: Math.round(reply.elapsedTime), id: req.id }, 'request');
  });

  mustHaveRules(app);
  app.enableShutdownHooks();
  return app;
}

/** An address that somebody forgot to protect stops the server instead of staying open. */
function mustHaveRules(app: NestFastifyApplication): void {
  const reflector = app.get(Reflector);
  const open: string[] = [];
  for (const { metatype } of controllersOf(app)) {
    for (const name of Object.getOwnPropertyNames(metatype.prototype)) {
      const fn = metatype.prototype[name];
      if (typeof fn !== 'function' || Reflect.getMetadata(METHOD_METADATA, fn) === undefined) continue;
      if (!reflector.getAllAndOverride(ACCESS, [fn, metatype])) open.push(`${metatype.name}.${name} (${Reflect.getMetadata(PATH_METADATA, fn)})`);
    }
  }
  if (open.length) throw new Error(`These addresses do not say who may call them: ${open.join(', ')}`);
}
const controllersOf = (app: NestFastifyApplication): { metatype: any }[] => [...(app.get(ModulesContainer) as ModulesContainer).values()].flatMap((m) => [...m.controllers.values()]);

export const describe = (app: NestFastifyApplication): OpenAPIObject =>
  SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('Apex AP').setVersion('1').build());

/** Nest's own messages go the same way as ours. */
const nestLog = (log: Log): LoggerService => {
  const to = (level: 'debug' | 'warn' | 'error') => (message: unknown, ...rest: unknown[]) => log[level]({ from: rest.at(-1) }, String(message instanceof Error ? message.stack : message));
  return { log: to('debug'), warn: to('warn'), error: to('error') };
};
