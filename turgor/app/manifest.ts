import type { MetadataRoute } from 'next';

// Makes Turgor installable ("Install app" in Chrome, "Add to Home Screen" on iPhone).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Turgor',
    short_name: 'Turgor',
    description: 'Your plants, live from the Turgor sensor kit. Alerts before they wilt.',
    id: '/app',
    start_url: '/app',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#0F2620',
    theme_color: '#0F2620',
    categories: ['lifestyle', 'utilities'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Leaf scan', url: '/app/scan', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      { name: 'Alerts', url: '/app/alerts', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
    ],
  };
}
