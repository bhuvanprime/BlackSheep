import { useEffect, useRef } from 'react';
import styles from './AdBanner.module.css';
import { ADSENSE_CLIENT } from '../ads';

declare global {
  interface Window { adsbygoogle?: unknown[] }
}

const SCRIPT_ID = 'adsbygoogle-js';

// Loads the AdSense script once, only when a banner is first shown.
function loadAdSense(client: string) {
  if (document.getElementById(SCRIPT_ID)) return;
  const s = document.createElement('script');
  s.id = SCRIPT_ID;
  s.async = true;
  s.crossOrigin = 'anonymous';
  s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`;
  document.head.appendChild(s);
}

export function AdBanner({ slot }: { slot: string }) {
  const insRef = useRef<HTMLModElement>(null);
  const enabled = !!ADSENSE_CLIENT && !!slot;

  useEffect(() => {
    const ins = insRef.current;
    if (!enabled || !ins) return;
    loadAdSense(ADSENSE_CLIENT);
    // Each <ins> may be filled only once (StrictMode runs effects twice).
    if (ins.getAttribute('data-adsbygoogle-status')) return;
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch (err) {
      console.warn('AdSense banner failed to load:', err);
    }
  }, [enabled]);

  if (!enabled) return null;

  return (
    <div className={styles.slot} aria-label="Advertisement">
      <ins
        ref={insRef}
        className={`adsbygoogle ${styles.ins}`}
        data-ad-client={ADSENSE_CLIENT}
        data-ad-slot={slot}
        data-ad-format="horizontal"
        data-full-width-responsive="true"
      />
    </div>
  );
}
