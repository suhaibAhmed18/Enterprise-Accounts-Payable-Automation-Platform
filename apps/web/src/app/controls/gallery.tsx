'use client';
import { Check, Copy, Ellipsis, Pencil, Plus, Send, Trash2, UserRound, X } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { refuseFile } from '@/lib/files';
import {
  Button,
  Calendar,
  Checkbox,
  Confirm,
  DateField,
  DateRangeField,
  type Days,
  Dialog,
  DropArea,
  FileList,
  type FileRow,
  IconButton,
  Menu,
  MoneyField,
  MultiSelect,
  NumberField,
  type Option,
  PasswordField,
  Radios,
  RangeSlider,
  Scroll,
  SearchField,
  SearchSelect,
  Segments,
  Select,
  Slider,
  Switch,
  Tabs,
  TextArea,
  TextField,
  Tip,
  useMessages,
  Viewer,
} from '@/ui';
import o from '@/ui/overlays.module.css';
import g from './gallery.module.css';

const PARTS = ['Buttons', 'Text', 'Numbers', 'Dropdowns', 'Choices', 'Sliders', 'Dates', 'Files', 'Dialogs', 'Menus', 'Messages', 'Tabs', 'Scrolling', 'Invoice viewer'];
const slug = (name: string) => name.toLowerCase().replace(' ', '-');

const COMPANIES: Option[] = [
  { value: 'mfg', label: 'Northfield Manufacturing', note: 'Grand Rapids, MI' },
  { value: 'log', label: 'Northfield Logistics', note: 'Holland, MI' },
  { value: 'dis', label: 'Northfield Distribution', note: 'Kalamazoo, MI' },
  { value: 'old', label: 'Northfield Retail', note: 'Closed in 2025', disabled: true },
];
const SUPPLIERS: Option[] = [
  'Bluewater Freight',
  'Cascade Rack & Shelving',
  'Ironwood Machine Repair',
  'Lakeshore Janitorial',
  'Meridian Packaging',
  'Redline Tool Rental',
  'Summit Office Products',
  'Tri-County Electrical',
].map((label) => ({ value: label, label }));
const PEOPLE = [
  { label: 'Finance', options: [{ value: 'priya', label: 'Priya Nair', note: 'Finance controller' }, { value: 'marcus', label: 'Marcus Bell', note: 'AP lead' }] },
  { label: 'Operations', options: [{ value: 'tom', label: 'Tom Reyes', note: 'Plant manager' }, { value: 'kevin', label: 'Kevin Park', note: 'Away until Jan 18', disabled: true }] },
];
const RULE = { endings: ['pdf', 'png', 'jpg', 'tiff'], maxMB: 25 };
const nothing = () => {};

const Part = ({ name, text, children }: { name: string; text: string; children: ReactNode }) => (
  <section className={g.part} id={slug(name)} aria-labelledby={`${slug(name)}-title`}>
    <h2 id={`${slug(name)}-title`}>{name}</h2>
    <p>{text}</p>
    <div className={g.grid}>{children}</div>
  </section>
);
const State = ({ name, wide, children }: { name: string; wide?: boolean; children: ReactNode }) => (
  <div className={wide ? g.wide : undefined}>
    <span className={g.state}>{name}</span>
    {children}
  </div>
);
/** A picture of something that is normally only there while it is open. It cannot be used. */
const Still = ({ name, children }: { name: string; children: ReactNode }) => (
  <div>
    <span className={g.state}>{name}</span>
    <div className={g.still} inert>
      {children}
    </div>
  </div>
);

