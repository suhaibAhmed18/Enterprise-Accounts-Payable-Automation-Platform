import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { parseExact } from '../json.js';
import type { BcSettings } from '../types.js';
import { MockCompany, type MockCompanyData, type MockInvoice } from './company.js';
import { Faults, type MockFaultRule } from './faults.js';
import { etag, filterRows, pageOf, type Row } from './odata.js';
import { badRequest, changed, notFound, noToken, Refusal } from './refuse.js';
import { sampleCompanies } from './sample.js';
import * as views from './views.js';

export interface MockOptions {
  /** Default: any free port. */
  port?: number;
  companies?: MockCompanyData[];
  tenantId?: string;
  environment?: string;
  clientId?: string;
  clientSecret?: string;
  tokenSeconds?: number;
  /** Largest page, whatever the client asks for. */
  pageSize?: number;
  /** Random waiting time before and after the work of each request. */
  delayMs?: [least: number, most: number];
  /** Answers 429 when more requests than this arrive within the window. */
  throttle?: { requests: number; windowMs: number; retryAfterSeconds: number };
}

export interface MockRequest {
  method: string;
  /** Decoded, and without the part up to /api/v2.0/. */
  path: string;
  headers: IncomingMessage['headers'];
  /** Missing while there is no answer, and for good when a fault took the answer away. */
  status?: number;
}

interface Result {
  status: number;
  body?: Row;
}

const ok = (body: Row): Result => ({ status: 200, body });
const created = (body: Row): Result => ({ status: 201, body });
const noContent: Result = { status: 204 };

/** Behaves like the documented API of Business Central for everything that the client uses. */
export class MockBusinessCentral {
  readonly companies: MockCompany[];
  /** Every request to the API, oldest first. Sign-ins are counted in `signIns`. */
  readonly requests: MockRequest[] = [];
  signIns = 0;
  readonly #options: MockOptions;
  readonly #server: Server;
  readonly #faults = new Faults();
  readonly #tokens = new Map<string, number>();
  readonly #arrivals: number[] = [];
  #failure?: unknown;

