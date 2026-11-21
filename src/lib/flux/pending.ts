import type { Msg } from '@/components/flux/messenger-part-1'

/** Messages that were just sent from this device and are still on their way to the server.
 *  The chat shows them at once (like WhatsApp) and keeps them in place until the server confirms. */
export const pendingMsgs = new Map<string, Msg>()