export function Gallery() {
  return (
    <div className={g.page}>
      <header className={g.rail}>
        <div>
          <p className={g.logo}>
            Apex <span>AP</span>
          </p>
          <nav aria-label="Controls">
            <ul className={g.links}>
              {PARTS.map((p) => (
                <li key={p}>
                  <a href={`#${slug(p)}`}>{p}</a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </header>
      <main className={g.main}>
        <h1>Controls</h1>
        <p className={g.intro}>
          Every screen of Apex AP is made from these. Nothing here is drawn by the browser. All of them work with a mouse, a finger, the keyboard and a screen reader.
        </p>
        <Buttons />
        <Texts />
        <Numbers />
        <Dropdowns />
        <Choices />
        <Sliders />
        <Dates />
        <Files />
        <Dialogs />
        <Menus />
        <MessagesPart />
        <TabsPart />
        <Scrolling />
        <Part name="Invoice viewer" text="PDFs open in our own viewer, not in the one of the browser. The text on the page can be selected, copied and read aloud.">
          <div className={g.wide}>
            <Viewer src="/samples/invoice.pdf" name="Invoice CR-48213" />
          </div>
        </Part>
      </main>
    </div>
  );
}

function Buttons() {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!busy) return;
    const t = setTimeout(() => setBusy(false), 2500);
    return () => clearTimeout(t);
  }, [busy]);
  return (
    <Part name="Buttons" text="Each page and each dialog has one main button. It says what happens.">
      <State name="Main, other, quiet, serious" wide>
        <div className={g.row}>
          <Button look="main">Ask for a corrected invoice</Button>
          <Button>Remind Dana</Button>
          <Button look="quiet">Pass to someone else</Button>
          <Button look="danger">Reject invoice</Button>
        </div>
      </State>
      <State name="With a picture">
        <div className={g.row}>
          <Button look="main" icon={<Plus size={20} />}>
            Add invoice
          </Button>
          <Button icon={<Send size={18} />}>Send</Button>
        </div>
      </State>
      <State name="Only a picture, with its name as a tooltip">
        <div className={g.row}>
          <IconButton label="Edit" icon={<Pencil size={20} />} />
          <IconButton label="Copy" look="quiet" icon={<Copy size={20} />} />
          <IconButton label="Delete" look="danger" icon={<Trash2 size={20} />} />
        </div>
      </State>
      <State name="Working (press it) and not available">
        <div className={g.row}>
          <Button look="main" busy={busy} onClick={() => setBusy(true)}>
            {busy ? 'Sending' : 'Send to Business Central'}
          </Button>
          <Button disabled>Approve</Button>
        </div>
      </State>
    </Part>
  );
}

function Texts() {
  const [name, setName] = useState('Cascade Rack & Shelving');
  const [number, setNumber] = useState('');
  const [reason, setReason] = useState('');
  const [secret, setSecret] = useState('correct horse battery');
  const [search, setSearch] = useState('Meridian');
  return (
    <Part name="Text" text="The label stays above the field. What is wrong appears below it, with a way to fix it.">
      <TextField label="Supplier name" value={name} onChange={setName} />
      <TextField label="Invoice number" value={number} onChange={setNumber} placeholder="CR-48213" hint="Exactly as printed on the invoice." />
      <TextField label="Invoice number" value="CR-48213" onChange={nothing} error="This number was already used by Cascade on December 14." />
      <TextField label="Company" value="Northfield Logistics" onChange={nothing} disabled hint="Cannot change after approval." />
      <PasswordField label="Password" value={secret} onChange={setSecret} autoComplete="off" />
      <SearchField label="Find an invoice" value={search} onChange={setSearch} placeholder="Supplier, number or amount" />
      <TextArea label="Reason" value={reason} onChange={setReason} optional placeholder="Why is the difference fine?" hint="Everyone who can open this invoice sees it." />
      <TextArea label="Reason" value="" onChange={nothing} error="Write a reason. Auditors will ask for it." />
    </Part>
  );
}

function Numbers() {
  const [count, setCount] = useState<number | null>(2);
  const [amount, setAmount] = useState<number | null>(17112.4);
  return (
    <Part name="Numbers" text="Amounts are typed freely and tidy themselves up when you leave the field.">
      <NumberField label="Approvers needed" value={count} onChange={setCount} min={1} max={5} hint="Between 1 and 5." />
      <MoneyField label="Invoice total" value={amount} onChange={setAmount} />
      <MoneyField label="Freight" value={940} onChange={nothing} error="The order allows up to $640.00." />
      <NumberField label="Days until a reminder" value={3} onChange={nothing} disabled />
    </Part>
  );
}

