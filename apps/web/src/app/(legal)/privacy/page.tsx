import { filledIn, VENDOR } from '@apex/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { whoReads } from '@/lib/server';
import { Pairs, Text } from '../text';

export const metadata: Metadata = { title: 'Privacy' };

export default async function Privacy() {
  const me = await whoReads();
  const ask = me?.privacyContact ? (
    <>
      Write to <a href={`mailto:${me.privacyContact}`}>{me.privacyContact}</a>.
    </>
  ) : me ? (
    'Your organization has not entered an address for these questions yet. Ask your administrator.'
  ) : (
    <>
      People who work here find the address for these questions on this page after they <Link href="/sign-in">sign in</Link>. If you are a supplier, ask the company that you send your invoices to.
    </>
  );
  const [maker, where] = [filledIn(VENDOR.name), filledIn(VENDOR.address)];
  return (
    <Text
      title="Privacy"
      intro="Which details about people are kept in Apex AP, what for, and whom to ask about them."
      changed="January 2, 2027"
      short={[
        'The organization that runs this installation decides what happens with the data in it. The company that made the software does not receive any of it from the program.',
        'The data is used to check, approve and book invoices of suppliers, and to show later who did what.',
        'There is no advertising, no tracking and no analytics service in Apex AP.',
        <>Questions about your data? {ask}</>,
      ]}
      parts={[
        {
          id: 'who',
          title: 'Who is responsible',
          text: (
            <>
              <p>The organization that runs this installation is responsible for the data in it. It decides who works with Apex AP, what is entered, which other systems are connected, and how long everything is kept. It may have privacy notices of its own for employees and business partners. They count as well, and they can say more than this page.</p>
              <p>{maker ? `${maker}${where ? `, ${where},` : ''} made the software and sold it.` : 'The company that made the software only sold it.'} It does not run this installation, and the program sends it nothing: no usage figures, no error reports and no copies. It sees data only when the organization hands some over, for example to have a fault looked at.</p>
            </>
          ),
        },
        {
          id: 'colleagues',
          title: 'What is kept about people who work here',
          text: (
            <Pairs
              items={[
                ['Your account', 'Your name, work email address and title, your roles and the companies you work for, the amount that you may approve, whom you report to, and a reason when two of your roles do not usually go together. An administrator enters this. When you sign in with a company account, your name and address can come from there.'],
                ['Signing in', 'Your password, only as a fingerprint that cannot be turned back into the password. If you use codes, the secret behind them, encrypted. For each device where you are signed in: its network address, the kind of browser, and when it was last used. With a company account, also the lasting number that you have there.'],
                ['Days away', 'The first and the last day, and who stands in for you. You are not asked for the reason.'],
                ['What you do', 'Your decisions, corrections and comments, the calls that you write down, and each time you sign in, with your name and the time. The audit trail also keeps the network address that it came from.'],
                ['Emails to you', 'The address, the subject and whether your mail server took the email. The text is erased here once it was sent.'],
                ['Wrong passwords', 'How often somebody typed a wrong password or code, for which email address and from which network address. This slows down people who try to guess one.'],
              ]}
            />
          ),
        },
        {
          id: 'suppliers',
          title: 'What is kept about suppliers',
          text: (
            <>
              <p>Most suppliers are companies. But their invoices name people, and some suppliers are people who work for themselves.</p>
              <Pairs
                items={[
                  ['The supplier', 'Name, address, email address, phone number, tax ID, bank accounts, when invoices are due, and the reason when a supplier is blocked.'],
                  ['Invoices', 'The pages as they arrived, with everything that stands on them, what was read from them, and everything that happened to the invoice. For invoices that came by email, also who sent it and the subject. When somebody here writes to a supplier about an invoice, the audit trail keeps the text.'],
                  ['Calls about a bank account', 'Before a new bank account counts, somebody calls the supplier. The number, the person they spoke to and a note are kept as proof.'],
                ]}
              />
              <p>These details come from the invoices and emails of the supplier, from the accounting system, from other systems that the organization has connected, and from people who enter them here.</p>
            </>
          ),
        },
        {
          id: 'why',
          title: 'What it is used for',
          text: (
            <>
              <ul>
                <li>To read, check, approve and book invoices, and to ask the right person when something does not fit.</li>
                <li>To notice fraud and mistakes, such as a changed bank account or an invoice that was sent twice.</li>
                <li>To keep accounts safe, and to tell you when something changes on yours.</li>
                <li>To show later who did what. Companies need this for their accounts, for taxes and for audits.</li>
                <li>To show in reports how many decisions each approver made, how many still wait, and how long a decision usually took.</li>
              </ul>
              <p>Apex AP compares invoices with orders, rates and records by fixed rules, and shows people what differs. People decide about invoices and bank accounts.</p>
              <p>The program does not sell anything about you, and it shares nothing for advertising.</p>
            </>
          ),
        },
        {
          id: 'seen',
          title: 'Who can see it',
          text: (
            <>
              <Pairs
                items={[
                  ['Colleagues', 'People who work here can see the name, email address, title, roles, manager and days away of each other, and the amount that each may approve. They see the invoices, comments and decisions of the companies that they work for. Supplier records are the same for all companies.'],
                  ['Administrators and auditors', 'Administrators manage accounts. Administrators, finance controllers and auditors can read the audit trail. AP leads, finance controllers and auditors can see the reports.'],
                  ['Whoever runs the server', 'The people who look after the server and its backups for the organization.'],
                  ['Suppliers', 'They get an email only when somebody here writes to them. It carries the name and the email address of the person who wrote it.'],
                ]}
              />
              <p>The organization can connect other systems. What it has connected decides where else data goes:</p>
              <ul>
                <li>The accounting system, such as Microsoft Dynamics 365 Business Central, gets approved invoices with their pages.</li>
                <li>Mail servers carry the emails that Apex AP sends, and hold the mailbox where invoices arrive.</li>
                <li>The provider of your company account learns that you sign in here.</li>
                <li>Pages of invoices can be kept with a storage service instead of on the server.</li>
                <li>Other systems of the organization can fetch invoices and who approved them.</li>
              </ul>
              <p>The companies behind these systems have privacy notices of their own. The organization can tell you which of them it uses, and in which countries.</p>
            </>
          ),
        },
        {
          id: 'how-long',
          title: 'How long it is kept',
          text: (
            <>
              <Pairs
                items={[
                  ['Signed-in devices', 'A sign-in ends when you sign out, after 12 hours without use, and after seven days at the latest, or 12 hours with a company account. It is erased within two days after that.'],
                  ['Wrong passwords', 'Erased two to three days after the last one.'],
                  ['Emails from Apex AP', 'Address and subject for 90 days.'],
                  ['Emails with invoices', 'Who wrote and the subject for 90 days in the list of emails. An invoice keeps the address that it came from.'],
                  ['Days away', 'Erased in the night after they are over. The audit trail keeps that they were entered.'],
                  ['Invoices, with their pages, comments and decisions', 'As long as the organization decided. It can let Apex AP erase them some years after they were finished, and otherwise they stay without an end. Suppliers that no invoice belongs to any more go with them, except those that the accounting system still has.'],
                  ['Your account', 'When you leave, an administrator switches it off, and your name stays with what you decided. Later, an administrator can take your details out. Your decisions then stand under "Former colleague".'],
                  ['Audit trail', 'As long as the installation exists. Nobody can change or erase an entry in Apex AP.'],
                  ['Backups', 'Copies of the database go back about a year. Whatever is erased in Apex AP is gone from them after that time, and so are the copies of its pages.'],
                  ['Technical logs', 'The program writes one line for each request, without names, amounts or addresses. When something breaks, the logs of the server can hold more, such as a network address. Old lines are overwritten when a log is full.'],
                ]}
              />
              <p>These are the times of the program. The organization may have to keep invoices and the records about them for tax and accounting.</p>
            </>
          ),
        },
        {
          id: 'safe',
          title: 'How it is protected',
          text: (
            <ul>
              <li>Bank accounts and tax IDs in the records are kept encrypted, and only their last four digits are shown. The pages of invoices and the backups are kept encrypted too.</li>
              <li>A page is shown only to people who may see the invoice, and then with everything that stands on it, such as the bank account of the supplier.</li>
              <li>People see only what their roles allow. A new bank account needs two people.</li>
              <li>The connection between your browser and the server is encrypted.</li>
            </ul>
          ),
        },
        {
          id: 'rights',
          title: 'What you can do',
          text: (
            <>
              <p>Under your name in Apex AP you see your own account. There you can change your password, sign out other devices and enter days away. Ask an administrator to correct the rest.</p>
              <p>Depending on where you live and on the organization, the law can give you the right to know what is kept about you, and to have it corrected or erased, without being treated worse for asking. In California, for example, this can include employees and business contacts. Send such a request to the organization and not to the maker of the software, who does not have your data.</p>
              <p>Not everything can be erased. Invoices and the records of who approved them may have to be kept by law, and the audit trail is made so that nobody can change it. The organization can tell you what it can erase and what it has to keep.</p>
            </>
          ),
        },
        { id: 'ask', title: 'Whom to ask', text: <p>{ask}</p> },
        {
          id: 'cookies',
          title: 'Cookies',
          text: (
            <p>
              Apex AP uses only cookies that it needs, and one that remembers your colors when you choose them. <Link href="/cookies">The page about cookies</Link> names each of them.
            </p>
          ),
        },
      ]}
    />
  );
}
