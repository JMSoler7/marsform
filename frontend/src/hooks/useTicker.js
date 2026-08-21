import { useEffect, useState } from 'react'

/**
 * Forces a re-render on an interval so numbers extrapolated from a timestamp
 * (storage filling up, upkeep draining the wallet) keep moving between syncs.
 */
export function useTicker(ms = 500) {
  const [tick, setTick] = useState(0)

  useEffect(() => {
    const interval = setInterval(() => setTick((t) => t + 1), ms)
    return () => clearInterval(interval)
  }, [ms])

  return tick
}
