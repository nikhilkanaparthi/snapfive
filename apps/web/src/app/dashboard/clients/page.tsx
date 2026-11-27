'use client';

import { createClientSchema } from '@snap5/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Mail, Phone, Plus, Trash2, UserRound } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { PhoneInput } from '@/components/ui/phone-input';
import { api, ApiError, type Client } from '@/lib/api';
import { useStudio } from '../shell';

export default function ClientsPage() {
  const { workspace } = useStudio();
  const qc = useQueryClient();
  const key = ['clients', workspace.id];
  const { data, isLoading } = useQuery({
    queryKey: key,
    queryFn: () => api<Client[]>(`/workspaces/${workspace.id}/clients`),
  });
  const [form, setForm] = useState({ name: '', phone: '', email: '' });
  // Optional phone: typed-but-invalid must block, empty is fine.
  const [phoneTyped, setPhoneTyped] = useState(false);
  const [inputKey, setInputKey] = useState(0);
  const [err, setErr] = useState<string | null>(null);

  const add = useMutation({
    mutationFn: () => {
      if (phoneTyped && !form.phone)
        throw new Error('Enter a valid mobile number for the selected country');
      const body = createClientSchema.parse({
        name: form.name,
        ...(form.phone ? { phone: form.phone } : {}),
        ...(form.email.trim() ? { email: form.email } : {}),
      });
      return api<Client>(`/workspaces/${workspace.id}/clients`, { method: 'POST', body });
    },
    onSuccess: () => {
      setForm({ name: '', phone: '', email: '' });
      setPhoneTyped(false);
      setInputKey((k) => k + 1);
      void qc.invalidateQueries({ queryKey: key });
    },
    onError: (e) =>
      setErr(
        e instanceof ApiError
          ? e.message
          : e instanceof Error && 'issues' in e
            ? (e as { issues: { message: string }[] }).issues[0]!.message
            : e instanceof Error
              ? e.message
              : 'Something went wrong',
      ),
  });
  const remove = useMutation({
    mutationFn: (id: string) =>
      api(`/workspaces/${workspace.id}/clients/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  });

  return (
    <>
      <h1 className="font-display text-4xl font-medium tracking-tight">Clients</h1>
      <p className="mt-2 text-ink/60">
        The people you shoot for. Each client can have many events.
      </p>
      <div className="mt-8 grid gap-6 pb-24 lg:grid-cols-[1.5fr_1fr]">
        <section className="rounded-3xl bg-white p-6 shadow-sm">
          {isLoading ? (
            <Loader2 className="h-5 w-5 animate-spin text-gold-dark" />
          ) : !data?.length ? (
            <p className="py-8 text-center text-ink/50">No clients yet. Add your first one →</p>
          ) : (
            <ul className="divide-y divide-ink/5">
              {data.map((c) => (
                <li key={c.id} className="flex items-center gap-4 py-4">
                  <span className="grid h-11 w-11 place-items-center rounded-full bg-gradient-to-br from-amber-100 to-rose-100">
                    <UserRound className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{c.name}</p>
                    <p className="flex flex-wrap gap-x-4 text-sm text-ink/50">
                      {c.phone && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="h-3 w-3" /> {c.phone}
                        </span>
                      )}
                      {c.email && (
                        <span className="inline-flex items-center gap-1">
                          <Mail className="h-3 w-3" /> {c.email}
                        </span>
                      )}
                    </p>
                  </div>
                  {workspace.role === 'owner' && (
                    <button
                      onClick={() => {
                        if (window.confirm(`Remove ${c.name}? Their events stay.`))
                          remove.mutate(c.id);
                      }}
                      className="grid h-9 w-9 place-items-center rounded-full text-ink/40 hover:bg-rose-50 hover:text-rose-600"
                      aria-label="Remove client"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="h-fit rounded-3xl bg-white p-6 shadow-sm">
          <h2 className="font-display text-2xl">Add a client</h2>
          <form
            className="mt-5 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              setErr(null);
              add.mutate();
            }}
          >
            <input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
              placeholder="Client name"
              className="h-12 w-full rounded-2xl border border-ink/10 px-4 outline-none focus:border-gold focus:ring-4 focus:ring-gold/15"
            />
            <PhoneInput
              key={inputKey}
              onChange={(v) => {
                setForm((f) => ({ ...f, phone: v.e164 }));
                setPhoneTyped(v.touched);
              }}
            />
            <input
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="Email (optional)"
              inputMode="email"
              className="h-12 w-full rounded-2xl border border-ink/10 px-4 outline-none focus:border-gold focus:ring-4 focus:ring-gold/15"
            />
            <Button type="submit" className="w-full" disabled={add.isPending}>
              {add.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  <Plus className="h-4 w-4" /> Add client
                </>
              )}
            </Button>
            {err && <p className="text-sm text-rose-600">{err}</p>}
          </form>
        </section>
      </div>
    </>
  );
}
