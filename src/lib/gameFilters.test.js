import { describe, expect, it } from 'vitest'
import { CATALOG_VIEWS, readCatalogView } from './gameFilters'

describe('catalog views', () => {
  it('reads every stored view back and defaults anything else to compact', () => {
    for (const v of CATALOG_VIEWS) expect(readCatalogView(v)).toBe(v)
    expect(readCatalogView(null)).toBe('compact')
    expect(readCatalogView('huge')).toBe('compact')
  })

  it('falls back to compact for the retired large view', () => {
    expect(readCatalogView('large')).toBe('compact')
  })
})
