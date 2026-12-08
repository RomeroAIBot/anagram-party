'use client';
import { useEffect, useState } from 'react';

export default function CopyLink({ path }: { path: string }) {
  const [msg, setMsg] = useState('');
  const [url, setUrl] = useState(path);
  useEffect(() => setUrl(`${window.location.origin}${path}`), [path]);
  return (
    <div>
      <p>
        <a href={path}>{url}</a>
      </p>
      <button
        type="button"
        className="btn"
        onClick={async () => {
          try {
            const full = `${window.location.origin}${path}`;
            if (navigator.share && /Mobi|iPhone|Android/i.test(navigator.userAgent)) await navigator.share({ url: full, text: 'Beat my Anagram Party score!' });
            else await navigator.clipboard.writeText(full);
            setMsg('Link copied.');
          } catch {
            setMsg('Copy the link above to share it.');
          }
        }}
      >
        Copy the link
      </button>
      <p role="status" aria-live="polite" className="muted">
        {msg}
      </p>
    </div>
  );
}
