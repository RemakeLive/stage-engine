import { commands } from './commands.ts'
import type { Studio } from './studio.ts'

/** Lets other programs run the commands of this page, through the server of `playground/control`. */
export function connectControl(studio: Studio, onConnection: (connected: boolean) => void) {
  // Only Studio itself supplies edit guards and the trusted UI origin.
  const execute = (name: string, args?: Parameters<typeof studio.execute>[1]) => studio.execute(name, args)
  Object.assign(globalThis, { stageControl: { commands, execute } })
  if (import.meta.env.VITE_STAGE_STATIC === '1') {
    onConnection(false)
    return () => {}
  }
  const events = new EventSource('/control/events')
  events.addEventListener('ready', () => onConnection(true))
  events.onerror = () => onConnection(false)
  events.onmessage = async ({ data }) => {
    const { id, name, args } = JSON.parse(data)
    let reply: object
    try {
      reply = { id, result: name === 'snapshot' ? await studio.snapshot() : await studio.execute(name, args) }
    } catch (failure) {
      reply = { id, error: failure instanceof Error ? failure.message : String(failure) }
    }
    await fetch('/control/results', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(reply) })
  }
  return () => events.close()
}
