import vitals from 'eslint-config-next/core-web-vitals';
import typescript from 'eslint-config-next/typescript';
import { nativeRules } from './eslint.native.mjs';

// Signing in and out loads the whole page on purpose, so that nothing of the person before stays in memory.
const config = [{ ignores: ['.next/**', 'next-env.d.ts', 'public/**'] }, ...vitals, ...typescript, ...nativeRules, { rules: { '@next/next/no-location-assign-relative-destination': 'off', '@typescript-eslint/no-unused-vars': ['warn', { varsIgnorePattern: '^_', argsIgnorePattern: '^_' }] } }];

export default config;
