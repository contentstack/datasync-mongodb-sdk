/**
 * Q5: count() and includeCount use the whole filter, not the page.
 * Q6: except() must not change shared default projections.
 * Fake Db only.
 */
import { Contentstack } from '../src'
import { buildData } from './data/fake-data'
import { FakeDb } from './data/fake-db'

const cfg = (extra: any = {}) => ({
  contentStore: {
    collection: { asset: 'contents', entry: 'contents', schema: 'content_types' },
    dbName: 'unit',
    locale: 'en-us',
    ...extra,
  },
})

describe('Q5 counts', () => {
  test('count() is the number of matches, not the page length', async () => {
    const db = new FakeDb(buildData())
    const stack: any = Contentstack.Stack(cfg({ limit: 10 }), db)
    const res: any = await stack.contentType('author').entries().count()
    expect(res.count).toBe(50)
  })

  test('count() honours the user filter', async () => {
    const db = new FakeDb(buildData())
    const stack: any = Contentstack.Stack(cfg({ limit: 10 }), db)
    const res: any = await stack.contentType('author').entries().containedIn('uid', ['a1', 'a2', 'zz']).count()
    expect(res.count).toBe(2)
  })

  test('count() ignores skip and limit', async () => {
    const db = new FakeDb(buildData())
    const stack: any = Contentstack.Stack(cfg(), db)
    const res: any = await stack.contentType('author').entries().limit(3).skip(5).count()
    expect(res.count).toBe(50)
  })

  test('includeCount uses the user filter', async () => {
    const db = new FakeDb(buildData())
    const stack: any = Contentstack.Stack(cfg({ limit: 10 }), db)
    const res: any = await stack.contentType('author').entries().containedIn('uid', ['a1', 'a2', 'a3']).includeCount().find()
    expect(res.entries.length).toBe(3)
    expect(res.count).toBe(3)
  })

  test('includeCount is the total when the page is smaller', async () => {
    const db = new FakeDb(buildData())
    const stack: any = Contentstack.Stack(cfg(), db)
    const res: any = await stack.contentType('author').entries().limit(5).includeCount().find()
    expect(res.entries.length).toBe(5)
    expect(res.count).toBe(50)
  })
})

describe('Q5 more count cases', () => {
  test('count() on assets counts published assets only', async () => {
    const db = new FakeDb(buildData())
    const stack: any = Contentstack.Stack(cfg({ limit: 1 }), db)
    const res: any = await stack.assets().count()
    expect(res.count).toBe(2)
    expect(res.content_type_uid).toBe('assets')
  })

  test('count() with queryReferences() counts the filtered set, not the page', async () => {
    const db = new FakeDb(buildData())
    const stack: any = Contentstack.Stack(cfg({ limit: 2 }), db)
    const res: any = await stack.contentType('author').entries().queryReferences({ title: { $in: ['Author 1', 'Author 2', 'Author 3'] } }).count()
    expect(res.count).toBe(3)
  })

  test('includeCount with queryReferences() is the filtered total', async () => {
    const db = new FakeDb(buildData())
    const stack: any = Contentstack.Stack(cfg({ limit: 2 }), db)
    const res: any = await stack.contentType('author').entries()
      .queryReferences({ title: { $in: ['Author 1', 'Author 2', 'Author 3'] } }).includeCount().find()
    expect(res.entries.length).toBe(2)
    expect(res.count).toBe(3)
  })

  test.each([false, true])('where().count() and where().includeCount() work when countDocuments refuses $where (noCount %p)', async (noCount) => {
    const db = new FakeDb(buildData(), { noCount })
    const stack: any = Contentstack.Stack(cfg({ limit: 5, allowUnsafeWhere: true }), db)
    const res: any = await stack.contentType('author').entries().where('this.uid == "a1" || this.uid == "a2"').count()
    expect(res.count).toBe(2)
    const inc: any = await stack.contentType('author').entries().where('this.uid == "a1"').includeCount().find()
    expect(inc.entries.length).toBe(1)
    expect(inc.count).toBe(1)
    // the refused operator never went to countDocuments
    expect(db.findCalls('en-us.contents', 'countDocuments').length).toBe(0)
    expect(db.calls.some((c) => c.method === (noCount ? 'find' : 'count'))).toBe(true)
  })

  test('a plain filter still uses countDocuments', async () => {
    const db = new FakeDb(buildData())
    const stack: any = Contentstack.Stack(cfg(), db)
    await stack.contentType('author').entries().count()
    expect(db.findCalls('en-us.contents', 'countDocuments').length).toBe(1)
    expect(db.findCalls('en-us.contents', 'count').length).toBe(0)
  })

  test('hasCountUnsafeOperator finds $where, $near and $nearSphere at any depth', () => {
    const { hasCountUnsafeOperator } = require('../src/util')
    expect(hasCountUnsafeOperator({ $and: [{ a: { $near: [1, 2] } }] })).toBe(true)
    expect(hasCountUnsafeOperator({ a: { $nearSphere: {} } })).toBe(true)
    expect(hasCountUnsafeOperator({ $where: 'x' })).toBe(true)
    expect(hasCountUnsafeOperator({ a: { $in: [1] }, b: 'x' })).toBe(false)
  })
})

describe('Q6 except()', () => {
  test('except() on one query does not leak into the next query or the defaults', async () => {
    const db = new FakeDb(buildData())
    const stack: any = Contentstack.Stack(cfg(), db)
    const first: any = await stack.contentType('author').entries().except(['title']).limit(1).find()
    expect(first.entries[0].title).toBeUndefined()
    const second: any = await stack.contentType('author').entries().limit(1).find()
    expect(second.entries[0].title).toBeDefined()
    const other: any = Contentstack.Stack(cfg(), db)
    const third: any = await other.contentType('author').entries().limit(1).find()
    expect(third.entries[0].title).toBeDefined()
  })

  test('two Stacks do not share one config object', () => {
    const a: any = Contentstack.Stack(cfg({ projections: { extra: 0 } }), new FakeDb())
    const b: any = Contentstack.Stack(cfg(), new FakeDb())
    expect(a.contentStore.projections.extra).toBe(0)
    expect(b.contentStore.projections).toEqual({ _content_type_uid: 0, _id: 0 })
    a.contentStore.projections.extra = 0
    const c: any = Contentstack.Stack(cfg(), new FakeDb())
    expect(c.contentStore.projections.extra).toBeUndefined()
  })
})
