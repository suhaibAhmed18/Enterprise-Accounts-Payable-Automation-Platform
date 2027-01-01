import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Permission } from '@apex/shared';
import type { FastifyRequest } from 'fastify';
import type { Actor } from './actor.js';
import type { Scope } from './key-actor.js';

export type Need =
  /** No sign-in needed. */
  | 'anyone'
  /** The password was right, the code is still missing. */
  | 'half'
  /** Any person who is signed in. */
  | 'person'
  /** Another system with a key. People and their browsers cannot use these addresses. */
  | 'key'
  | Permission;
export interface AccessRule {
  need: Need;
  /** Ask for the password or a code again when the last time was more than 15 minutes ago. */
  fresh?: boolean;
  /** Stays open while somebody still has to set up their codes. */
  beforeCodes?: boolean;
  /** What the key has to allow. */
  scope?: Scope;
}
export const ACCESS = Symbol('access');

/**
 * Who may call this address. The server does not start when an address has no rule. A permission only says that they may do it
 * in some company: the service still has to ask about the company of the record.
 */
export const Access = (need: Need, more: Omit<AccessRule, 'need'> = {}) => SetMetadata(ACCESS, { need, ...more } satisfies AccessRule);

export type Req = FastifyRequest & { actor?: Actor };
export const Who = createParamDecorator((_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<Req>().actor);
