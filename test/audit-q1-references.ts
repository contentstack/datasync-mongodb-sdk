/**
 * Q1: include() and includeReferences() must never query with an empty or match-all filter.
 * Runs on a fake Db. No MongoDB.
 */
import { Contentstack } from '../src'
import { buildData } from './data/fake-data'
import { FakeDb } from './data/fake-db'

const baseConfig = () => ({
  contentStore: {
    collection: { asset: 'contents', entry: 'contents', schema: 'content_types' },
    dbName: 'unit',
    locale: 'en-us',
    referenceDepth: 2,
  },
})

const isMatchAll = (filter: any) => {
  const text = JSON.stringify(filter)
  return text.indexOf('"_id"') !== -1 || (filter.$or && filter.$or.length === 0)
}

const uidsOf = (c) => c.filter.$or.map((i) => i.uid)

// every call after the main query is a reference or schema lookup: it must carry a non empty $or of real uids
const checkFilters = (db: FakeDb) => {
  const finds = db.findCalls().slice(1).filter((c) => {
    const or = c.filter && c.filter.$or
    return !Array.isArray(or) || or.length === 0 || isMatchAll(c.filter)
      || !or.every((i) => typeof i.uid === 'string' && typeof i._content_type_uid === 'string')
  })
  // schema lookups by findOne: a string uid and the schema type, so an entry can never match
  const ones = db.findCalls(undefined, 'findOne').filter((c) => typeof c.filter.uid !== 'string'
    || c.filter._content_type_uid !== '_content_types')

  return [...finds, ...ones]
}

// most rows any reference or schema lookup returned (old code: the whole collection)
const maxReturned = (db: FakeDb) => Math.max(0, ...db.findCalls().slice(1).map((c) => c.returned || 0))

