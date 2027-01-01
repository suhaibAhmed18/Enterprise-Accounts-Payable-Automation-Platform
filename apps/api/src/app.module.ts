import { type DynamicModule, Global, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { StandardSchemaValidationPipe } from '@nestjs/common';
import type { Config } from './core/config.js';
import { Vault } from './core/crypto.js';
import { Database } from './core/db.js';
import { ErrorFilter, fromIssues } from './core/errors.js';
import { AccessGuard } from './core/guard.js';
import { HealthController } from './core/health.controller.js';
import { Jobs } from './core/jobs.js';
import { Mailer } from './core/mail.js';
import { CONFIG, LOG, type Log } from './core/tokens.js';
import { Work } from './core/work.js';
import { AuditController, AuditService } from './modules/audit/audit.controller.js';
import { Attempts } from './modules/auth/attempts.js';
import { AuthController } from './modules/auth/auth.controller.js';
import { AuthService } from './modules/auth/auth.service.js';
import { Sessions } from './modules/auth/sessions.js';
import { OrgController, OrgService } from './modules/org/org.controller.js';
import { PeopleController, PeopleService } from './modules/people/people.controller.js';
import { Worker } from './worker.js';

const CORE = [Database, Jobs, Work, Mailer, { provide: Vault, useFactory: (c: Config) => new Vault(c), inject: [CONFIG] }];

@Global()
@Module({})
export class AppModule {
  static with(config: Config, log: Log): DynamicModule {
    return {
      module: AppModule,
      controllers: [HealthController, AuthController, OrgController, PeopleController, AuditController],
      providers: [
        { provide: CONFIG, useValue: config },
        { provide: LOG, useValue: log },
        ...CORE,
        Attempts,
        Sessions,
        AuthService,
        OrgService,
        PeopleService,
        AuditService,
        Worker,
        { provide: APP_GUARD, useClass: AccessGuard },
        { provide: APP_FILTER, useClass: ErrorFilter },
        { provide: APP_PIPE, useValue: new StandardSchemaValidationPipe({ exceptionFactory: fromIssues }) },
      ],
    };
  }
}
