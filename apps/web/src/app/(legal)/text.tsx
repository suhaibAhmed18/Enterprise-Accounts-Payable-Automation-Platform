import type { ReactNode } from 'react';
import s from './legal.module.css';

interface Part {
  id: string;
  title: string;
  text: ReactNode;
}

/** One long text: what matters first, then a list of its parts, then the parts. */
export const Text = ({ title, intro, short, changed, parts }: { title: string; intro: string; short: ReactNode[]; /** The day when the words last changed. */ changed: string; parts: Part[] }) => (
  <article className={s.text}>
    <header>
      <h1>{title}</h1>
      <p className={s.intro}>{intro}</p>
    </header>
    <section className={s.short} aria-labelledby="short">
      <h2 id="short">In short</h2>
      <ul>
        {short.map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </ul>
    </section>
    <nav className={s.parts} aria-labelledby="parts">
      <h2 id="parts">On this page</h2>
      <ol>
        {parts.map((p) => (
          <li key={p.id}>
            <a href={`#${p.id}`}>{p.title}</a>
          </li>
        ))}
      </ol>
    </nav>
    <div className={s.body}>
      {parts.map((p) => (
        <section key={p.id} aria-labelledby={p.id}>
          <h2 id={p.id}>{p.title}</h2>
          {p.text}
        </section>
      ))}
      <p className={s.changed}>Last changed on {changed}. These words change together with the program.</p>
    </div>
  </article>
);

/** What it is, and what is said about it. Side by side where there is room. */
export const Pairs = ({ items }: { items: [what: string, about: ReactNode][] }) => (
  <dl className={s.pairs}>
    {items.map(([what, about]) => (
      <div key={what}>
        <dt>{what}</dt>
        <dd>{about}</dd>
      </div>
    ))}
  </dl>
);
