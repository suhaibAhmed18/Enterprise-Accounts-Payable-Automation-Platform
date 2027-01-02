import s from './welcome-art.module.css';

/** An invoice as the program sees it: read line by line, one that differs, an account that changed, and the decision. Nothing to read for anybody. */
export const WelcomeArt = () => (
  <svg className={s.art} viewBox="0 0 600 470" aria-hidden="true">
    <g className={s.page}>
      <path className={s.back} d="M150 44h330v426H150z" />
      <path className={s.sheet} d="M120 16h330v454H120z" />
      <path className={s.ink} d="M152 54h128v20H152zM152 406h74v12h-74z" />
      <path className={s.pale} d="M152 86h92v9h-92zM152 103h70v9h-70zM356 54h62v9h-62zM356 71h62v9h-62z" />
      <path className={s.line} d="M152 152h266" />
      <path className={s.pale} d="M152 172h110v10H152zM372 172h46v10h-46zM152 204h142v10H152zM372 204h46v10h-46zM152 288h96v10h-96zM372 288h46v10h-46zM324 334h40v10h-40zM372 334h46v10h-46z" />
      <path className={s.line} d="M324 358h94" />
      <path className={s.ink} d="M324 374h30v14h-30zM366 374h52v14h-52z" />
    </g>
    <g className={s.differs}>
      <path className={s.sun} d="M88 228h394v44H88z" />
      <path className={s.ink} d="M152 244h126v12H152zM366 244h52v12h-52z" />
    </g>
    <g className={s.changed}>
      <path className={s.coral} d="M44 372h196v78H44z" />
      <path className={s.ink} d="M66 394h74v12H66zM66 416h110v12H66z" />
    </g>
    <g className={s.decided}>
      <path className={s.ink} d="M408 330h124v124H408z" />
      <path className={s.tick} d="M436 394l24 24 46-54" />
    </g>
  </svg>
);
