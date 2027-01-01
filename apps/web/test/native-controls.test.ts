import { ESLint } from 'eslint';
import { expect, it } from 'vitest';
import { nativeRules } from '../eslint.native.mjs';

const eslint = new ESLint({
  overrideConfigFile: true,
  overrideConfig: nativeRules.map((rule) => ({ ...rule, languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } } })) as never,
});
const problems = async (code: string, filePath: string) => (await eslint.lintText(code, { filePath }))[0].messages.length;

const natives = [
  '<select />',
  '<option />',
  '<button />',
  '<textarea />',
  '<input />',
  '<input type="date" />',
  '<input type="range" />',
  '<input type="checkbox" />',
  '<dialog />',
  '<progress />',
  '<details />',
  '<iframe />',
  '<p title="More" />',
];

it.each(natives)('refuses %s on a page', async (jsx) => expect(await problems(`export default ${jsx};`, 'src/app/page.tsx')).toBeGreaterThan(0));
it.each(['alert("Saved")', 'window.confirm("Sure?")'])('refuses %s', async (code) => expect(await problems(code, 'src/app/page.tsx')).toBe(1));
it.each(['<select />', '<input type="date" />', '<input type="checkbox" />', '<p title="More" />'])('refuses %s even inside our own controls', async (jsx) =>
  expect(await problems(`export default ${jsx};`, 'src/ui/x.tsx')).toBe(1),
);
it('lets our own controls and their titles through', async () =>
  expect(await problems('export default <Dialog title="Accept"><Select /><Button>Save</Button></Dialog>;', 'src/app/page.tsx')).toBe(0));