function Dropdowns() {
  const [company, setCompany] = useState<string>('mfg');
  const [person, setPerson] = useState<string | null>(null);
  const [supplier, setSupplier] = useState<string | null>('Cascade Rack & Shelving');
  const [many, setMany] = useState(['Bluewater Freight', 'Meridian Packaging']);
  return (
    <Part name="Dropdowns" text="The solid block on the right means that something opens. Long lists are searched by typing.">
      <Select label="Company" options={COMPANIES} value={company} onChange={setCompany} />
      <Select label="Pass to" options={PEOPLE} value={person} onChange={setPerson} placeholder="Choose a person" />
      <SearchSelect label="Supplier" options={SUPPLIERS} value={supplier} onChange={setSupplier} nothing="No supplier with this name." />
      <MultiSelect label="Suppliers in this report" options={SUPPLIERS} value={many} onChange={setMany} />
      <Select label="Cost center" options={COMPANIES} value={null} onChange={nothing} error="Choose a cost center before you approve." />
      <Select label="Currency" options={[{ value: 'usd', label: 'US dollar' }]} value="usd" onChange={nothing} disabled />
      <Still name="Open: chosen, under the pointer, not available">
        <div className={o.sheet}>
          <div className={o.item} data-selected="">
            <div>
              Northfield Manufacturing<small>Grand Rapids, MI</small>
            </div>
            <Check size={20} strokeWidth={3} />
          </div>
          <div className={o.item} data-highlighted="">
            <div>
              Northfield Logistics<small>Holland, MI</small>
            </div>
          </div>
          <div className={o.item}>
            <div>
              Northfield Distribution<small>Kalamazoo, MI</small>
            </div>
          </div>
          <div className={o.item} data-disabled="">
            <div>
              Northfield Retail<small>Closed in 2025</small>
            </div>
          </div>
        </div>
      </Still>
    </Part>
  );
}

function Choices() {
  const [rows, setRows] = useState([true, false, true]);
  const [read, setRead] = useState(false);
  const [mail, setMail] = useState(true);
  const [local, setLocal] = useState(false);
  const [order, setOrder] = useState<string | null>('all');
  const [show, setShow] = useState('all');
  const all = rows.every(Boolean);
  return (
    <Part name="Choices" text="A switch takes effect at once. A checkbox waits for the button below it.">
      <State name="Checkboxes, with one for all">
        <div className={g.stack}>
          <Checkbox label="All invoices" checked={all} some={!all && rows.some(Boolean)} onChange={(v) => setRows(rows.map(() => v))} />
          {['CR-48213', 'MP-11874', 'TC-90117'].map((n, i) => (
            <Checkbox key={n} label={n} checked={rows[i]} onChange={(v) => setRows(rows.map((r, k) => (k === i ? v : r)))} />
          ))}
        </div>
      </State>
      <State name="With a note, with an error, not available">
        <div className={g.stack}>
          <Checkbox label="Two people must approve" note="Applies to invoices above $5,000.00." checked={read} onChange={setRead} />
          <Checkbox label="I have called the supplier" checked={false} onChange={nothing} invalid />
          <Checkbox label="Post automatically" checked disabled onChange={nothing} />
          <Checkbox label="Skip the order check" checked={false} disabled onChange={nothing} />
        </div>
      </State>
      <State name="Switches">
        <div className={g.stack}>
          <Switch label="Email me when something is stuck" checked={mail} onChange={setMail} />
          <Switch label="Read invoices with cloud AI" note="Off means nothing leaves this server." checked={local} onChange={setLocal} />
          <Switch label="Require a second person" checked disabled onChange={nothing} />
        </div>
      </State>
      <Radios
        label="Approvers decide"
        value={order}
        onChange={setOrder}
        options={[
          { value: 'all', label: 'One after the other', note: 'The next person is asked after the one before.' },
          { value: 'same', label: 'At the same time' },
          { value: 'any', label: 'Whoever is first', disabled: true },
        ]}
      />
      <Radios label="Was this delivered?" value={null} onChange={nothing} error="Choose yes or no." options={[{ value: 'y', label: 'Yes' }, { value: 'n', label: 'No' }]} />
      <State name="One of a few, side by side">
        <Segments label="Show" value={show} onChange={setShow} options={[{ value: 'all', label: 'All 8' }, { value: 'mine', label: 'Yours 2' }, { value: 'late', label: 'Over 2 days 3' }]} />
      </State>
    </Part>
  );
}

