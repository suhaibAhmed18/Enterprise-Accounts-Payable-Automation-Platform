// Apex AP has its own controls. This stops the ones of the browser from getting back in.
// The folder src/ui builds ours, so it may use a few raw elements that it restyles completely.

const say = (what, instead) => `${what} looks like the browser, not like Apex AP. Use ${instead} from "@/ui".`;
const element = (name, instead) => ({ selector: `JSXOpeningElement[name.name="${name}"]`, message: say(`<${name}>`, instead) });
const inputType = (type, instead) => ({
  selector: `JSXOpeningElement[name.name="input"] > JSXAttribute[name.name="type"][value.value="${type}"]`,
  message: say(`<input type="${type}">`, instead),
});

const never = [
  element('select', 'Select'),
  element('dialog', 'Dialog'),
  element('progress', 'FileList'),
  element('meter', 'FileList'),
  element('datalist', 'SearchSelect'),
  element('details', 'Tabs or a page of its own'),
  element('iframe', 'Viewer'),
  element('embed', 'Viewer'),
  element('object', 'Viewer'),
  ...['date', 'datetime-local', 'month', 'week', 'time'].map((t) => inputType(t, 'DateField')),
  inputType('range', 'Slider'),
  inputType('checkbox', 'Checkbox'),
  inputType('radio', 'Radios'),
  inputType('number', 'NumberField'),
  inputType('color', 'Segments'),
  inputType('search', 'SearchField'),
  { selector: 'JSXOpeningElement[name.name=/^[a-z]/] > JSXAttribute[name.name="title"]', message: say('A title attribute', 'Tip') },
  {
    selector: 'CallExpression[callee.name=/^(alert|confirm|prompt)$/], CallExpression[callee.object.name="window"][callee.property.name=/^(alert|confirm|prompt)$/]',
    message: say('This pop-up', 'Confirm, Dialog or useMessages'),
  },
];
const onlyInUi = [
  element('button', 'Button or IconButton'),
  element('input', 'TextField, NumberField or another field'),
  element('textarea', 'TextArea'),
  element('option', 'Select'),
];

export const nativeRules = [
  { files: ['src/ui/**/*.tsx'], rules: { 'no-restricted-syntax': ['error', ...never] } },
  { files: ['src/**/*.tsx'], ignores: ['src/ui/**'], rules: { 'no-restricted-syntax': ['error', ...never, ...onlyInUi] } },
];
