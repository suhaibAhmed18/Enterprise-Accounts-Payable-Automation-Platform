import type { Metadata } from 'next';
import Link from 'next/link';
import { Pairs, Text } from '../text';

export const metadata: Metadata = { title: 'Cookies' };

/** test/legal.test.ts compares this page with what the code really sets. */
export default function Cookies() {
  return (
    <Text
      title="Cookies"
      intro="What Apex AP stores in your browser, and why it does not ask you with a banner."
      changed="January 2, 2027"
      short={[
        'There are three cookies. Two are for signing in. The third one remembers light or dark colors, and only when you choose them.',
        'None of them follows you to other websites, and no other company sets any here.',
        'So there is no banner: nothing here needs your consent.',
      ]}
      parts={[
        {
          id: 'cookies',
          title: 'The three cookies',
          text: (
            <Pairs
              items={[
                [
                  '__Host-apex',
                  <>
                    <p>Keeps you signed in. It is set when you sign in and holds only a random number. Programs on the page cannot read it.</p>
                    <p>It works until you sign out or do nothing for 12 hours, and for seven days at the most, or 12 hours with a company account. Your browser deletes it after seven days, or when you sign out.</p>
                  </>,
                ],
                [
                  '__Host-apex-go-',
                  <>
                    <p>Makes sure that you come back from the page of your company account in the same browser that went there. Its name goes on with ten random characters. It is set only when you go to that page.</p>
                    <p>It is deleted when you are back, and after ten minutes at the latest.</p>
                  </>,
                ],
                [
                  'look',
                  <>
                    <p>Remembers whether you want light colors, dark colors, or the ones of your device. It is set only when you choose, and it holds only the word light, dark or auto.</p>
                    <p>Your browser deletes it a year after your last choice.</p>
                  </>,
                ],
              ]}
            />
          ),
        },
        {
          id: 'drafts',
          title: 'Drafts, and what you opened last',
          text: (
            <>
              <p>While you write a comment, correct an invoice or edit approval rules, your browser keeps a draft, so that nothing is lost when the page reloads. For finding them again, it also remembers the last five invoices that you opened. All of this stays in this tab of your browser, and a draft is not sent anywhere until you save.</p>
              <p>A draft is gone when you save it or start again. Everything is gone when you sign out in this tab or close it.</p>
            </>
          ),
        },
        {
          id: 'banner',
          title: 'Why there is no banner',
          text: (
            <>
              <p>A banner asks for consent to cookies that a website does not need, mostly for advertising and for watching visitors. Apex AP has none of these. It uses no analytics, no advertising, no buttons of social networks, and no fonts, maps or videos from other servers.</p>
              <p>In the United States, the laws and lawsuits about cookies are about tracking people and about selling or sharing what is learned that way. Apex AP does neither. The European Union and the United Kingdom ask for consent to many cookies, but not to those that a service needs for what you asked it to do. Signing in is such a case, and the page for it says how long you stay signed in. Your colors are remembered because you choose them, and your account says that a cookie does it.</p>
            </>
          ),
        },
        {
          id: 'remove',
          title: 'How to remove them',
          text: <p>Sign out to end your sign-in. All three can be deleted in the settings of your browser at any time. Without the first one you have to sign in again, and without the last one Apex AP shows its light colors. If your browser refuses cookies altogether, you cannot sign in.</p>,
        },
        {
          id: 'others',
          title: 'Pages of others',
          text: (
            <p>
              When you sign in with a company account, you go to the page of its provider for a moment. That page sets cookies of its own, and the provider says which. What Apex AP itself keeps about you stands on <Link href="/privacy">the page about privacy</Link>.
            </p>
          ),
        },
      ]}
    />
  );
}
