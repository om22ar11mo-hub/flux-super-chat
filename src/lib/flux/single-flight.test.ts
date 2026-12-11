import { describe, it, expect } from 'vitest'
import { createSingleFlight } from './single-flight'

const tick = () => new Promise<void>(r => setTimeout(r, 0))

describe('createSingleFlight', () => {
  it('merges calls made during a run into exactly one more run', async () => {
    let runs = 0
    let release!: () => void
    const run = createSingleFlight(async () => { runs++; await new Promise<void>(r => { release = r }) })
    void run(); void run(); void run(); void run()
    expect(runs).toBe(1)
    release(); await tick(); await tick()
    expect(runs).toBe(2)
    release(); await tick()
    expect(runs).toBe(2)
  })

  it('a hung run does not block later runs, and its late result is stale', async () => {
    let t = 0
    const finished: string[] = []
    const gates: Array<() => void> = []
    const run = createSingleFlight(async isCurrent => {
      const id = 'run' + gates.length
      await new Promise<void>(r => { gates.push(r) })
      if (isCurrent()) finished.push(id)
    }, 8000, () => t)
    void run()                 // run0 hangs
    t = 3000; void run()       // too early: merged, not started
    expect(gates.length).toBe(1)
    t = 9000; void run()       // stuck for > 8s: a new run starts
    expect(gates.length).toBe(2)
    gates[1]!(); await tick()  // new run finishes: counts
    gates[0]!(); await tick()  // the old one finally answers: must be ignored
    expect(finished).toEqual(['run1'])
  })

  it('runs again normally after a run that threw', async () => {
    let n = 0
    const run = createSingleFlight(async () => { n++; if (n === 1) throw new Error('boom') })
    await expect(run()).rejects.toThrow('boom')
    await run()
    expect(n).toBe(2)
  })
})
