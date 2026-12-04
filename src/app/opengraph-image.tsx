import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { SITE } from '@/lib/site';

export const alt = `${SITE.name}: ${SITE.fullName}`;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/*
 * The image renderer can't use the site's web font, so it gets Archivo as
 * static files: the expanded ExtraBold of the landing wordmark (font-wide,
 * font-extrabold) and the regular weight for the tagline.
 */
export default async function OpengraphImage() {
  const fonts = join(process.cwd(), 'src/app/fonts');
  const [wide, regular] = await Promise.all([
    readFile(join(fonts, 'archivo-expanded-800.ttf')),
    readFile(join(fonts, 'archivo-400.ttf')),
  ]);
  return new ImageResponse(
    (
      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', width: '100%', height: '100%', background: '#000', color: '#fff', padding: 80, fontFamily: 'Archivo' }}>
        <div style={{ fontFamily: 'Archivo Expanded', fontSize: 200, fontWeight: 800, letterSpacing: '-0.04em', lineHeight: 0.85 }}>{SITE.name}</div>
        <div style={{ fontSize: 36, marginTop: 36, lineHeight: 1.35, color: 'rgba(255,255,255,0.7)' }}>{SITE.tagline}</div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: 'Archivo Expanded', data: wide, weight: 800, style: 'normal' },
        { name: 'Archivo', data: regular, weight: 400, style: 'normal' },
      ],
    },
  );
}
