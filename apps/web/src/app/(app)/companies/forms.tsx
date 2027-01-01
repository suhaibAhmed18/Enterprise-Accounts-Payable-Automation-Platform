'use client';
import { showMoney } from '@apex/shared';
import { useRouter } from 'next/navigation';
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { useSave } from '@/lib/save';
import { withChosen, useColleagues } from '@/parts/colleagues';
import { Button, Dialog, MoneyField, SearchSelect, Select, Slider, TextField } from '@/ui';
import s from './companies.module.css';
import { type Branch, type Company, type Department, readRate } from './org';
import { STATES } from './states';

const PERCENT: Intl.NumberFormatOptions = { style: 'unit', unit: 'percent' };
const CURRENCIES = [
  { value: 'USD', label: 'US dollar' },
  { value: 'CAD', label: 'Canadian dollar' },
  { value: 'MXN', label: 'Mexican peso' },
  { value: 'EUR', label: 'Euro' },
  { value: 'GBP', label: 'British pound' },
];

interface FormProps {
  title: string;
  save: string;
  busy: boolean;
  /** What the server found wrong, by field. */
  fields: Record<string, string>;
  onSave: () => void;
  onClose: () => void;
  children: ReactNode;
}

function Form({ title, save, busy, fields, onSave, onClose, children }: FormProps) {
  const form = useRef<HTMLFormElement>(null);
  // The button stands at the end of a long form, and what is wrong may be far above it.
  useEffect(() => {
    if (Object.keys(fields).length) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [fields]);
  return (
    <Dialog
      open
      onOpenChange={(next) => !next && onClose()}
      title={title}
      actions={
        <>
          <Button look="main" type="submit" form="org" busy={busy}>{save}</Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <form
        id="org"
        ref={form}
        noValidate
        className="stack"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          onSave();
        }}
      >
        {children}
      </form>
    </Dialog>
  );
}

export function CompanyForm({ company, onClose }: { company?: Company; onClose: () => void }) {
  const router = useRouter();
  const [name, setName] = useState(company?.name ?? '');
  const [legalName, setLegalName] = useState(company?.legalName ?? '');
  const [code, setCode] = useState(company?.code ?? '');
  const [currency, setCurrency] = useState(company?.currency ?? 'USD');
  const [street, setStreet] = useState(company?.street ?? '');
  const [city, setCity] = useState(company?.city ?? '');
  const [state, setState] = useState(company?.state ?? null);
  const [zip, setZip] = useState(company?.zip ?? '');
  const [taxRate, setTaxRate] = useState(company?.taxRate ? String(Number(company.taxRate)) : '');
  const [tolerance, setTolerance] = useState(Number(company?.priceTolerance ?? 2));
  const [orderAbove, setOrderAbove] = useState<number | null>(company?.orderNeededAbove ? Number(company.orderNeededAbove) : null);
  // A company that came in with more than 10 percent keeps it until somebody moves the handle.
  const [most] = useState(Math.max(10, Math.ceil(tolerance)));

  const { save, busy, fields } = useSave(
    () => {
      const body = {
        name, legalName, code, currency, street, city, state,
        zip: zip.trim() || null,
        taxRate: readRate(taxRate),
        priceTolerance: String(tolerance),
        orderNeededAbove: orderAbove === null ? null : orderAbove.toFixed(2),
        active: company?.active ?? true,
        version: company?.version,
      };
      return company ? api.put(`companies/${company.id}`, body) : api.post('companies', body);
    },
    {
      done: company ? `${name} saved` : `${name} added`,
      refresh: ['org'],
      then: () => {
        // The session knows the names of the companies, for the lists on other pages.
        router.refresh();
        onClose();
      },
    },
  );
  return (
    <Form title={company ? `Edit ${company.name}` : 'Add a company'} save={company ? 'Save' : 'Add company'} busy={busy} fields={fields} onSave={() => void save()} onClose={onClose}>
      <TextField label="Name" value={name} onChange={setName} error={fields.name} autoComplete="off" />
      <TextField label="Legal name" optional value={legalName} onChange={setLegalName} error={fields.legalName} autoComplete="off" hint="The full name on contracts and invoices, if it is different." />
      <div className={s.pair}>
        <TextField label="Code" value={code} onChange={setCode} error={fields.code} autoComplete="off" hint="A short name for lists, such as MFG." />
        <Select label="Currency" value={currency} onChange={setCurrency} error={fields.currency} options={CURRENCIES.some((c) => c.value === currency) ? CURRENCIES : [...CURRENCIES, { value: currency, label: currency }]} />
      </div>
      <TextField label="Street" optional value={street} onChange={setStreet} error={fields.street} autoComplete="off" />
      <div className={s.pair}>
        <TextField label="City" optional value={city} onChange={setCity} error={fields.city} autoComplete="off" />
        <TextField label="ZIP code" optional value={zip} onChange={setZip} error={fields.zip} inputMode="numeric" autoComplete="off" />
      </div>
      <SearchSelect label="State" optional value={state} onChange={setState} error={fields.state} options={STATES} nothing="No state with this name." />
      <h3 className={s.part}>Checks on every invoice</h3>
      <TextField
        label="Sales tax rate in percent"
        optional
        value={taxRate}
        onChange={setTaxRate}
        error={fields.taxRate}
        inputMode="decimal"
        autoComplete="off"
        hint="State and local tax together, for the place where goods arrive. The tax on an invoice is compared with it. A branch can have its own rate."
      />
      <div className={s.slider}>
        <Slider label="Allowed price difference" min={0} max={most} step={0.5} format={PERCENT} value={tolerance} onChange={setTolerance} />
        <p>
          How much a price may be above the order before somebody has to look at it.{' '}
          {tolerance === 0 ? 'At 0%, every higher price is stopped.' : `At ${tolerance}%, something ordered for $100.00 may cost up to ${showMoney(100 + tolerance)}.`}
        </p>
      </div>
      <MoneyField label="Order number needed above" optional value={orderAbove} onChange={setOrderAbove} error={fields.orderNeededAbove} hint="A larger invoice without an order number is stopped. Enter 0 to need one on every invoice. Empty means never." />
    </Form>
  );
}

