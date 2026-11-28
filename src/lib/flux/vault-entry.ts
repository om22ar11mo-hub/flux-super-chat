import { useCallback, useEffect, useState } from 'react'

/** Show or hide the "hidden chats" row in the outer chat list. When hidden you still reach it by typing the password in search. */
const KEY = 'flux-vault-entry-visible'
const EVT = 'flux:vault-entry'
const read = () => { try { return localStorage.getItem(KEY) !== '0' } catch { return true } }

export function useVaultEntryVisible(): [boolean, (v: boolean) => void] {
  const [vis, setVis] = useState(read)
  useEffect(() => {
    const on = () => setVis(read())
    window.addEventListener(EVT, on); window.addEventListener('storage', on)
    return () => { window.removeEventListener(EVT, on); window.removeEventListener('storage', on) }
  }, [])
  const set = useCallback((v: boolean) => {
    try { localStorage.setItem(KEY, v ? '1' : '0') } catch { /* storage unavailable */ }
    window.dispatchEvent(new Event(EVT))
  }, [])
  return [vis, set]
}
