import { ImageResponse } from 'next/og';
import { SITE } from '@/lib/site';

export const alt = `${SITE.name}: ${SITE.fullName}`;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', width: '100%', height: '100%', background: '#000', color: '#fff', padding: 80 }}>
        <div style={{ fontSize: 220, fontWeight: 800, letterSpacing: -8, lineHeight: 0.9 }}>{SITE.name}</div>
        <div style={{ fontSize: 36, marginTop: 28, color: 'rgba(255,255,255,0.7)' }}>{SITE.tagline}</div>
      </div>
    ),
    size,
  );
}