describe('Q1 reference collection', () => {
  beforeAll(() => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined)
  })

  test('no find call carries a match-all filter (include and includeReferences)', async () => {
    for (const mode of ['include', 'includeReferences']) {
      const db = new FakeDb(buildData())
      const stack: any = Contentstack.Stack(baseConfig(), db)
      const q = stack.contentType('blog').entries().query({ uid: 'b0' })
      await (mode === 'include' ? q.include(['author']) : q.includeReferences()).find()
      const matchAll = db.findCalls().filter((c) => c.filter.$or && JSON.stringify(c.filter).indexOf('"_id"') !== -1)
      expect({ mode, matchAll: matchAll.map((c) => c.collection) }).toEqual({ mode, matchAll: [] })
      expect({ mode, rows: maxReturned(db) }).toEqual({ mode, rows: expect.any(Number) })
      expect(maxReturned(db)).toBeLessThanOrEqual(2)
    }
  })

  test('include() loads only the referenced entries', async () => {
    const db = new FakeDb(buildData())
    const stack: any = Contentstack.Stack(baseConfig(), db)
    const res: any = await stack.contentType('blog').entries().query({ uid: 'b0' }).include(['author']).find()
    expect(res.entries[0].author[0].title).toBe('Author 1')
    expect(checkFilters(db)).toEqual([])
    expect(maxReturned(db)).toBeLessThanOrEqual(2)
    const entryFinds = db.findCalls('en-us.contents')
    const loaded = entryFinds.slice(1)
    expect(loaded.length).toBeGreaterThan(0)
    loaded.forEach((c) => uidsOf(c).forEach((u) => expect(['a1', 'asset1']).toContain(u)))
    // the schema lookup names the one content type, it is not a match-all
    const schemaFinds = db.findCalls('en-us.content_types')
    schemaFinds.forEach((c) => expect(JSON.stringify(c.filter)).not.toContain('"_id"'))
    schemaFinds.forEach((c) => expect(c.filter.$or.length).toBeLessThanOrEqual(1))
  })

  test('include() with no references present never queries the locale collection again', async () => {
    const db = new FakeDb(buildData())
    const stack: any = Contentstack.Stack(baseConfig(), db)
    await stack.contentType('blog').entries().query({ uid: 'b3' }).include(['author']).find()
    expect(db.findCalls('en-us.contents').length).toBe(1)
    expect(checkFilters(db)).toEqual([])
  })

  test('includeReferences() loads only the referenced entries', async () => {
    const db = new FakeDb(buildData())
    const stack: any = Contentstack.Stack(baseConfig(), db)
    const res: any = await stack.contentType('blog').entries().query({ uid: 'b0' }).includeReferences().find()
    expect(res.entries[0].author[0].title).toBe('Author 1')
    expect(checkFilters(db)).toEqual([])
    expect(maxReturned(db)).toBeLessThanOrEqual(2)
    db.findCalls('en-us.contents').slice(1).forEach((c) => uidsOf(c).forEach((u) => expect(['a1', 'asset1']).toContain(u)))
  })

  test('includeReferences() with no references present never queries the locale collection again', async () => {
    const db = new FakeDb(buildData())
    const stack: any = Contentstack.Stack(baseConfig(), db)
    await stack.contentType('blog').entries().query({ uid: 'b3' }).includeReferences().find()
    expect(db.findCalls('en-us.contents').length).toBe(1)
    expect(checkFilters(db)).toEqual([])
  })

  test('three levels deep: every level filter carries the collected uids', async () => {
    const data = buildData()
    // blog -> author a1 -> editor e1 -> editor e2
    data['en-us.contents'].find((d) => d.uid === 'a1' && d._content_type_uid === 'author').boss = [{ _content_type_uid: 'author', uid: 'a2' }]
    data['en-us.contents'].find((d) => d.uid === 'a2' && d._content_type_uid === 'author').boss = [{ _content_type_uid: 'author', uid: 'a3' }]
    data['en-us.content_types'].find((s) => s.uid === 'author')._references = { boss: 'author' }
    const db = new FakeDb(data)
    const stack: any = Contentstack.Stack(baseConfig(), db)
    const res: any = await stack.contentType('blog').entries().query({ uid: 'b0' }).includeReferences(3).find()
    const a1 = res.entries[0].author[0]
    expect(a1.boss[0].uid).toBe('a2')
    expect(a1.boss[0].boss[0].uid).toBe('a3')
    expect(checkFilters(db)).toEqual([])
    expect(maxReturned(db)).toBeLessThanOrEqual(2)
    db.findCalls('en-us.contents').slice(1).forEach((c) => uidsOf(c).forEach((u) => expect(['a1', 'a2', 'a3', 'asset1']).toContain(u)))
  })

  test('assets are bound without a match-all filter', async () => {
    const db = new FakeDb(buildData())
    const stack: any = Contentstack.Stack(baseConfig(), db)
    const res: any = await stack.contentType('blog').entries().query({ uid: 'b0' }).include(['author']).find()
    expect(res.entries[0].cover.filename).toBe('one.png')
    expect(checkFilters(db)).toEqual([])
  })

  test('a single object stub with a non string uid does not reject the find and is left as it was', async () => {
    for (const mode of ['include', 'includeReferences']) {
      for (const stub of [{ _content_type_uid: 'author', uid: 5 }, { _content_type_uid: 'author' }]) {
        const data = buildData()
        const blog = data['en-us.contents'].find((d) => d.uid === 'b0' && d._content_type_uid === 'blog')
        blog.author = { ...stub }
        const db = new FakeDb(data)
        const stack: any = Contentstack.Stack(baseConfig(), db)
        const q = stack.contentType('blog').entries().query({ uid: 'b0' })
        const res: any = await (mode === 'include' ? q.include(['author']) : q.includeReferences()).find()
        expect(res.entries.length).toBe(1)
        expect(res.entries[0].author).toEqual(stub)
        expect(checkFilters(db)).toEqual([])
      }
    }
  })

  test('one bad reference stub (no uid, non string uid) does not reject the whole find', async () => {
    for (const mode of ['include', 'includeReferences']) {
      const data = buildData()
      const blog = data['en-us.contents'].find((d) => d.uid === 'b0' && d._content_type_uid === 'blog')
      blog.author = [
        { _content_type_uid: 'author' },
        { _content_type_uid: 'author', uid: 5 },
        { _content_type_uid: 'author', uid: 'a1' },
      ]
      const db = new FakeDb(data)
      const stack: any = Contentstack.Stack(baseConfig(), db)
      const q = stack.contentType('blog').entries().query({ uid: 'b0' })
      const res: any = await (mode === 'include' ? q.include(['author']) : q.includeReferences()).find()
      expect(res.entries.length).toBe(1)
      expect(res.entries[0].author.some((a) => a && a.uid === 'a1' && a.title === 'Author 1')).toBe(true)
      // same result as master: the first stub is kept, the stub with a non string uid is an empty slot (JSON null)
      const arr = res.entries[0].author
      expect(arr.length).toBe(3)
      expect(1 in arr).toBe(false)
      expect(JSON.parse(JSON.stringify(arr))[1]).toBeNull()
      expect(arr[0]).toEqual({ _content_type_uid: 'author' })
      expect(arr[2].uid).toBe('a1')
      expect(checkFilters(db)).toEqual([])
    }
  })
})
