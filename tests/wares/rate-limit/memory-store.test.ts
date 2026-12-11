import { describe, expect, it, vi } from 'vitest'
import { MemoryStore } from '../../../packages/rate-limit/src'

const key = '127.0.0.1'

const testHelper = (increaseFunction, key: string): Promise<{ current: number }> => {
  return new Promise((resolve) => {
    increaseFunction(key, (_, hitCount) => resolve({ current: hitCount }))
  })
}

describe('MemoryStore store', () => {
  it('sets the value to 1 on first incr', async () => {
    const store = new MemoryStore(-1)

    assertCurrentAfterIncrement(await testHelper(store.incr, key), 1)
  })

  it('increments the key for the store each increment', async () => {
    const store = new MemoryStore(-1)

    await testHelper(store.incr, key)
    assertCurrentAfterIncrement(await testHelper(store.incr, key), 2)
  })

  it('resets the key for the store when used with resetKey', async () => {
    const store = new MemoryStore(-1)

    await testHelper(store.incr, key)
    await testHelper(store.incr, key)
    store.resetKey(key)
    assertCurrentAfterIncrement(await testHelper(store.incr, key), 1)
  })

  it('resets the key for the store when used with resetAll', async () => {
    const store = new MemoryStore(-1)

    await testHelper(store.incr, key)
    await testHelper(store.incr, key)
    store.resetAll()
    assertCurrentAfterIncrement(await testHelper(store.incr, key), 1)
  })

  it('resets all keys for the store when the timeout is reached', async () => {
    vi.useFakeTimers()
    const store = new MemoryStore(50)
    assertCurrentAfterIncrement(await testHelper(store.incr, key), 1)
    vi.advanceTimersByTime(100)
    assertCurrentAfterIncrement(await testHelper(store.incr, key), 1)
  })

  it('decrements the key for the store each decrement', async () => {
    const store = new MemoryStore(-1)

    assertCurrentAfterIncrement(await testHelper(store.incr, key), 1)
    assertCurrentAfterIncrement(await testHelper(store.incr, key), 2)
    await store.decrement(key)
    await store.decrement(key)
    assertCurrentAfterIncrement(await testHelper(store.incr, key), 1)
  })

  it('decrements the key for the store each decrement', async () => {
    const store = new MemoryStore(-1)

    assertCurrentAfterIncrement(await testHelper(store.incr, key), 1)
    await store.decrement('randomKey')
    assertCurrentAfterIncrement(await testHelper(store.incr, key), 2)
  })

  it.each(['__proto__', 'constructor', 'toString'])('counts the %s key like any other key', async (name) => {
    const store = new MemoryStore(-1)

    assertCurrentAfterIncrement(await testHelper(store.incr, name), 1)
    assertCurrentAfterIncrement(await testHelper(store.incr, name), 2)
    store.resetAll()
    assertCurrentAfterIncrement(await testHelper(store.incr, name), 1)
  })
})

function assertCurrentAfterIncrement(result: { current: number }, expectedValue: number) {
  expect(result.current).toEqual(expectedValue)
}
