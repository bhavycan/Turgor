'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { motion } from 'motion/react';
import { Logo } from '@/components/landing/Nav';
import { SPRING } from '@/lib/motion-tokens';
import { InstallButton } from '@/components/pwa/InstallButton';

const ITEMS = [
  { href: '/app', label: 'Dashboard', icon: 'M3 12l9-8 9 8M5 10v10h14V10' },
  { href: '/app/plants/new', label: 'Add a plant', long: true, icon: 'M12 5v14M5 12h14' },
  { href: '/app/scan', label: 'Leaf scan', icon: 'M4 8V5a1 1 0 011-1h3M16 4h3a1 1 0 011 1v3M20 16v3a1 1 0 01-1 1h-3M8 20H5a1 1 0 01-1-1v-3M4 12h16' },
  { href: '/app/alerts', label: 'Alerts', icon: 'M6 16V11a6 6 0 1112 0v5l2 2H4l2-2zM10 20a2 2 0 004 0' },
  { href: '/app/kit', label: 'Sensor kit', long: true, icon: 'M7 7h10v10H7zM9 3v4M15 3v4M9 17v4M15 17v4M3 9h4M3 15h4M17 9h4M17 15h4' },
];

/** Reads the URL for the active item, so it renders inside <Suspense> (see SidebarShell for the fallback). */
export function AppSidebar() {
  return <SidebarShell path={usePathname()} />;
}

export function SidebarShell({ path }: { path: string | null }) {
  const active = (href: string) => (path == null ? false : href === '/app' ? path === '/app' : path.startsWith(href));
  return (
    <nav className="app-side" aria-label="App">
      <Link href="/" prefetch={false} className="app-brand"><Logo />turgor</Link>
      {ITEMS.map((it) => (
        <Link key={it.href} href={it.href} className="app-nav" aria-current={active(it.href) ? 'page' : undefined}>
          {active(it.href) && <motion.span layoutId="nav-pill" className="app-nav-bg" transition={SPRING} />}
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={it.icon} /></svg>
          <span className={it.long ? 'label-long' : undefined}>{it.label}</span>
        </Link>
      ))}
      <div className="app-side-foot">
        <InstallButton />
      </div>
      <form action="/auth/signout" method="post" className="app-side-signout">
        <button type="submit" className="app-btn app-btn-plain">Sign out</button>
      </form>
    </nav>
  );
}
