'use client';
import { useState } from 'react';
import { useSession } from '@/lib/session';
import { Page } from '@/parts/page';
import { Tabs } from '@/ui';
import { Erp } from './erp';
import { Keys } from './keys';
import { Mailboxes } from './mailboxes';
import s from './connections.module.css';

export default function Connections() {
  const { can } = useSession();
  const [tab, setTab] = useState('erp');
  return (
    <Page title="Connections" intro="Where invoices come from, and where they go once they are approved.">
      <div className={s.tabs}>
        <Tabs
          label="Connections"
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'erp', label: 'Your ERP', content: <Erp /> },
            { value: 'mail', label: 'Mailboxes', content: <Mailboxes /> },
            ...(can('erp.view', null) ? [{ value: 'keys', label: 'Other systems', content: <Keys /> }] : []),
          ]}
        />
      </div>
    </Page>
  );
}
