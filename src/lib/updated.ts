/* A page left open while the site is updated still asks for files of the version it was loaded from, and the server no longer has them. */
const KEY = 'cozmc-fetched-again', AGAIN_AFTER = 5 * 60_000

/** Whether the server has another version than this page was loaded from. False when it can't be asked. */
async function updated(): Promise<boolean> {
  const mine = document.querySelector<HTMLScriptElement>('script[type="module"][src^="/static/"]')?.getAttribute('src')
  if (!mine) return false
  try {
    const answer = await fetch('/', { cache: 'no-store' }), page = answer.ok ? await answer.text() : ''
    return page.includes('src="/static/') && !page.includes(`"${mine}"`)
  } catch { return false }
}

/** After a part of the site couldn't be downloaded: loads the page again if that is because the site was updated. At most once in five
    minutes, and not at all where the browser can't remember that it did, so that it never goes round in circles. */
export async function fetchNewVersion(reload: () => void = () => location.reload()) {
  try {
    if (Date.now() - Number(sessionStorage.getItem(KEY)) < AGAIN_AFTER || !await updated()) return
    sessionStorage.setItem(KEY, String(Date.now()))
  } catch { return }
  reload()
}
