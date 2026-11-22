/** Temporary / disposable e-mail providers. The database blocks them too (v9 SQL); this gives a friendly message before the request is sent. */
const DISPOSABLE = new Set([
  'mailinator.com', 'guerrillamail.com', 'guerrillamail.net', 'guerrillamail.org', 'sharklasers.com', 'grr.la', '10minutemail.com', '10minutemail.net',
  'tempmail.com', 'temp-mail.org', 'temp-mail.io', 'tempmail.net', 'tempmailo.com', 'tempail.com', 'throwawaymail.com', 'yopmail.com', 'yopmail.net', 'yopmail.fr',
  'trashmail.com', 'trashmail.net', 'trashmail.de', 'getnada.com', 'nada.email', 'maildrop.cc', 'dispostable.com', 'fakeinbox.com', 'mintemail.com', 'mohmal.com',
  'emailondeck.com', 'burnermail.io', 'spamgourmet.com', 'mailnesia.com', 'mytemp.email', 'moakt.com', 'mail.tm', 'inboxkitten.com', 'tmpmail.org', 'tmpmail.net',
  'tempinbox.com', 'discard.email', 'discardmail.com', 'spambox.us', 'mailcatch.com', 'mailtemp.info', 'emailfake.com', 'fakemail.net', 'fakemailgenerator.com',
  'crazymailing.com', 'dropmail.me', '1secmail.com', '1secmail.net', '1secmail.org', 'wegwerfmail.de', 'trbvm.com', 'harakirimail.com', 'mailforspam.com',
  'anonbox.net', 'byom.de', 'cuvox.de', 'einrot.com', 'gustr.com', 'jourrapide.com', 'rhyta.com', 'superrito.com', 'teleworm.us', 'armyspy.com', 'dayrep.com', 'fleckens.hu',
])

/** Returns an Arabic error message when the address is clearly not usable, otherwise ''. */
export function emailProblem(email: string): string {
  const e = email.trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) return 'اكتب بريد إلكتروني صحيح'
  const domain = e.split('@')[1] ?? ''
  if (DISPOSABLE.has(domain)) return 'استخدم بريداً حقيقياً: البريد المؤقت غير مسموح'
  return ''
}
