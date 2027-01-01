import vitals from 'eslint-config-next/core-web-vitals';
import typescript from 'eslint-config-next/typescript';
import { nativeRules } from './eslint.native.mjs';

const config = [{ ignores: ['.next/**', 'next-env.d.ts', 'public/**'] }, ...vitals, ...typescript, ...nativeRules];

export default config;
