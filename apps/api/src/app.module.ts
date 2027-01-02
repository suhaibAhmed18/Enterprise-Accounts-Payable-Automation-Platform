import { type DynamicModule, Global, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { StandardSchemaValidationPipe } from '@nestjs/common';
import type { Config } from './core/config.js';
import { Vault } from './core/crypto.js';
import { Database } from './core/db.js';
import { ErrorFilter, fromIssues } from './core/errors.js';
import { FileStore } from './core/files.js';
import { AccessGuard } from './core/guard.js';
import { HealthController } from './core/health.controller.js';
import { Jobs } from './core/jobs.js';
import { Mailer } from './core/mail.js';
import { Reach } from './core/reach.js';
import { CONFIG, LOG, type Log } from './core/tokens.js';
import { Work } from './core/work.js';
import { AuditController, AuditService } from './modules/audit/audit.controller.js';
import { Attempts } from './modules/auth/attempts.js';
import { AuthController } from './modules/auth/auth.controller.js';
import { AuthService } from './modules/auth/auth.service.js';
import { Sessions } from './modules/auth/sessions.js';
import { DeletingService } from './modules/org/deleting.js';
import { OrgController, OrgService } from './modules/org/org.controller.js';
import { PeopleController, PeopleService } from './modules/people/people.controller.js';
import { ApprovalsController } from './modules/approvals/approvals.controller.js';
import { ApprovalsService } from './modules/approvals/approvals.service.js';
import { RulesService } from './modules/approvals/rules.service.js';
import { ErpController } from './modules/erp/erp.controller.js';
import { ErpService } from './modules/erp/erp.service.js';
import { PostingService } from './modules/erp/posting.service.js';
import { DigestService } from './modules/invoices/digest.js';
import { Flow } from './modules/invoices/flow.js';
import { InvoicesController } from './modules/invoices/invoices.controller.js';
import { InvoicesService } from './modules/invoices/invoices.service.js';
import { localReader } from './modules/invoices/local-reader.js';
import { Owners } from './modules/invoices/owners.js';
import { type Reader, READER, ReadingService } from './modules/invoices/reading.js';
import { OrdersController, OrdersService } from './modules/orders/orders.controller.js';
import { ChoicesController } from './modules/org/choices.controller.js';
import { SuppliersController } from './modules/suppliers/suppliers.controller.js';
import { SuppliersService } from './modules/suppliers/suppliers.service.js';
import { MailboxesController, MailboxesService } from './modules/mailboxes/mailboxes.js';
import { MailSource } from './modules/mailboxes/source.js';
import { KeysController, KeysService } from './modules/public/keys.js';
import { PublicApi, PublicController } from './modules/public/v1.js';
import { ReportsController, ReportsService } from './modules/reports/reports.js';
import { OpenId } from './modules/sso/oidc.js';
import { ProvidersService } from './modules/sso/providers.service.js';
import { Saml } from './modules/sso/saml.js';
import { CompanySignIn } from './modules/sso/sign-in.service.js';
import { ProvidersController, SsoController } from './modules/sso/sso.controller.js';
import { Worker } from './worker.js';

const CORE = [Database, Jobs, Work, Mailer, { provide: Vault, useFactory: (c: Config) => new Vault(c), inject: [CONFIG] }];

/** What tests and other installations put in place of ours. */
export interface Parts {
  reader?: Reader;
  mail?: Pick<MailSource, 'test' | 'read'>;
}

@Global()
@Module({})
export class AppModule {
  static with(config: Config, log: Log, parts: Parts = {}): DynamicModule {
    return {
      module: AppModule,
      controllers: [HealthController, AuthController, OrgController, ChoicesController, PeopleController, AuditController, SuppliersController, OrdersController, InvoicesController, ApprovalsController, ErpController, MailboxesController, ReportsController, KeysController, PublicController, SsoController, ProvidersController],
      providers: [
        { provide: CONFIG, useValue: config },
        { provide: LOG, useValue: log },
        ...CORE,
        Attempts,
        Sessions,
        AuthService,
        OrgService,
        DeletingService,
        PeopleService,
        AuditService,
        FileStore,
        SuppliersService,
        OrdersService,
        Owners,
        ApprovalsService,
        Flow,
        RulesService,
        InvoicesService,
        ReadingService,
        DigestService,
        Reach,
        ErpService,
        PostingService,
        parts.mail ? { provide: MailSource, useValue: parts.mail } : MailSource,
        MailboxesService,
        ReportsService,
        KeysService,
        PublicApi,
        OpenId,
        Saml,
        CompanySignIn,
        ProvidersService,
        { provide: READER, useValue: parts.reader ?? localReader },
        Worker,
        { provide: APP_GUARD, useClass: AccessGuard },
        { provide: APP_FILTER, useClass: ErrorFilter },
        { provide: APP_PIPE, useValue: new StandardSchemaValidationPipe({ exceptionFactory: fromIssues }) },
      ],
    };
  }
}
