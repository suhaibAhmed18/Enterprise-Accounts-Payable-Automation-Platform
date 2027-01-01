import { z } from 'zod';

const key = z
  .string()
  .refine((v) => Buffer.from(v, 'base64').length === 32, 'Must be 32 random bytes in base64. Make one with: openssl rand -base64 32');
const yes = z.enum(['true', 'false']).default('false').transform((v) => v === 'true');

const Env = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('production'),
    APP_URL: z.url().transform((v) => v.replace(/\/+$/, '')),
    HOST: z.string().default('0.0.0.0'),
    PORT: z.coerce.number().int().default(4630),
    /** How many reverse proxies stand in front. Needed to see the real address of a visitor. */
    PROXIES: z.coerce.number().int().min(0).max(5).default(0),
    DATABASE_URL: z.string().min(1),
    DATABASE_POOL: z.coerce.number().int().min(2).max(100).default(15),
    DATABASE_CA_FILE: z.string().optional(),
    MASTER_KEY: key,
    /** The key before this one, while secrets are moved over. */
    MASTER_KEY_OLD: key.optional(),
    FILES_DIR: z.string().optional(),
    S3_BUCKET: z.string().optional(),
    S3_ENDPOINT: z.url().optional(),
    S3_REGION: z.string().default('us-east-1'),
    S3_ACCESS_KEY: z.string().optional(),
    S3_SECRET_KEY: z.string().optional(),
    MAX_FILE_MB: z.coerce.number().int().min(1).max(200).default(25),
    CLAMAV_HOST: z.string().optional(),
    CLAMAV_PORT: z.coerce.number().int().default(3310),
    SMTP_URL: z.string().optional(),
    MAIL_FROM: z.string().default('Apex AP <apex-ap@localhost>'),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'silent']).default('info'),
    /** Private addresses that connections set up in the product may reach, such as a mail server next door. */
    ALLOW_PRIVATE_HOSTS: yes,
  })
  .refine((e) => e.FILES_DIR || e.S3_BUCKET, { path: ['FILES_DIR'], message: 'Set FILES_DIR to a folder, or S3_BUCKET to a bucket.' })
  .refine((e) => e.NODE_ENV !== 'production' || e.APP_URL.startsWith('https://'), { path: ['APP_URL'], message: 'Must start with https:// in production.' })
  .refine((e) => e.NODE_ENV !== 'production' || e.SMTP_URL, { path: ['SMTP_URL'], message: 'Needed for invitations and approvals.' });

export type Config = z.output<typeof Env> & { secure: boolean; origin: string };

export function readConfig(env: NodeJS.ProcessEnv = process.env): Config {
  // An empty line in an .env file means "not set".
  const given = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== ''));
  const parsed = Env.safeParse(given);
  if (!parsed.success) {
    // Names and reasons only. The values may be secrets.
    throw new Error(`Some settings are missing or wrong:\n${parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n')}`);
  }
  return { ...parsed.data, secure: parsed.data.APP_URL.startsWith('https://'), origin: new URL(parsed.data.APP_URL).origin };
}
