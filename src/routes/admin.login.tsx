import MediaImage from '../components/ui/MediaImage';
import { createFileRoute, redirect, useHydrated, useNavigate } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { useLanguage } from '../contexts/LanguageContext';
import { getStaff } from '../server/staff';

export const Route = createFileRoute('/admin/login')({
  headers: () => ({ 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' }),
  head: () => ({ meta: [{ title: 'Staff sign-in | BIG TRADING' }, { name: 'robots', content: 'noindex, nofollow' }] }),
  beforeLoad: async () => { if (await getStaff()) throw redirect({ to: '/admin' }); },
  component: StaffLogin,
});

function StaffLogin() {
  const navigate = useNavigate();
  const hydrated = useHydrated();
  const { language, setting, mediaUrl } = useLanguage();
  const ja = language === 'ja';
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setPending(true);
    setError(false);
    try {
      const response = await fetch('/api/auth/sign-in/email', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: data.get('email'), password: data.get('password') }),
      });
      if (!response.ok) throw new Error('Sign-in failed');
      await navigate({ to: '/admin' });
    } catch {
      setError(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-slate-100 p-5">
      <form onSubmit={signIn} className="w-full max-w-md space-y-5 rounded-lg border border-slate-200 bg-white p-8">
        <MediaImage src={mediaUrl(setting("logo"))} alt="BIG TRADING" className="w-44" />
        <h1 className="text-2xl font-semibold">{ja ? 'スタッフログイン' : 'Staff sign-in'}</h1>
        <label className="block">
          {ja ? 'メールアドレス' : 'Email'}
          <input className="mt-1 block min-h-11 w-full rounded border p-2" name="email" type="email" autoComplete="username" required />
        </label>
        <label className="block">
          {ja ? 'パスワード' : 'Password'}
          <input className="mt-1 block min-h-11 w-full rounded border p-2" name="password" type="password" autoComplete="current-password" required />
        </label>
        {error && <p role="alert" className="text-red-700">{ja ? 'ログインできませんでした。' : 'Sign-in failed. Check your credentials and try again.'}</p>}
        <button className="btn btn-primary min-h-11 w-full" disabled={!hydrated || pending}>{ja ? 'ログイン' : 'Sign in'}</button>
      </form>
    </main>
  );
}
