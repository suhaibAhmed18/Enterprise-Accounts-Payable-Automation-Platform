import { Button } from '@/ui';
import s from './draft-note.module.css';

/** What somebody typed earlier is back. They can go on, or start again. */
export const DraftNote = ({ back, again }: { back: boolean; again: () => void }) =>
  back ? (
    <div className={s.note} role="status">
      <p>What you changed earlier is back. It is not saved yet.</p>
      <Button look="quiet" onClick={again}>Start again</Button>
    </div>
  ) : null;
