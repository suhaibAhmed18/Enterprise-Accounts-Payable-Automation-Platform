import s from './initials.module.css';

/** The first letters of a name. The name itself always stands beside it, so screen readers skip this. */
export function Initials({ name, large }: { name: string; large?: boolean }) {
  const words = name.trim().split(/\s+/);
  const letters = words.length > 1 ? `${words[0]![0]}${words.at(-1)![0]}` : name.slice(0, 2);
  return <span className={large ? `${s.initials} ${s.large}` : s.initials} aria-hidden="true">{letters.toUpperCase()}</span>;
}
