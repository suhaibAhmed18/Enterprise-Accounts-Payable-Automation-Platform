'use client';
import type { Rule } from '@apex/shared';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useSave } from '@/lib/save';
import { useSession } from '@/lib/session';
import { useTime } from '@/lib/time';
import list from '@/parts/list.module.css';
import { Empty, Failed, Loading, Page, Section } from '@/parts/page';
import { Button, Confirm, Dialog } from '@/ui';
import { RuleEditor } from './editor';
import { GroupForm } from './group';
import { RuleList } from './rule-list';
import s from './rules.module.css';
import { type Group, type Overview, useRuleChoices, type Version } from './words';

export default function Rules() {
  const { me, can } = useSession();
  const sayTime = useTime();
  const rules = useQuery({ queryKey: ['rules'], queryFn: () => api.get<Overview>('rules') });
  const choices = useRuleChoices();
  const [editing, setEditing] = useState(false);
  const [group, setGroup] = useState<Group | 'new' | null>(null);
  const [old, setOld] = useState<string | null>(null);
  const publish = useSave((id: string) => api.post(`rules/${id}/publish`), { done: 'These rules count from now on' });
  const drop = useSave(() => api.delete('rules/draft'), { done: 'Draft deleted', refresh: ['rules'] });
  const o = rules.data;
  const c = choices.data;
  // Rules count for all companies, so changing them takes somebody who looks after all of them.
  const may = can('rules.edit', null);
  if (rules.isError || choices.isError) return <Page title="Approval rules"><Failed error={rules.error ?? choices.error} again={() => { void rules.refetch(); void choices.refetch(); }} /></Page>;
  if (!o || !c) return <Page title="Approval rules"><Loading what="the rules" /></Page>;
  const draft = o.draft;
  if (editing) return <RuleEditor choices={c} start={draft?.rules ?? o.live?.rules ?? FIRST} note={draft?.note ?? null} version={draft?.version ?? o.live?.version ?? 0} onClose={() => setEditing(false)} />;
  const serious = draft?.trouble.some((t) => t.serious);
  const mine = draft?.createdById === me.id;
  return (
    <Page title="Approval rules" intro="Who decides about which invoice. The first rule that fits counts." actions={may && !draft && <Button look="main" onClick={() => setEditing(true)}>{o.live ? 'Change the rules' : 'Write the first rules'}</Button>}>
      {draft && (
        <section className={`${s.draft} lit`} aria-labelledby="draft">
          <h2 id="draft">{draft.createdBy ?? 'Somebody'} wrote new rules</h2>
          <p>{sayTime(draft.createdAt)}. {draft.note} They do not count yet. {mine ? 'Another finance controller has to read and publish them.' : may ? 'Read them, and publish them if they are right.' : 'A finance controller has to publish them.'}</p>
          <RuleList rules={draft.rules} choices={c} trouble={draft.trouble} />
          {may && (
            <div className="row">
              <Confirm trigger={<Button look="main" busy={publish.busy} disabled={serious}>Publish these rules</Button>} title="Publish these rules?" confirm="Publish these rules" onConfirm={() => void publish.save(draft.id)}>
                <p>They count for every invoice that is sent for approval from now on. Approvals that are under way keep the old rules.</p>
              </Confirm>
              <Button onClick={() => setEditing(true)}>Change them</Button>
              <Confirm danger trigger={<Button busy={drop.busy}>Delete the draft</Button>} title="Delete the draft?" hold confirm="Hold to delete" onConfirm={() => void drop.save()}><p>The rules that count now stay as they are.</p></Confirm>
            </div>
          )}
        </section>
      )}
      {o.live ? (
        <>
          <RuleList top={!draft} rules={o.live.rules} choices={c} />
          <p className={s.since}>Version {o.live.version}, written by {o.live.createdBy ?? 'somebody who left'}, published {o.live.publishedAt && sayTime(o.live.publishedAt)} by {o.live.publishedBy ?? 'somebody who left'}.{o.live.note && ` ${o.live.note}`}</p>
        </>
      ) : !draft && <Empty title="No rules yet">{may ? 'Without rules, every invoice stops after the checks, because nobody is asked to approve it. One rule for everything is enough to start.' : 'Without rules, every invoice stops after the checks. A finance controller of all companies can write them.'}</Empty>}

      <Section title="Groups of approvers" aside={may && <Button icon={<Plus size={18} />} onClick={() => setGroup('new')}>Add a group</Button>}>
        {o.groups.length ? (
          <ul className={`${list.entries} ${s.groups}`}>
            {o.groups.map((g) => <li key={g.id}><div><b>{g.name}</b><span>{g.members.map((m) => `${m.name}${m.active ? '' : ' (left)'}`).join(', ') || 'Nobody'}</span></div>{may && <Button look="quiet" aria-label={`Change ${g.name}`} onClick={() => setGroup(g)}>Change</Button>}</li>)}
          </ul>
        ) : <p className={s.since}>None. A group helps when several people can decide the same things, such as your directors.</p>}
      </Section>
      {o.old.length > 0 && (
        <Section title="Earlier rules">
          <ul className={`${list.entries} ${s.groups}`}>
            {o.old.map((v) => <li key={v.id}><div><b>Version {v.version}</b><span>Written by {v.createdBy ?? 'somebody who left'}, published {v.publishedAt && sayTime(v.publishedAt, 'day')} by {v.publishedBy ?? 'somebody who left'}. {v.note}</span></div><Button look="quiet" aria-label={`Read version ${v.version}`} onClick={() => setOld(v.id)}>Read</Button></li>)}
          </ul>
        </Section>
      )}
      {group && <GroupForm group={group === 'new' ? undefined : group} choices={c} onClose={() => setGroup(null)} />}
      {old && <Old id={old} choices={c} onClose={() => setOld(null)} />}
    </Page>
  );
}
const FIRST: Rule[] = [{ id: 'all', name: 'Everything', when: [], steps: [] }];

function Old({ id, choices, onClose }: { id: string; choices: NonNullable<ReturnType<typeof useRuleChoices>['data']>; onClose: () => void }) {
  const version = useQuery({ queryKey: ['rules', id], queryFn: () => api.get<Version>(`rules/${id}`) });
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()} title={version.data ? `Version ${version.data.version}` : 'Earlier rules'} actions={<Button look="main" onClick={onClose}>Close</Button>}>
      {version.data ? <RuleList rules={version.data.rules} choices={choices} /> : version.isError ? <Failed error={version.error} /> : <Loading what="the rules" />}
    </Dialog>
  );
}
