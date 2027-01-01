import { filledIn, VENDOR } from '@apex/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Text } from '../text';

export const metadata: Metadata = { title: 'Terms of use' };

export default function Terms() {
  const [maker, kind, where, email] = [VENDOR.name, VENDOR.kind, VENDOR.address, VENDOR.email].map(filledIn);
  return (
    <Text
      title="Terms of use"
      intro="The rules for everybody who works with this installation of Apex AP."
      changed="January 2, 2027"
      short={[
        'Use Apex AP only for your work, and keep your sign-in to yourself.',
        'What you approve, reject or confirm counts as your decision. Your name and the time are recorded.',
        'The computer can read a page wrong. Compare the numbers with the page before you decide.',
        'Your organization can change or end your access at any time.',
      ]}
      parts={[
        {
          id: 'between',
          title: 'Who sets these rules',
          text: (
            <>
              <p>The organization that runs this installation holds the license and lets you use Apex AP for your work. These are its rules for that. They come on top of your contract with it and of its own policies. Where they differ, the contract and the policies of your organization count.</p>
              <p>The company that made the software has an agreement with the organization and not with you.</p>
            </>
          ),
        },
        {
          id: 'access',
          title: 'Your access',
          text: (
            <ul>
              <li>Your account is for you alone. Do not share your password or your codes, and do not work under the name of somebody else.</li>
              <li>Choose a password that you use nowhere else. Sign out when others use the same computer.</li>
              <li>Tell an administrator at once when somebody else may know your password, or when you lose a phone or a computer where you are signed in.</li>
              <li>When you are away, enter who stands in for you instead of passing on your sign-in.</li>
            </ul>
          ),
        },
        {
          id: 'decisions',
          title: 'Your decisions count',
          text: (
            <>
              <p>When you approve or reject an invoice, accept a difference, confirm a bank account or publish approval rules, Apex AP writes down your name and the time. Your organization treats this as your decision. In the United States, a signature or a record does not lose its legal effect only because it is electronic.</p>
              <p>So decide only what you have looked at and what you are allowed to decide. If you are not sure, write a comment, ask a colleague, or reject the invoice and say why.</p>
            </>
          ),
        },
        {
          id: 'check',
          title: 'What you have to check yourself',
          text: (
            <ul>
              <li>Apex AP reads pages by computer. It marks what it is not sure of, but a wrong value can also slip through without a mark. The page counts, not what was read from it.</li>
              <li>The checks compare an invoice with your orders, your records and the tax rates that your organization entered. They do not say what is right by law, and they do not replace advice on taxes, law or accounting.</li>
              <li>Call a supplier about a new bank account only on a number that you know to be right, and never on one from the invoice or from an email about the change.</li>
              <li>Apex AP does not pay anybody. Look at the payment in the system that makes it.</li>
            </ul>
          ),
        },
        {
          id: 'enter',
          title: 'What you may enter',
          text: (
            <ul>
              <li>Enter what the work needs, and nothing else about people. Health, private matters and passwords do not belong in a comment, a note or a reason.</li>
              <li>Everybody who may see an invoice can read its comments. Comments and entries of the audit trail cannot be taken back.</li>
              <li>Write about suppliers and colleagues as you would in a letter that they may read one day.</li>
              <li>Upload only files that belong to the work and that you may pass on.</li>
            </ul>
          ),
        },
        {
          id: 'not',
          title: 'What is not allowed',
          text: (
            <ul>
              <li>Getting around a check, an approval or the rule that two people confirm a bank account.</li>
              <li>Looking up data that you do not need for your work, or using bank accounts, tax IDs or addresses for anything else.</li>
              <li>Trying to reach parts of Apex AP that are not open to you, disturbing it, or uploading something harmful. If you find a weak spot, tell an administrator.</li>
              <li>Copying the software or giving it to others, unless the license of your organization allows it.</li>
            </ul>
          ),
        },
        {
          id: 'recorded',
          title: 'What is recorded',
          text: (
            <p>
              Apex AP records when you sign in and what you do in it. Your organization can look at these records, for example for an audit or to find a mistake, so do not expect what you do here to be private. <Link href="/privacy">The page about privacy</Link> says what is kept and for how long.
            </p>
          ),
        },
        {
          id: 'available',
          title: 'When it does not work',
          text: <p>Apex AP can be out of reach, for example during an update or when the server has a fault. Keep an eye on dates that matter, such as the last day for paying an invoice, and ask your administrator when you cannot wait.</p>,
        },
        {
          id: 'end',
          title: 'When your access ends',
          text: <p>Your organization can change your roles, switch your account off or stop using Apex AP at any time. Your decisions and comments stay in its records.</p>,
        },
        {
          id: 'others',
          title: 'Other companies and their names',
          text: (
            <>
              <p>Systems that are connected with Apex AP, such as your accounting system or your company account, have terms of their own.</p>
              <p>Microsoft, Dynamics 365, Business Central, Microsoft Entra and Microsoft 365 are trademarks of the Microsoft group of companies. Apex AP works with some of these products. It does not come from Microsoft, and Microsoft neither sponsors nor approves it. Other names belong to their owners.</p>
            </>
          ),
        },
        {
          id: 'maker',
          title: 'Who made Apex AP',
          text: (
            <>
              {maker ? (
                <p>
                  {[maker, kind, where].filter(Boolean).join(', ')}.{email && <> Organizations that hold a license write to <a href={`mailto:${email}`}>{email}</a>.</>}
                </p>
              ) : (
                <p>Your administrator can tell you which company sold it to your organization.</p>
              )}
              <p>It contains software that others publish under open licenses. The list of these parts comes with the program.</p>
            </>
          ),
        },
        {
          id: 'ask',
          title: 'Questions and changes',
          text: <p>Ask your administrator when something here is not clear. The rules can change with a new version of the program. The day below says when they last did.</p>,
        },
      ]}
    />
  );
}
