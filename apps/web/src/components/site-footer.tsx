import { APP_NAME } from '@snap5/shared';
import { Logo } from './logo';

export function SiteFooter() {
  return (
    <footer className="border-t border-white/10 bg-ink text-ivory/60">
      <div className="container flex flex-col items-start justify-between gap-6 py-12 text-sm md:flex-row md:items-center">
        <Logo light />
        <p>Private by default · Built for India · DPDP-ready</p>
        <p>
          © {new Date().getFullYear()} {APP_NAME}
        </p>
      </div>
    </footer>
  );
}
