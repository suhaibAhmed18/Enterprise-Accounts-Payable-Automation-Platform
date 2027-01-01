'use client';
import { type Condition, type Rule, showMoney, type Step, troubleIn } from '@apex/shared';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { api } from '@/lib/api';
import { useDraft } from '@/lib/draft';
import { useSave } from '@/lib/save';
import { DraftNote } from '@/parts/draft-note';
import { FormDialog } from '@/parts/form';
import { useSuppliers } from '@/parts/suppliers';
import { Page } from '@/parts/page';
import { Button, IconButton, MoneyField, MultiSelect, Segments, Select, TextArea, TextField, useMessages } from '@/ui';
import { RuleList } from './rule-list';
import s from './rules.module.css';
import { approverOptions, type Choices, FIELDS, fromKey, keyOf, listOf, many, optionsOf, type Trouble } from './words';

interface Tried { invoices: number; without: number; perRule: { ruleId: string; invoices: number }[]; changed: { id: string; number: string; supplierName: string; amount: string; currency: string; before: string | null; after: string | null }[]; trouble: Trouble[] }
let made = 0;
const newId = () => { made += 1; return `r${Date.now().toString(36)}${made}`; };

/** Changes stay on this page until they are saved as a draft. Somebody else publishes them. */
export function RuleEditor({ choices: given, start, note: firstNote, version, onClose }: { choices: Choices; start: Rule[]; note: string | null; version: number; onClose: () => void }) {
  const draft = useDraft(`rules ${version}`, () => ({ rules: start, note: firstNote ?? '' }));
  const { rules, note } = draft.value;
  const setRules = (next: Rule[] | ((now: Rule[]) => Rule[])) => draft.set((now) => ({ ...now, rules: typeof next === 'function' ? next(now.rules) : next }));
  const setNote = (text: string) => draft.set((now) => ({ ...now, note: text }));
  const [editing, setEditing] = useState<{ rule: Rule; at: number | null } | null>(null);
  const messages = useMessages();
  // Suppliers are looked up while somebody types, so the names of new ones are remembered here.
  const [found, setFound] = useState<{ id: string; name: string }[]>([]);
  const choices = { ...given, suppliers: [...given.suppliers, ...found] };
  const [tried, setTried] = useState<{ rules: Rule[]; result: Tried } | null>(null);
  const tryOut = useSave(() => api.post<Tried>('rules/try', { rules }), { then: (result) => setTried({ rules, result }), refresh: [] });
  const save = useSave(() => api.put('rules/draft', { rules, note, version }), { done: 'Draft saved. Another finance controller publishes it', then: () => { draft.drop(); onClose(); }, refresh: ['rules'] });
  const complete = rules.length > 0 && rules.every((r) => r.steps.length > 0);
  const trouble = troubleIn(rules);
  const move = (from: number, to: number) => setRules((now) => { const next = [...now]; const [r] = next.splice(from, 1); next.splice(to, 0, r!); return next; });
  const result = tried?.rules === rules ? tried.result : null;
  return (
    <Page title="Change the rules" intro="From top to bottom, the first rule that fits an invoice counts. The last one has to fit everything that is left.">
      <DraftNote back={draft.back} again={draft.again} />
      <RuleList
        top
        onMove={move}
        rules={rules}
        choices={choices}
        trouble={result?.trouble ?? trouble}
        counts={result ? new Map(result.perRule.map((x) => [x.ruleId, x.invoices])) : undefined}
        actions={(r, i) => (
          <>
            <IconButton look="quiet" label={`Move "${r.name}" up`} icon={<ArrowUp size={20} />} disabled={i === 0} onClick={() => move(i, i - 1)} />
            <IconButton look="quiet" label={`Move "${r.name}" down`} icon={<ArrowDown size={20} />} disabled={i === rules.length - 1} onClick={() => move(i, i + 1)} />
            <Button aria-label={`Change "${r.name}"`} onClick={() => setEditing({ rule: r, at: i })}>Change</Button>
            <IconButton look="quiet" label={`Delete "${r.name}"`} icon={<Trash2 size={20} />} disabled={rules.length === 1} onClick={() => { setRules(rules.filter((_, n) => n !== i)); messages.done(`"${r.name}" deleted`, { undo: () => setRules((now) => [...now.slice(0, i), r, ...now.slice(i)]) }); }} />
          </>
        )}
      />
      <div className={s.add}><Button icon={<Plus size={18} />} onClick={() => setEditing({ rule: { id: newId(), name: '', when: [{ field: 'amount', is: 'above', value: '5000' }], steps: [] }, at: null })}>Add a rule</Button></div>

      <section className={`${s.try} lit`} aria-labelledby="try">
        <h2 id="try">Try it out</h2>
        <p>Plays these rules against the invoices of the last 90 days. Nothing is changed by it.</p>
        <div><Button busy={tryOut.busy} disabled={!complete} onClick={() => void tryOut.save()}>Try the rules</Button></div>
        {result && (
          <div role="status">
            <p><b>{result.invoices === 0 ? 'There are no invoices to try it with yet.' : `${result.invoices} ${result.invoices === 1 ? 'invoice' : 'invoices'} tried. ${result.without ? `${result.without} of them fit no rule.` : 'Every one of them fits a rule.'}`}</b> {result.invoices > 0 && (result.changed.length ? 'These would go to somebody else than today:' : 'All of them would go to the same people as today.')}</p>
            {result.changed.length > 0 && <ul className={s.changed}>{result.changed.slice(0, 12).map((x) => <li key={x.id}><b>{x.supplierName} {x.number}</b>, {showMoney(x.amount, x.currency)}: {x.before ?? 'no rule'} until now, then {x.after ?? 'no rule'}</li>)}{result.changed.length > 12 && <li>and {result.changed.length - 12} more</li>}</ul>}
          </div>
        )}
      </section>
      <div className={s.save}>
        <TextArea label="What you changed" optional value={note} onChange={setNote} hint="Helps the person who publishes it, and the auditor later." />
        <div className="row">
          <Button look="main" busy={save.busy} disabled={!complete || trouble.some((t) => t.serious)} onClick={() => void save.save()}>Save as a draft</Button>
          <Button onClick={() => { draft.drop(); onClose(); }}>Cancel</Button>
        </div>
      </div>
      {editing && <RuleForm rule={editing.rule} isNew={editing.at === null} choices={choices} onClose={() => setEditing(null)} onSave={(rule, names) => {
        setFound((now) => [...now, ...names]);
        // A new rule goes above the last one, which takes everything that is left.
        setRules(editing.at === null ? [...rules.slice(0, -1), rule, ...rules.slice(-1)] : rules.map((r, i) => (i === editing.at ? rule : r)));
        setEditing(null);
      }} />}
    </Page>
  );
}

