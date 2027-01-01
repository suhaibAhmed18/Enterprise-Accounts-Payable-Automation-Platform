import { Body, Controller, Delete, Get, Header, HttpCode, Param, Post, Put, Req as Request, Res } from '@nestjs/common';
import { ApiExcludeEndpoint, ApiTags } from '@nestjs/swagger';
import { id } from '@apex/shared';
import type { FastifyReply } from 'fastify';
import { z } from 'zod';
import { Access, type Req, Who } from '../../core/access.js';
import type { Actor } from '../../core/actor.js';
import { ProviderBody, ProvidersService } from './providers.service.js';
import { Saml } from './saml.js';
import { CompanySignIn } from './sign-in.service.js';

const StartBody = z.object({ providerId: id, next: z.string().max(1000).optional() });
type Provider = z.output<typeof ProviderBody>;

@ApiTags('Account')
@Controller('auth/sso')
export class SsoController {
  constructor(
    private readonly signIn: CompanySignIn,
    private readonly saml: Saml,
  ) {}

  @Get('ways') @Access('anyone') ways() {
    return this.signIn.ways();
  }
  /** Starting takes our own page, not only a link, so nobody can be sent to sign in from somewhere else. */
  @Post('start') @HttpCode(200) @Access('anyone') start(@Body({ schema: StartBody }) body: z.output<typeof StartBody>, @Request() req: Req, @Res({ passthrough: true }) reply: FastifyReply) {
    return this.signIn.signIn(req, reply, body.providerId, body.next);
  }
  @Post('confirm') @HttpCode(200) @Access('person', { beforeCodes: true }) confirm(@Who() who: Actor, @Request() req: Req, @Res({ passthrough: true }) reply: FastifyReply) {
    return this.signIn.confirm(req, reply, who);
  }

  // The browser comes to these by itself, so the answer is always another page.
  @Get('callback') @Access('anyone') @ApiExcludeEndpoint() async callback(@Request() req: Req, @Res() reply: FastifyReply) {
    return reply.redirect(await this.signIn.fromOpenId(req, reply), 303);
  }
  /** The one address that other websites may post to. See core/guard.ts. */
  @Post('saml') @Access('anyone') @ApiExcludeEndpoint() async answer(@Request() req: Req, @Res() reply: FastifyReply) {
    return reply.redirect(await this.signIn.fromSaml(req), 303);
  }
  @Get('finish') @Access('anyone') @ApiExcludeEndpoint() async finish(@Request() req: Req, @Res() reply: FastifyReply) {
    return reply.redirect(await this.signIn.finishSaml(req, reply), 303);
  }
  @Get('metadata') @Access('anyone') @Header('content-type', 'application/samlmetadata+xml; charset=utf-8') @Header('content-disposition', 'attachment; filename="apex-ap-metadata.xml"') metadata() {
    return this.saml.metadata();
  }
}

@ApiTags('Companies')
@Controller()
export class ProvidersController {
  constructor(
    private readonly providers: ProvidersService,
    private readonly signIn: CompanySignIn,
  ) {}

  @Get('sign-in-providers') @Access('settings.edit') list(@Who() who: Actor) {
    return this.providers.list(who);
  }
  @Post('sign-in-providers') @Access('settings.edit', { fresh: true }) add(@Who() who: Actor, @Body({ schema: ProviderBody }) body: Provider) {
    return this.providers.save(who, null, body);
  }
  @Put('sign-in-providers/:id') @Access('settings.edit', { fresh: true }) change(@Who() who: Actor, @Param('id', { schema: id }) provider: string, @Body({ schema: ProviderBody }) body: Provider) {
    return this.providers.save(who, provider, body);
  }
  @Delete('sign-in-providers/:id') @HttpCode(204) @Access('settings.edit', { fresh: true }) async remove(@Who() who: Actor, @Param('id', { schema: id }) provider: string) {
    await this.providers.remove(who, provider);
  }
  @Post('sign-in-providers/:id/switch-on') @HttpCode(204) @Access('settings.edit', { fresh: true }) async on(@Who() who: Actor, @Param('id', { schema: id }) provider: string) {
    await this.providers.switch(who, provider, true);
  }
  @Post('sign-in-providers/:id/switch-off') @HttpCode(204) @Access('settings.edit', { fresh: true }) async off(@Who() who: Actor, @Param('id', { schema: id }) provider: string) {
    await this.providers.switch(who, provider, false);
  }
  @Post('sign-in-providers/:id/test') @HttpCode(200) @Access('settings.edit', { fresh: true }) test(@Who() who: Actor, @Param('id', { schema: id }) provider: string, @Request() req: Req, @Res({ passthrough: true }) reply: FastifyReply) {
    return this.signIn.test(req, reply, who, provider);
  }
  @Get('sign-in-tests/:id') @Access('settings.edit') async result(@Who() who: Actor, @Param('id', { schema: id }) attempt: string) {
    return { result: await this.signIn.result(who, attempt) };
  }
  @Get('people/:id/identities') @Access('settings.edit') identities(@Who() who: Actor, @Param('id', { schema: id }) person: string) {
    return this.providers.identities(who, person);
  }
  @Delete('identities/:id') @HttpCode(204) @Access('settings.edit', { fresh: true }) async disconnect(@Who() who: Actor, @Param('id', { schema: id }) identity: string) {
    await this.providers.disconnect(who, identity);
  }
}
