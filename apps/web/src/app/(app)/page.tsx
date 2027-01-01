import { redirect } from 'next/navigation';
import { startOf } from '@/lib/start';
import { whoIsIt } from '@/lib/server';

export default async function Home() {
  redirect(startOf((await whoIsIt()).grants.map((g) => g.role)));
}
