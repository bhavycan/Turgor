import Link from 'next/link';
import { Logo } from '@/components/landing/Nav';
import { stillSrc } from '@/components/plant/still-src';

// 404: the wilted plant at rest (nothing loops), and a way back. Styles live in globals.css and the
// image is lazy, because the root not-found is part of every page's tree and shouldn't preload anything.
export default function NotFound() {
  return (
    <main className="nf-page">
      <Link href="/" prefetch={false} className="nf-brand"><Logo />turgor</Link>
      <div className="nf-card">
        <div className="nf-plant">
          {/* eslint-disable-next-line @next/next/no-img-element -- a local posture still, loaded lazily */}
          <img src={stillSrc(1)} alt="A wilted plant" width={180} height={180} loading="lazy" decoding="async" />
        </div>
        <h1 className="nf-title">Nothing grows here.</h1>
        <p className="nf-muted">This page doesn&apos;t exist, or it moved.</p>
        <p className="nf-actions">
          <Link href="/app" className="nf-btn nf-accent">Open the dashboard</Link>
          <Link href="/" prefetch={false} className="nf-btn nf-ghost">Home</Link>
        </p>
      </div>
    </main>
  );
}
