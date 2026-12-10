import { describe, expect, it } from 'vitest'
import { formatMoney } from './api'

describe('formatMoney', () => {
  it('formats minor units', () => {
    expect(formatMoney(1999, 'GBP')).toContain('19.99')
  })
})
