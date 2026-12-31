import './lib/previewDate'          // first: the preview site's ?as-of= clock (no effect elsewhere)
import { FORMER_SITE_URLS, SITE_URL } from './config'
import { arrive, leave } from './move/move'

(document.getElementById('fonts') as HTMLLinkElement | null)?.setAttribute('media', 'all')

// Before anything reads saved progress: on a former address (cozmc.us after the move) hand it over and forward;
// on the new address, take in what was handed over. Neither does anything while SITE_URL is cozmc.us.
if (!(await leave(SITE_URL, FORMER_SITE_URLS))) {
  await arrive(SITE_URL, FORMER_SITE_URLS)
  await import('./boot')
}
