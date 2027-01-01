// Writes src/core/db-types.ts from the real database, so that a wrong column name is a type error.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const file = path.resolve(import.meta.dirname, '../src/core/db-types.ts');
const bin = path.resolve(import.meta.dirname, '../node_modules/kysely-codegen/dist/cli/bin.js');
execFileSync(process.execPath, [bin, '--dialect', 'postgres', '--url', process.env.DATABASE_OWNER_URL, '--camel-case', '--include-pattern', 'app.*', '--default-schema', 'app', '--date-parser', 'string', '--numeric-parser', 'string', '--out-file', file], { stdio: 'inherit' });
const text = readFileSync(file, 'utf8')
  // Counts and sizes stay far below the limit of a number, and db.ts reads them as numbers.
  .replace('ColumnType<string, bigint | number | string, bigint | number | string>', 'ColumnType<number, bigint | number | string, bigint | number | string>');
writeFileSync(file, text.replace(/\r\n/g, '\n'));
