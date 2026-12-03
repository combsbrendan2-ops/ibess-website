'use client';
import { useState } from 'react';

function initials(name: string) {
  const parts = name.replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] ?? '?').slice(0, 2);
  return letters.toUpperCase();
}

/** A round profile photo. Falls back to initials when there's no photo or it fails to load. */
export default function Avatar({ name, photoUrl, size }: { name: string; photoUrl: string | null; size: number }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showPhoto = !!photoUrl && failedUrl !== photoUrl;
  const style = { width: size, height: size };

  if (showPhoto) {
    return (
      // Photos come from Supabase storage and Google, which next/image isn't set up for
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={photoUrl}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(photoUrl)}
        className="shrink-0 rounded-full bg-mist object-cover"
        style={style}
      />
    );
  }
  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 select-none items-center justify-center rounded-full bg-mist font-semibold text-slate"
      style={{ ...style, fontSize: Math.round(size * 0.34) }}
    >
      {initials(name)}
    </span>
  );
}