export function BranchForm({ company, branch, onClose }: { company: Company; branch?: Branch; onClose: () => void }) {
  const [name, setName] = useState(branch?.name ?? '');
  const [city, setCity] = useState(branch?.city ?? '');
  const [state, setState] = useState(branch ? branch.state : company.state);
  const [taxRate, setTaxRate] = useState(branch?.taxRate ? String(Number(branch.taxRate)) : '');
  const { save, busy, fields } = useSave(
    () => {
      const body = { companyId: company.id, name, city, state, taxRate: readRate(taxRate), active: branch?.active ?? true, version: branch?.version };
      return branch ? api.put(`branches/${branch.id}`, body) : api.post('branches', body);
    },
    { done: branch ? `${name} saved` : `${name} added to ${company.name}`, then: onClose, refresh: ['org'] },
  );
  return (
    <Form title={branch ? `Edit ${branch.name}` : `Add a branch to ${company.name}`} save={branch ? 'Save' : 'Add branch'} busy={busy} fields={fields} onSave={() => void save()} onClose={onClose}>
      <TextField label="Name" value={name} onChange={setName} error={fields.name} autoComplete="off" hint="A plant, a warehouse or an office where goods arrive." />
      <TextField label="City" optional value={city} onChange={setCity} error={fields.city} autoComplete="off" />
      <SearchSelect label="State" optional value={state} onChange={setState} error={fields.state} options={STATES} nothing="No state with this name." />
      <TextField
        label="Sales tax rate in percent"
        optional
        value={taxRate}
        onChange={setTaxRate}
        error={fields.taxRate}
        inputMode="decimal"
        autoComplete="off"
        hint={`Counts for goods that arrive here. Empty means the rate of the company${company.taxRate ? `, ${Number(company.taxRate)}%` : ''}.`}
      />
    </Form>
  );
}

export function DepartmentForm({ company, branches, department, onClose }: { company: Company; branches: Branch[]; department?: Department; onClose: () => void }) {
  const NONE = 'none';
  const [name, setName] = useState(department?.name ?? '');
  const [code, setCode] = useState(department?.code ?? '');
  const [branchId, setBranchId] = useState(department?.branchId ?? null);
  const [managerId, setManagerId] = useState(department?.managerId ?? null);
  const colleagues = useColleagues(company.id);
  const { save, busy, fields } = useSave(
    () => {
      const body = { companyId: company.id, branchId, name, code, managerId, active: department?.active ?? true, version: department?.version };
      return department ? api.put(`departments/${department.id}`, body) : api.post('departments', body);
    },
    { done: department ? `${name} saved` : `${name} added to ${company.name}`, then: onClose, refresh: ['org'] },
  );
  const usable = branches.filter((b) => b.active || b.id === department?.branchId);
  return (
    <Form title={department ? `Edit ${department.name}` : `Add a department to ${company.name}`} save={department ? 'Save' : 'Add department'} busy={busy} fields={fields} onSave={() => void save()} onClose={onClose}>
      <TextField label="Name" value={name} onChange={setName} error={fields.name} autoComplete="off" />
      <TextField label="Code" optional value={code} onChange={setCode} error={fields.code} autoComplete="off" hint="Its number or short name in your accounting system." />
      {usable.length > 0 && (
        <Select label="Branch" optional value={branchId ?? NONE} onChange={(v) => setBranchId(v === NONE ? null : v)} error={fields.branchId} options={[{ value: NONE, label: 'The whole company' }, ...usable.map((b) => ({ value: b.id, label: b.name }))]} />
      )}
      <SearchSelect
        label="Manager"
        optional
        value={managerId}
        onChange={setManagerId}
        error={fields.managerId}
        options={withChosen(colleagues.data, department?.managerId, department?.managerName)}
        nothing={colleagues.isPending ? 'Loading people' : 'Nobody with this name works in this company.'}
        hint="Who answers for what this department spends."
      />
    </Form>
  );
}
