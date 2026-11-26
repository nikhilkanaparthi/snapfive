'use client';

import { APP_NAME, formatInr } from '@snap5/shared';
import { useQuery } from '@tanstack/react-query';
import { Printer } from 'lucide-react';
import { use } from 'react';
import { FullPageSpinner, RequireAuth } from '@/components/auth/require-auth';
import { Logo } from '@/components/logo';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';

interface Invoice {
  number: string;
  kind: 'tax_invoice' | 'receipt';
  buyerName: string;
  buyerGstin: string | null;
  description: string;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalPaise: number;
  issuedAt: string;
  sac: string;
  seller: { name: string; gstin: string | null; address: string; stateCode: string };
}

export default function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <RequireAuth>
      <Inner id={id} />
    </RequireAuth>
  );
}

function Inner({ id }: { id: string }) {
  const { data: inv, error } = useQuery({
    queryKey: ['invoice', id],
    queryFn: () => api<Invoice>(`/invoices/${id}`),
  });
  if (error) return <p className="p-10 text-center text-ink/60">Invoice not found.</p>;
  if (!inv) return <FullPageSpinner />;
  const tax = inv.kind === 'tax_invoice';
  const row = (l: string, v: number) => (
    <tr>
      <td className="py-1.5 text-ink/60">{l}</td>
      <td className="py-1.5 text-right">{formatInr(v)}</td>
    </tr>
  );
  return (
    <div className="min-h-screen bg-[#f6f3ee] py-10 print:bg-white print:py-0">
      <div className="mx-auto max-w-2xl rounded-3xl bg-white p-10 shadow-sm print:shadow-none">
        <div className="flex items-start justify-between">
          <Logo />
          <div className="text-right text-sm">
            <p className="font-display text-2xl">{tax ? 'Tax invoice' : 'Receipt'}</p>
            <p className="text-ink/60">{inv.number}</p>
            <p className="text-ink/60">
              {new Date(inv.issuedAt).toLocaleDateString('en-IN', {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })}
            </p>
          </div>
        </div>
        <div className="mt-8 grid grid-cols-2 gap-6 text-sm">
          <div>
            <p className="text-xs uppercase tracking-[0.18em] text-ink/40">From</p>
            <p className="mt-1 font-medium">{inv.seller.name}</p>
            <p className="text-ink/60">{inv.seller.address}</p>
            {inv.seller.gstin && <p className="text-ink/60">GSTIN {inv.seller.gstin}</p>}
          </div>
          <div>
            <p className="text-xs uppercase tracking-[0.18em] text-ink/40">Billed to</p>
            <p className="mt-1 font-medium">{inv.buyerName}</p>
            {inv.buyerGstin && <p className="text-ink/60">GSTIN {inv.buyerGstin}</p>}
          </div>
        </div>
        <table className="mt-8 w-full text-sm">
          <thead>
            <tr className="border-b border-ink/10 text-left text-xs uppercase tracking-[0.18em] text-ink/40">
              <th className="pb-2">Description</th>
              <th className="pb-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-ink/5">
              <td className="py-3">
                {inv.description}
                {tax && <span className="block text-xs text-ink/50">SAC {inv.sac}</span>}
              </td>
              <td className="py-3 text-right">{formatInr(inv.taxablePaise)}</td>
            </tr>
          </tbody>
        </table>
        <table className="ml-auto mt-4 w-64 text-sm">
          <tbody>
            {row('Taxable value', inv.taxablePaise)}
            {inv.cgstPaise > 0 && row('CGST 9%', inv.cgstPaise)}
            {inv.sgstPaise > 0 && row('SGST 9%', inv.sgstPaise)}
            {inv.igstPaise > 0 && row('IGST 18%', inv.igstPaise)}
            <tr className="border-t border-ink/10 font-medium">
              <td className="py-2">Total paid</td>
              <td className="py-2 text-right">{formatInr(inv.totalPaise)}</td>
            </tr>
          </tbody>
        </table>
        <p className="mt-10 text-xs text-ink/40">
          Thank you for choosing {APP_NAME}. This is a computer-generated document.
        </p>
        <Button variant="outline" className="mt-6 print:hidden" onClick={() => window.print()}>
          <Printer className="h-4 w-4" /> Print / save as PDF
        </Button>
      </div>
    </div>
  );
}