function Sliders() {
  const [limit, setLimit] = useState(2);
  const [range, setRange] = useState<[number, number]>([2500, 20000]);
  const percent = { style: 'unit', unit: 'percent', maximumFractionDigits: 1 } as const;
  const dollars = { style: 'currency', currency: 'USD', maximumFractionDigits: 0 } as const;
  return (
    <Part name="Sliders" text="For limits that people try out. The arrow keys move a handle by one step, page up and page down by ten.">
      <Slider label="Allowed price difference" min={0} max={10} step={0.5} format={percent} value={limit} onChange={setLimit} />
      <RangeSlider label="Invoice total" min={0} max={50000} step={500} format={dollars} value={range} onChange={setRange} />
      <Slider label="Allowed tax difference" min={0} max={10} format={percent} value={4} onChange={nothing} disabled />
    </Part>
  );
}

function Dates() {
  const [due, setDue] = useState<string | null>('2027-02-01');
  const [posting, setPosting] = useState<string | null>('2026-12-30');
  const [days, setDays] = useState<Days | null>({ from: '2027-01-04', to: '2027-01-15' });
  const [day, setDay] = useState('2027-01-07');
  return (
    <Part name="Dates" text="Type a date in any common way, or open the calendar. Days that are not possible are crossed out.">
      <div className={g.stack}>
        <DateField label="Due date" value={due} onChange={setDue} hint="Also reads 2/1/27 and 2-1-2027." />
        <DateField label="Posting date" value={posting} onChange={setPosting} earliest="2027-01-01" error={posting && posting < '2027-01-01' ? 'December is closed. Choose Jan 1, 2027 or later.' : undefined} />
        <DateField label="Received" value="2027-01-04" onChange={nothing} disabled />
        <DateRangeField label="Report period" value={days} onChange={setDays} />
      </div>
      <State name="The calendar">
        <Calendar value={day} onChange={setDay} earliest="2027-01-04" />
      </State>
    </Part>
  );
}

function Files() {
  const [files, setFiles] = useState<FileRow[]>([
    { id: 'a', name: 'cascade-48213.pdf', size: 184_000, progress: 100 },
    { id: 'b', name: 'meridian-11874-scan.tiff', size: 5_200_000, progress: 62 },
    { id: 'c', name: 'price-list.xlsx', size: 48_000, progress: 0, error: refuseFile({ name: 'price-list.xlsx', size: 48_000 }, RULE)! },
  ]);
  const count = useRef(0);
  return (
    <Part name="Files" text="Drop invoices anywhere on the block, or press it. This page does not send them anywhere.">
      <DropArea
        label="Drop invoices here, or press to choose"
        {...RULE}
        onFiles={(added) =>
          setFiles((now) => [
            ...now,
            ...added.map((f) => {
              count.current += 1;
              const error = refuseFile(f, RULE) ?? undefined;
              return { id: String(count.current), name: f.name, size: f.size, progress: error ? 0 : 100, error };
            }),
          ])
        }
      />
      <FileList files={files} onRemove={(id) => setFiles(files.filter((f) => f.id !== id))} />
      <DropArea label="Uploads are switched off" {...RULE} onFiles={nothing} disabled />
    </Part>
  );
}

function Dialogs() {
  const { done } = useMessages();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [missing, setMissing] = useState(false);
  return (
    <Part name="Dialogs" text="The color of the top says what kind of trouble it is: yellow for amounts, coral for possible fraud, blue for something that is held up.">
      <State name="Open them">
        <div className={g.row}>
          <Dialog
            trigger={<Button>Accept the difference</Button>}
            title="Accept $1,125.00 more than the order?"
            tone="sun"
            open={open}
            onOpenChange={(next) => {
              setOpen(next);
              setMissing(false);
            }}
            actions={
              <>
                <Button
                  look="main"
                  onClick={() => {
                    if (!reason.trim()) {
                      setMissing(true);
                      return;
                    }
                    setOpen(false);
                    setReason('');
                    done('Difference accepted');
                  }}
                >
                  Accept the difference
                </Button>
                <Button onClick={() => setOpen(false)}>Cancel</Button>
              </>
            }
          >
            <p>The invoice continues to approval. The order keeps its old price.</p>
            <TextArea label="Reason" value={reason} onChange={setReason} error={missing && !reason.trim() ? 'Write a reason. Auditors will ask for it.' : undefined} />
          </Dialog>
          <Confirm
            trigger={<Button look="danger">Refuse the new account</Button>}
            title="Refuse the new bank account?"
            tone="coral"
            danger
            confirm="Refuse the new account"
            cancel="Keep checking"
            onConfirm={() => done('New account refused')}
          >
            <p>Meridian Packaging keeps the account ending 4471. This cannot be undone.</p>
          </Confirm>
        </div>
      </State>
      <Still name="Open">
        <div className={`${o.dialog} ${g.figure}`} style={{ '--tone': 'var(--sky)', boxShadow: '0 0 0 2px var(--ink)' } as React.CSSProperties}>
          <div className={o.dialogHead}>
            <h2>Send it again on January 1?</h2>
            <span className={o.close}>
              <X size={24} />
            </span>
          </div>
          <div className={o.dialogBody}>
            <p>December is closed in Business Central. Nothing was posted yet.</p>
          </div>
          <div className={o.dialogActions}>
            <Button look="main">Send again</Button>
            <Button>Cancel</Button>
          </div>
        </div>
      </Still>
    </Part>
  );
}

