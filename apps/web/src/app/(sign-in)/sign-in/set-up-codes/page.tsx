'use client';
import { CodesSetup } from '@/parts/codes-setup';

export default function SetUpCodes() {
  return (
    <>
      <h1>Protect your account</h1>
      <p>Your organization asks for a code from your phone each time you sign in. It takes about a minute to set up.</p>
      <CodesSetup onDone={() => location.assign('/')} />
    </>
  );
}
