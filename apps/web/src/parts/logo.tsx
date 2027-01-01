import s from './logo.module.css';

export const Logo = ({ large }: { large?: boolean }) => (
  <span className={large ? `${s.logo} ${s.large}` : s.logo}>
    Apex <span>AP</span>
  </span>
);