function Menus() {
  const { done } = useMessages();
  return (
    <Part name="Menus" text="For actions that are used less often, and for short explanations.">
      <State name="Open it">
        <Menu
          trigger={<Button icon={<Ellipsis size={20} />}>More</Button>}
          entries={[
            { label: 'Pass to someone else', icon: <UserRound size={20} />, onSelect: () => done('Passed on') },
            { label: 'Copy the link', icon: <Copy size={20} />, onSelect: () => done('Link copied') },
            { label: 'Edit the lines', icon: <Pencil size={20} />, onSelect: nothing, disabled: true },
            { label: 'Delete the invoice', icon: <Trash2 size={20} />, onSelect: () => done('Invoice deleted'), grave: true },
          ]}
        />
      </State>
      <Still name="Open">
        <div className={o.sheet}>
          <div className={o.menuItem} data-highlighted="">
            <UserRound size={20} /> Pass to someone else
          </div>
          <div className={o.menuItem}>
            <Copy size={20} /> Copy the link
          </div>
          <div className={o.menuItem} data-disabled="">
            <Pencil size={20} /> Edit the lines
          </div>
          <div className={o.rule} />
          <div className={`${o.menuItem} ${o.grave}`}>
            <Trash2 size={20} /> Delete the invoice
          </div>
        </div>
      </Still>
      <State name="Tooltip, on hover and on focus">
        <Tip text="Invoices above this amount need a director.">
          <Button look="quiet">$5,000.00</Button>
        </Tip>
      </State>
    </Part>
  );
}

function MessagesPart() {
  const { done, failed } = useMessages();
  return (
    <Part name="Messages" text="They appear in the lower right corner. Good news leaves by itself, a problem stays until it is closed.">
      <State name="Try them">
        <div className={g.row}>
          <Button onClick={() => done('Sent to Laura Simmons', { text: 'She has until January 12.', undo: () => done('Taken back from Laura') })}>It worked</Button>
          <Button onClick={() => failed('Business Central did not answer', 'The invoice is saved. It will be sent again in 5 minutes.')}>It failed</Button>
        </div>
      </State>
    </Part>
  );
}

function TabsPart() {
  const [tab, setTab] = useState('open');
  return (
    <Part name="Tabs" text="For parts of one page that are looked at one at a time.">
      <div className={g.wide}>
        <Tabs
          label="Invoice"
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'open', label: 'What is wrong', content: <p>The order says $42.00 per beam, the invoice says $46.50.</p> },
            { value: 'history', label: 'History', count: 4, content: <p>Arrived by email on January 4, 9:12 am.</p> },
            { value: 'files', label: 'Files', count: 1, content: <p>cascade-48213.pdf</p> },
            { value: 'erp', label: 'Business Central', disabled: true, content: null },
          ]}
        />
      </div>
    </Part>
  );
}

function Scrolling() {
  return (
    <Part name="Scrolling" text="Panels and pages have our scrollbar. The page you are looking at has it too.">
      <Scroll label="Recent invoices" height={240}>
        <ul className={g.scrolled}>
          {SUPPLIERS.concat(SUPPLIERS).map((s, i) => (
            <li key={`${s.value} ${i}`}>
              <span>{s.label}</span>
              <span>{1000 + i * 37}</span>
            </li>
          ))}
        </ul>
      </Scroll>
    </Part>
  );
}