  constructor(options: MockOptions = {}) {
    this.#options = options;
    this.companies = (options.companies ?? sampleCompanies()).map((data) => new MockCompany(data));
    this.#server = createServer((request, response) => {
      this.#answer(request, response).catch((error: unknown) => {
        this.#failure = error;
        response.destroy();
      });
    });
  }

  async start(): Promise<this> {
    await new Promise<void>((done, fail) => {
      this.#server.once('error', fail).listen(this.#options.port ?? 0, '127.0.0.1', done);
    });
    return this;
  }

  async stop(): Promise<void> {
    this.#server.closeAllConnections();
    await new Promise((done) => this.#server.close(done));
    // A mistake in the mock itself must not look like a fault that a test asked for.
    if (this.#failure) throw this.#failure;
  }

  get url(): string {
    return `http://127.0.0.1:${(this.#server.address() as AddressInfo).port}`;
  }

  /** Ready to hand to the client. */
  get settings(): BcSettings {
    return { ...this.#identity, apiUrl: this.url, loginUrl: this.url };
  }

  get #identity() {
    const { tenantId, environment, clientId, clientSecret } = this.#options;
    return {
      tenantId: tenantId ?? '7d0f4a52-3c1e-4b6e-9a55-1f0c2d3e4f50',
      environment: environment ?? 'Production',
      clientId: clientId ?? '5b9e6c1d-8f2a-4d37-b0c4-6a7b8c9d0e1f',
      clientSecret: clientSecret ?? 'mock-client-secret',
    };
  }

  /** The company with this ID, or the first one. */
  company(id?: string): MockCompany {
    const found = id === undefined ? this.companies[0] : this.companies.find(({ data }) => data.id === id.toLowerCase());
    if (!found) throw notFound('The company does not exist.');
    return found;
  }

  fail(rule: MockFaultRule): void {
    this.#faults.add(rule);
  }

  clearFaults(): void {
    this.#faults.clear();
  }

  /** From now on, every token that was given out is refused. */
  endTokens(): void {
    this.#tokens.clear();
  }

  async #answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const body = await readBody(request);
    const url = new URL(request.url ?? '/', this.url);
    const method = request.method ?? 'GET';
    const full = decodeURIComponent(url.pathname + url.search);
    const entry: MockRequest = { method, path: full.replace(/^.*?\/api\/v2\.0\//, ''), headers: request.headers };
    const isSignIn = url.pathname.endsWith('/oauth2/v2.0/token');
    if (!isSignIn) this.requests.push(entry);

    const work = (): Result => {
      try {
        return isSignIn ? this.#signIn(url, body) : this.#api(method, url, request.headers, body);
      } catch (error) {
        if (error instanceof Refusal) return refused(error);
        throw error;
      }
    };
    const fault = this.#faults.take(method, full);
    if (fault?.kind === 'refuse') {
      entry.status = fault.status;
      const error = new Refusal(fault.code ?? 'Unknown', fault.message ?? 'The mock was asked to refuse this.', fault.status);
      return send(response, refused(error), fault.retryAfter === undefined ? {} : { 'Retry-After': fault.retryAfter });
    }
    if (fault?.kind === 'late') {
      request.socket.destroy();
      await wait(fault.ms);
      work();
      return;
    }
    if (fault?.when === 'before') return fault.kind === 'drop' ? void request.socket.destroy() : undefined;
    if (!isSignIn && this.#isTooMuch()) {
      entry.status = 429;
      return send(response, refused(new Refusal('Unknown', 'Too many requests reached. Please wait and try again.', 429)), {
        'Retry-After': String(this.#options.throttle?.retryAfterSeconds ?? 1),
      });
    }
    await this.#delay();
    const result = work();
    await this.#delay();
    if (fault) return fault.kind === 'drop' ? void request.socket.destroy() : undefined;
    entry.status = result.status;
    send(response, result);
  }

  async #delay(): Promise<void> {
    const [least, most] = this.#options.delayMs ?? [0, 0];
    if (most > 0) await wait(least + Math.random() * (most - least));
  }

  #isTooMuch(): boolean {
    const { throttle } = this.#options;
    if (!throttle) return false;
    const now = Date.now();
    while (this.#arrivals[0] !== undefined && this.#arrivals[0] <= now - throttle.windowMs) this.#arrivals.shift();
    if (this.#arrivals.length >= throttle.requests) return true;
    this.#arrivals.push(now);
    return false;
  }

  #signIn(url: URL, body: Buffer): Result {
    this.signIns++;
    const { tenantId, clientId, clientSecret } = this.#identity;
    const form = new URLSearchParams(body.toString());
    const refuse = (code: string, error: string, description: string): Result => ({
      status: error === 'invalid_client' ? 401 : 400,
      body: { error, error_description: `${code}: ${description} Trace ID: ${randomUUID()}` },
    });
    if (decodeURIComponent(url.pathname.split('/')[1] ?? '') !== tenantId) {
      return refuse('AADSTS90002', 'invalid_request', 'Tenant not found.');
    }
    if (form.get('grant_type') !== 'client_credentials' || form.get('scope') !== 'https://api.businesscentral.dynamics.com/.default') {
      return refuse('AADSTS70011', 'invalid_scope', 'The provided value for scope is not valid.');
    }
    if (form.get('client_id') !== clientId) {
      return refuse('AADSTS700016', 'unauthorized_client', `Application with identifier '${form.get('client_id')}' was not found in the directory.`);
    }
    if (form.get('client_secret') !== clientSecret) {
      return refuse('AADSTS7000215', 'invalid_client', `Invalid client secret provided: '${form.get('client_secret')}'.`);
    }
    const token = `mock-token-${randomUUID()}`;
    const seconds = this.#options.tokenSeconds ?? 3599;
    this.#tokens.set(token, Date.now() + seconds * 1000);
    return ok({ token_type: 'Bearer', expires_in: seconds, ext_expires_in: seconds, access_token: token });
  }

  #api(method: string, url: URL, headers: IncomingMessage['headers'], body: Buffer): Result {
    const until = this.#tokens.get(headers.authorization?.replace(/^Bearer /, '') ?? '');
    if (until === undefined || until < Date.now()) {
      throw new Refusal('Authentication_InvalidCredentials', 'The server has rejected the client credentials.', 401);
    }
    const [, environment, rest] = /^\/v2\.0\/[^/]+\/([^/]+)\/api\/v2\.0\/(.*)$/.exec(decodeURIComponent(url.pathname)) ?? [];
    if (rest === undefined) throw notFound();
    if (environment?.toLowerCase() !== this.#identity.environment.toLowerCase()) {
      throw new Refusal('NoEnvironment', `Environment '${environment}' does not exist.`, 404);
    }

    const [first, ...steps] = rest.split('/').map(readStep);
    if (first?.name !== 'companies') throw notFound();
    const list = (rows: Row[]) => {
      if (method !== 'GET') throw new Refusal('BadRequest_MethodNotAllowed', `'${method}' requests are not allowed here.`, 405);
      return ok(pageOf(filterRows(rows, url.searchParams.get('$filter')), url, String(headers.prefer ?? ''), this.#options.pageSize ?? 20_000));
    };
    if (!first.id) return list(this.companies.map(views.companyRow));

    const company = this.companies.find(({ data }) => data.id === first.id);
    if (!company) throw new Refusal('Internal_CompanyNotFound', "Can't process the request because the company can't be found.", 404);
    const expand = url.searchParams.get('$expand');
    const expands = (name: string): boolean => {
      if (expand !== null && expand !== name) throw badRequest(`Could not find a property named '${expand}'.`);
      return expand === name;
    };
    const json = () => (body.length ? (parseExact(body.toString()) as Row) : {});
    const ifMatch = headers['if-match'];
    const route = [method === 'GET' ? '' : `${method} `, ...steps.map(({ name, id }) => `/${name}${id ? '()' : ''}`)].join('');
    const [one, two] = steps;

    switch (route) {
      case '/vendors':
        return list(views.vendorRows(company, expands('paymentTerm')));
      case '/accounts':
        return list(views.accountRows(company));
      case '/dimensions':
        return list(views.dimensionRows(company));
      case '/dimensionValues':
        return list(views.dimensionValueRows(company));
      case '/dimensions()/dimensionValues':
        return list(views.dimensionValueRows(company).filter((row) => row['dimensionId'] === one!.id));
      case '/taxGroups':
        return list(views.taxGroupRows(company));
      case '/paymentTerms':
        return list(views.paymentTermRows(company));
      case '/purchaseOrders':
        return list(views.orderRows(company, expands('purchaseOrderLines')));

      case '/purchaseInvoices': {
        const withLines = expands('purchaseInvoiceLines');
        return list(company.invoices.map((invoice) => views.invoiceRow(company, invoice, withLines)));
      }
      case '/purchaseInvoices()':
        return ok(views.invoiceRow(company, company.invoice(one!.id!), expands('purchaseInvoiceLines')));
      case 'POST /purchaseInvoices':
        return created(views.invoiceRow(company, company.create(json()), false));
      case 'DELETE /purchaseInvoices()': {
        const invoice = company.invoice(one!.id!);
        requireMatch(ifMatch, invoiceTag(invoice));
        company.delete(invoice);
        return noContent;
      }
      case 'POST /purchaseInvoices()/Microsoft.NAV.post':
        company.post(company.invoice(one!.id!));
        return noContent;
      case 'POST /purchaseInvoices()/purchaseInvoiceLines': {
        const invoice = company.invoice(one!.id!);
        return created(views.lineRow(company, invoice, company.addLine(invoice, json())));
      }

      case '/purchaseInvoiceLines()/dimensionSetLines':
        return list(company.findLine(one!.id!).line.dimensions.map((value) => views.dimensionLineRow(company, one!.id!, value)));
      case 'POST /purchaseInvoiceLines()/dimensionSetLines':
        return created(views.dimensionLineRow(company, one!.id!, company.addDimension(one!.id!, json())));
      case 'PATCH /purchaseInvoiceLines()/dimensionSetLines()': {
        const current = company.findLine(one!.id!).line.dimensions.find(({ dimensionId }) => dimensionId === two!.id);
        if (!current) throw notFound();
        requireMatch(ifMatch, etag(current.dimensionId, current.valueId));
        return ok(views.dimensionLineRow(company, one!.id!, company.changeDimension(one!.id!, two!.id!, json())));
      }

      case '/purchaseInvoices()/documentAttachments': {
        const { id, attachments } = company.invoice(one!.id!);
        return list(attachments.map((attachment) => views.attachmentRow(id, attachment, attachments.length === 1)));
      }
      case 'POST /documentAttachments': {
        const request = json();
        return created(views.attachmentRow(String(request['parentId']), company.attach(request), true));
      }
      case 'PATCH /documentAttachments()/attachmentContent':
        requireMatch(ifMatch, '*');
        company.fillAttachment(one!.id!, new Uint8Array(body));
        return noContent;

      default:
        throw notFound(`Resource not found for the segment '${steps.at(-1)?.name}'.`);
    }
  }
}

export const startMock = (options?: MockOptions): Promise<MockBusinessCentral> => new MockBusinessCentral(options).start();

const invoiceTag = ({ id, version }: MockInvoice) => etag(id, version);

function requireMatch(ifMatch: string | undefined, current: string): void {
  if (ifMatch === undefined) throw noToken();
  if (ifMatch !== '*' && ifMatch !== current) throw changed();
}

function readStep(step: string): { name: string; id?: string } {
  const [, name, id] = /^([\w.]+)(?:\(([0-9a-f-]{36})\))?$/i.exec(step) ?? [];
  if (!name) throw badRequest(`Bad Request - Error in query syntax: ${step}`, 'BadRequest_NotFound');
  return id ? { name, id: id.toLowerCase() } : { name };
}

const refused = ({ status, code, message }: Refusal): Result => ({
  status,
  body: { error: { code, message: `${message}  CorrelationId:  ${randomUUID()}.` } },
});

function send(response: ServerResponse, { status, body }: Result, headers: Record<string, string> = {}): void {
  response.writeHead(status, { ...headers, ...(body ? { 'Content-Type': 'application/json; odata.metadata=minimal' } : {}) });
  response.end(body ? JSON.stringify(body) : undefined);
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function readBody(request: IncomingMessage): Promise<Buffer> {
  const parts: Buffer[] = [];
  for await (const part of request) parts.push(part as Buffer);
  return Buffer.concat(parts);
}
