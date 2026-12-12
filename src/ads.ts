// Google AdSense settings. Fill these in once AdSense approves your site
// (or set VITE_ADSENSE_CLIENT / VITE_ADSENSE_TIMER_SLOT at build time).
//   client: your publisher ID, "ca-pub-XXXXXXXXXXXXXXXX"
//   slot:   the ad unit ID of a Display ad unit, e.g. "1234567890"
// While either is empty, no banner is shown and no AdSense script loads.
export const ADSENSE_CLIENT: string = import.meta.env.VITE_ADSENSE_CLIENT || '';
export const ADSENSE_TIMER_SLOT: string = import.meta.env.VITE_ADSENSE_TIMER_SLOT || '';
