'use client';

import { ChevronLeft, ChevronRight, Download, ShieldCheck, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';

/**
 * Lightweight demo lightbox. Production galleries use PhotoSwipe with
 * short-lived signed URLs; the countdown shows that link's lifetime.
 */
export function Lightbox({
  count,
  index,
  onIndex,
  onClose,
  render,
  canDownload,
  original,
}: {
  count: number;
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
  render: (i: number) => ReactNode;
  canDownload: boolean;
  original: boolean;
}) {
  const [secondsLeft, setSecondsLeft] = useState(600);
  useEffect(() => setSecondsLeft(600), [index]);
  useEffect(() => {
    const id = setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') onIndex((index + 1) % count);
      if (e.key === 'ArrowLeft') onIndex((index - 1 + count) % count);
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [index, count, onIndex, onClose]);

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div
      role="dialog"
      aria-modal
      className="fixed inset-0 z-50 flex flex-col bg-black/90 text-white backdrop-blur-xl [animation:fade-up_.25s_ease-out]"
    >
      <div className="flex items-center justify-between p-4 text-sm">
        <span className="opacity-60">
          {index + 1} / {count}
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" /> Signed link · expires in {mm}:
          {ss}
        </span>
        <div className="flex items-center gap-2">
          {canDownload && (
            <button className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs hover:bg-white/20">
              <Download className="h-3.5 w-3.5" /> {original ? 'Original' : 'Web size'}
            </button>
          )}
          <button
            onClick={onClose}
            aria-label="Close"
            className="grid h-9 w-9 place-items-center rounded-full bg-white/10 hover:bg-white/20"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
      <div className="relative flex flex-1 items-center justify-center px-16 pb-10">
        <button
          onClick={() => onIndex((index - 1 + count) % count)}
          aria-label="Previous"
          className="absolute left-4 grid h-11 w-11 place-items-center rounded-full bg-white/10 hover:bg-white/20"
        >
          <ChevronLeft />
        </button>
        <div key={index} className="w-full max-w-3xl [animation:fade-up_.35s_ease-out]">
          {render(index)}
        </div>
        <button
          onClick={() => onIndex((index + 1) % count)}
          aria-label="Next"
          className="absolute right-4 grid h-11 w-11 place-items-center rounded-full bg-white/10 hover:bg-white/20"
        >
          <ChevronRight />
        </button>
      </div>
    </div>
  );
}
