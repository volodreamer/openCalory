import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'OpenFactor',
    short_name: 'OpenFactor',
    description: 'Offline-first, adherence-neutral calorie & macro tracking PWA',
    start_url: '/',
    display: 'standalone',
    background_color: '#000000',
    theme_color: '#1f1f1f',
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
      },
      // Android adaptive icons crop to a circle/squircle. Launchers show about the middle 81%, so the OF mark is scaled to fill ~75% of the visible tile, like MacroFactor's.
      {
        src: '/icons/icon-maskable-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: '/icons/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
