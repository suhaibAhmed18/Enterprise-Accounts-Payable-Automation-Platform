import { Body, Controller, Delete, Get, HttpCode, Param, Post, Req as Request, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ChangePassword, ConfirmIdentity, ForgotPassword, id, NewPassword, SecondStep, SignIn, TurnOnCodes } from '@apex/shared';
import type { FastifyReply } from 'fastify';
import { z } from 'zod';
import { Access, type Req, Who } from '../../core/access.js';
import type { Actor } from '../../core/actor.js';
import { AuthService } from './auth.service.js';
import { Sessions } from './sessions.js';

const visitor = (req: Req) => ({ ip: req.ip ?? null, agent: req.headers['user-agent'] });
const Token = z.object({ token: z.string().min(20).max(200) });

@ApiTags('Account')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: Sessions,
  ) {}

  @Post('sign-in') @HttpCode(200) @Access('anyone')
  async signIn(@Body({ schema: SignIn }) body: z.output<typeof SignIn>, @Request() req: Req, @Res({ passthrough: true }) reply: FastifyReply) {
    const { token, step } = await this.auth.signIn(body.email, body.password, visitor(req));
    this.sessions.give(reply, token);
    return step;
  }

  @Post('code') @HttpCode(200) @Access('half')
  async code(@Who() who: Actor, @Body({ schema: SecondStep }) body: z.output<typeof SecondStep>, @Request() req: Req, @Res({ passthrough: true }) reply: FastifyReply) {
    this.sessions.give(reply, await this.auth.secondStep(who, body.code, visitor(req)));
    return { next: 'done' };
  }

  @Post('sign-out') @HttpCode(204) @Access('half')
  async signOut(@Who() who: Actor, @Res({ passthrough: true }) reply: FastifyReply) {
    await this.auth.signOut(who);
    this.sessions.take(reply);
  }

  /** Always the same answer, so nobody learns who has an account. */
  @Post('forgot-password') @HttpCode(204) @Access('anyone')
  async forgot(@Body({ schema: ForgotPassword }) body: z.output<typeof ForgotPassword>) {
    await this.auth.forgot(body.email);
  }

  @Post('link') @HttpCode(200) @Access('anyone')
  link(@Body({ schema: Token }) body: z.output<typeof Token>) {
    return this.auth.readToken(body.token);
  }

  @Post('new-password') @HttpCode(200) @Access('anyone')
  async newPassword(@Body({ schema: NewPassword }) body: z.output<typeof NewPassword>, @Request() req: Req, @Res({ passthrough: true }) reply: FastifyReply) {
    const { token, step } = await this.auth.newPassword(body.token, body.password, visitor(req));
    this.sessions.give(reply, token);
    return step;
  }

  @Get('me') @Access('person', { beforeCodes: true })
  me(@Who() who: Actor) {
    return this.auth.me(who);
  }

  @Post('confirm') @HttpCode(200) @Access('person', { beforeCodes: true })
  confirm(@Who() who: Actor, @Body({ schema: ConfirmIdentity }) body: z.output<typeof ConfirmIdentity>) {
    return this.auth.confirm(who, body);
  }

  @Post('password') @HttpCode(204) @Access('person')
  async changePassword(@Who() who: Actor, @Body({ schema: ChangePassword }) body: z.output<typeof ChangePassword>) {
    await this.auth.changePassword(who, body.current, body.password);
  }

  @Post('codes/start') @HttpCode(200) @Access('person', { beforeCodes: true, fresh: true })
  startCodes(@Who() who: Actor) {
    return this.auth.startCodes(who);
  }
  @Post('codes/finish') @HttpCode(200) @Access('person', { beforeCodes: true })
  finishCodes(@Who() who: Actor, @Body({ schema: TurnOnCodes }) body: z.output<typeof TurnOnCodes>) {
    return this.auth.finishCodes(who, body.code);
  }
  @Post('codes/stop') @HttpCode(204) @Access('person', { fresh: true })
  async stopCodes(@Who() who: Actor) {
    await this.auth.stopOwnCodes(who);
  }

  @Get('devices') @Access('person')
  devices(@Who() who: Actor) {
    return this.auth.devices(who);
  }
  @Delete('devices/:id') @HttpCode(204) @Access('person')
  async endDevice(@Who() who: Actor, @Param('id', { schema: id }) device: string) {
    await this.auth.endDevice(who, device);
  }
}
