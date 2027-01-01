import { lookup } from 'node:dns/promises';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { Inject, Injectable } from '@nestjs/common';
import type { Config } from './config.js';
import { wrong } from './problem.js';
import { CONFIG } from './tokens.js';

const inside = new BlockList();
for (const [net, bits] of [['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16], ['127.0.0.0', 8], ['100.64.0.0', 10], ['0.0.0.0', 8]] as const) inside.addSubnet(net, bits);
for (const [net, bits] of [['fc00::', 7], ['::1', 128], ['::', 128]] as const) inside.addSubnet(net, bits, 'ipv6');
// Cloud providers hand out the keys of the server at these addresses. Nobody has a reason to go there.
const never = new BlockList();
never.addSubnet('169.254.0.0', 16);
never.addSubnet('fe80::', 10, 'ipv6');
// An IPv4 address can also be written as IPv6, such as ::ffff:a00:1 for 10.0.0.1. The list of Node.js knows both.
const hit = (list: BlockList, ip: string) => list.check(ip, isIP(ip) === 6 ? 'ipv6' : 'ipv4');

/** Checks addresses that somebody types into a form, so that our server cannot be used to look around inside the network. */
@Injectable()
export class Reach {
  constructor(@Inject(CONFIG) private readonly config: Config) {}

  async host(name: string, field: string): Promise<void> {
    const ips = isIP(name) ? [{ address: name }] : await lookup(name, { all: true }).catch(() => []);
    if (!ips.length) throw wrong(field, `${name} cannot be found. Check the spelling.`);
    if (ips.some(({ address }) => hit(never, address))) throw wrong(field, 'This address is not allowed.');
    if (!this.config.ALLOW_PRIVATE_HOSTS && ips.some(({ address }) => hit(inside, address))) throw wrong(field, 'This address is inside your own network. Whoever runs the server has to allow that with ALLOW_PRIVATE_HOSTS=true.');
  }
  /** For a connection: looks once more at the very moment, because a name can lead somewhere else than on the day it was entered. */
  readonly lookup: LookupFunction = (name, options, done) => {
    lookup(name, { ...options, all: true }).then((all) => {
      if (all.some(({ address }) => hit(never, address) || (!this.config.ALLOW_PRIVATE_HOSTS && hit(inside, address)))) throw new Error(`${name} leads into the private network`);
      if (options.all) done(null, all);
      else done(null, all[0]!.address, all[0]!.family);
    }).catch((err: Error) => done(err, '', 0));
  };
  async url(text: string, field: string): Promise<void> {
    const url = URL.canParse(text) ? new URL(text) : null;
    if (!url || (url.protocol !== 'https:' && !(this.config.ALLOW_PRIVATE_HOSTS && url.protocol === 'http:'))) throw wrong(field, 'Enter an address that starts with https://.');
    if (url.username || url.password) throw wrong(field, 'Leave names and passwords out of the address.');
    await this.host(url.hostname.replace(/^\[|\]$/g, ''), field);
  }
}
