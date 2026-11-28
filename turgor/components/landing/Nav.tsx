'use client';
import { useRef } from 'react';
import { ScrollTrigger, useGSAP } from '@/lib/gsap';

export function Logo() {
  return (
    <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
      <path d="M13 24 V11" stroke="#A8DB8F" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M13 13 C 13 6, 18 2, 24 2 C 24 9, 19 13, 13 13 Z" fill="#A8DB8F" />
      <path d="M13 16 C 13 10, 8 7, 2 7 C 2 13, 7 16, 13 16 Z" fill="#6FD3E0" />
    </svg>
  );
}

export function Nav() {
  const ref = useRef<HTMLElement>(null);

  // Hides on scroll down past 400 px, returns on scroll up; blurred background after 40 px.
  useGSAP(() => {
    const nav = ref.current!;
    let lastY = 0;
    ScrollTrigger.create({
      start: 0,
      end: 'max',
      onUpdate: (self) => {
        const y = self.scroll();
        nav.classList.toggle('scrolled', y > 40);
        if (Math.abs(y - lastY) > 6) {
          nav.classList.toggle('hide', y > lastY && y > 400);
          lastY = y;
        }
      },
    });
  }, { scope: ref });

  return (
    <nav className="nav" ref={ref} data-intro aria-label="Main">
      <a href="#top" className="brand"><Logo />turgor</a>
      <div className="nav-links">
        <a href="#kit">The kit</a>
        <a href="#ai">How the AI works</a>
        <a href="#dash">Dashboard</a>
        <a href="/app" className="btn btn-accent">Open the dashboard</a>
      </div>
    </nav>
  );
}