const fresh = (field: Condition['field']): Condition => (field === 'amount' ? { field, is: 'above', value: '5000' } : field === 'order' ? { field, is: 'missing' } : field === 'accepted' ? { field, is: 'yes' } : { field, is: 'oneOf', values: [] });

function RuleForm({ rule, isNew, choices, onSave, onClose }: { rule: Rule; isNew: boolean; choices: Choices; onSave: (rule: Rule, suppliers: { id: string; name: string }[]) => void; onClose: () => void }) {
  const count = useRef(rule.when.length + rule.steps.length + 1);
  const key = () => { count.current += 1; return count.current; };
  const [name, setName] = useState(rule.name);
  const [when, setWhen] = useState(rule.when.map((c, i) => ({ c, key: i })));
  const [steps, setSteps] = useState<{ x: Step; key: number }[]>(rule.steps.length ? rule.steps.map((x, i) => ({ x, key: i })) : [{ x: { name: 'Approval', approvers: [], need: 'one' }, key: 0 }]);
  const [checked, setChecked] = useState(false);
  const suppliers = useSuppliers();
  const wrongCondition = (c: Condition) => ('values' in c && !c.values.length ? 'Choose at least one.' : undefined);
  const fields: Record<string, string> = {};
  if (!name.trim()) fields.name = 'Enter a name for this rule.';
  for (const { c, key: k } of when) { const w = wrongCondition(c); if (w) fields[`when ${k}`] = w; }
  for (const { x, key: k } of steps) { if (!x.name.trim()) fields[`name ${k}`] = 'Enter a name for this step.'; if (!x.approvers.length) fields[`who ${k}`] = 'Choose who approves here.'; }
  const shown = checked ? fields : {};
  const setCondition = (k: number, c: Condition) => setWhen((now) => now.map((w) => (w.key === k ? { ...w, c } : w)));
  const setStep = (k: number, to: Partial<Step>) => setSteps((now) => now.map((w) => (w.key === k ? { ...w, x: { ...w.x, ...to } } : w)));
  const send = () => { setChecked(true); if (!Object.keys(fields).length) onSave({ id: rule.id, name: name.trim(), when: when.map((w) => w.c), steps: steps.map(({ x }) => ({ ...x, name: x.name.trim() })) }, when.flatMap(({ c }) => (c.field === 'supplier' ? c.values.flatMap((id) => { const n = suppliers.nameOf(id); return n ? [{ id, name: n }] : []; }) : []))); };
  return (
    <FormDialog title={isNew ? 'Add a rule' : `Change "${rule.name}"`} main="Done" busy={false} fields={shown} onSend={send} onClose={onClose}>
      <TextField label="Name" value={name} onChange={setName} error={shown.name} autoComplete="off" hint="Like Above $20,000, or Freight." />
      <h3>Which invoices</h3>
      {when.length === 0 && <p>Every invoice that no rule above fits.</p>}
      <ul className={s.parts}>
        {when.map(({ c, key: k }, i) => (
          <li key={k}>
            <div className={s.what}>
              <Select label={i === 0 ? 'When' : 'And'} value={c.field} onChange={(f) => setCondition(k, fresh(f as Condition['field']))} options={FIELDS} />
              {c.field === 'amount' && <Select label="Is" value={c.is} onChange={(is) => setCondition(k, { ...c, is: is as 'above' })} options={[{ value: 'above', label: 'above' }, { value: 'upTo', label: 'this much or less' }]} />}
              {c.field === 'order' && <Select label="Is" value={c.is} onChange={(is) => setCondition(k, { ...c, is: is as 'there' })} options={[{ value: 'missing', label: 'missing' }, { value: 'there', label: 'there' }]} />}
              {c.field === 'accepted' && <Select label="Is" value={c.is} onChange={(is) => setCondition(k, { ...c, is: is as 'yes' })} options={[{ value: 'yes', label: 'there' }, { value: 'no', label: 'not there' }]} />}
              {'values' in c && <Select label="Is" value={c.is} onChange={(is) => setCondition(k, { ...c, is: is as 'oneOf' })} options={[{ value: 'oneOf', label: 'one of' }, { value: 'noneOf', label: 'none of' }]} />}
              <IconButton look="quiet" label={`Remove condition ${i + 1}`} icon={<Trash2 size={20} />} onClick={() => setWhen(when.filter((w) => w.key !== k))} />
            </div>
            {c.field === 'amount' && <MoneyField label="Amount" value={Number(c.value)} onChange={(v) => setCondition(k, { ...c, value: (v ?? 0).toFixed(2) })} />}
            {'values' in c && <MultiSelect label={listOf(c.field).name} value={c.values} onChange={(values) => setCondition(k, { ...c, values })} error={shown[`when ${k}`]} {...(c.field === 'supplier' ? { options: suppliers.options, onSearch: suppliers.onSearch, nothing: suppliers.nothing, known: optionsOf(choices, 'supplier') } : { options: optionsOf(choices, c.field), nothing: listOf(c.field).none })} />}
          </li>
        ))}
      </ul>
      <div><Button icon={<Plus size={18} />} onClick={() => setWhen([...when, { c: fresh(when.some((w) => w.c.field === 'amount') ? 'company' : 'amount'), key: key() }])}>Add a condition</Button></div>

      <h3>Who decides</h3>
      <ol className={s.parts}>
        {steps.map(({ x, key: k }, i) => (
          <li key={k}>
            <div className={s.stepHead}>
              <TextField label={steps.length > 1 ? `Step ${i + 1}` : 'Step'} value={x.name} onChange={(n) => setStep(k, { name: n })} error={shown[`name ${k}`]} autoComplete="off" />
              {steps.length > 1 && <IconButton look="quiet" label={`Remove step ${i + 1}`} icon={<Trash2 size={20} />} onClick={() => setSteps(steps.filter((w) => w.key !== k))} />}
            </div>
            <MultiSelect label="Approvers" value={x.approvers.map(keyOf)} onChange={(v) => setStep(k, { approvers: v.map(fromKey) })} error={shown[`who ${k}`]} options={approverOptions(choices)} nothing="Nobody with this name may approve." />
            {many(x, choices) && <Segments label="Who has to agree" value={x.need} onChange={(need) => setStep(k, { need: need as 'one' })} options={[{ value: 'one', label: 'Whoever is first' }, { value: 'all', label: 'All of them' }]} />}
          </li>
        ))}
      </ol>
      <div><Button icon={<Plus size={18} />} onClick={() => setSteps([...steps, { x: { name: '', approvers: [], need: 'one' }, key: key() }])}>Add a step after it</Button></div>
    </FormDialog>
  );
}
