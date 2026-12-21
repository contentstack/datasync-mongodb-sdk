/**
 * Review findings RQ-1 to RQ-12 (phase 3). Fake Db only, no MongoDB.
 */
import { Contentstack } from '../src'
import { buildData } from './data/fake-data'
import { FakeDb } from './data/fake-db'

const cfg = (store: any = {}) => ({
  contentStore: {
    dbName: 'unit',
    locale: 'en-us',
    ...store,
  },
})
const make = (store: any = {}, data: any = buildData(), opts: any = {}) => {
  const db = new FakeDb(data, opts)

  return { db, stack: Contentstack.Stack(cfg(store), db) as any }
}
const modes = [true, false]

describe('RQ-4 find(query) with no earlier .query()', () => {
  test.each(modes)('find(query) uses its argument (compat %p)', async (compat) => {
    const { db, stack } = make({ backwardCompatibility: compat })
    const res: any = await stack.contentType('author').entries().find({ uid: 'a3' })
    expect(res.entries.length).toBe(1)
    expect(res.entries[0].uid).toBe('a3')
    expect(db.calls[0].filter).toEqual({ $and: [{ uid: 'a3' }, { _content_type_uid: 'author', locale: 'en-us' }] })
  })

  test.each(modes)('count(query), findOne(query) and fetch(query) use their argument (compat %p)', async (compat) => {
    const { stack } = make({ backwardCompatibility: compat })
    const count: any = await stack.contentType('author').entries().count({ uid: 'a3' })
    expect(count.count).toBe(1)
    const one: any = await stack.contentType('author').entries().findOne({ uid: 'a4' })
    expect(one.entry.uid).toBe('a4')
    const fetched: any = await stack.contentType('author').entries().fetch({ uid: 'a5' })
    expect(fetched.entry.uid).toBe('a5')
  })

  test('the caller object is not changed by later calls', async () => {
    const { stack } = make()
    const mine: any = { uid: 'a3' }
    await stack.contentType('author').entries().containedIn('title', ['Author 3']).find(mine)
    expect(mine).toEqual({ uid: 'a3' })
    await stack.contentType('author').entries().find(mine)
    expect(mine).toEqual({ uid: 'a3' })
  })
})

describe('RQ-1 code operators in a query object, both modes', () => {
  const bad: any = [
    ['string $where', { $where: 'sleep(1000)' }],
    ['$where in $or', { $or: [{ a: 1 }, { $where: 'x' }] }],
    ['$where in $and', { $and: [{ $where: 'x' }] }],
    ['$where in $nor', { $nor: [{ $where: 'x' }] }],
    ['$where in $elemMatch', { tags: { $elemMatch: { $where: 'x' } } }],
    ['$where in an array of arrays', { $or: [[{ $where: 'x' }]] }],
    ['function $where', { $where() { return true } }],
    ['$function', { $expr: { $function: { body: 'x', args: [], lang: 'js' } } }],
    ['$accumulator', { a: { $accumulator: {} } }],
    ['$mapReduce', { $mapReduce: {} }],
    ['mapReduce', { mapReduce: 'x' }],
  ]
  const entries = (stack) => stack.contentType('blog').entries()

  describe.each(modes)('compat %p', (compat) => {
    test.each(bad)('%s is refused by query(), queryReferences(), find(), findOne(), count(), fetch()', async (_n, q) => {
      const { db, stack } = make({ backwardCompatibility: compat })
      expect(() => entries(stack).query(q)).toThrow('not allowed')
      expect(() => entries(stack).queryReferences(q)).toThrow('not allowed')
      await expect(entries(stack).find(q)).rejects.toThrow('not allowed')
      await expect(entries(stack).findOne(q)).rejects.toThrow('not allowed')
      await expect(entries(stack).fetch(q)).rejects.toThrow('not allowed')
      await expect(entries(stack).count(q)).rejects.toThrow('not allowed')
      expect(db.calls.length).toBe(0)
    })

    test('and() and or() with a code operator are refused at find()', async () => {
      const { db, stack } = make({ backwardCompatibility: compat })
      await expect(entries(stack).and([{ $where: 'x' }]).find()).rejects.toThrow('not allowed')
      await expect(entries(stack).or([{ $where: 'x' }]).find()).rejects.toThrow('not allowed')
      expect(db.calls.length).toBe(0)
    })

    test('a string $where never runs through sift in queryReferences()', async () => {
      const { stack } = make({ backwardCompatibility: compat })
      const marker = 'sift_ran_' + Date.now()
      ;(global as any)[marker] = false
      expect(() => entries(stack).queryReferences({ $where: `global.${marker} = true` })).toThrow('not allowed')
      expect((global as any)[marker]).toBe(false)
    })

    test('a queryReferences object changed after it was set is checked again at find()', async () => {
      const { stack } = make({ backwardCompatibility: compat })
      const refs: any = { title: 'x' }
      const q = entries(stack).queryReferences(refs)
      refs.$where = 'this.a == 1'
      await expect(q.find()).rejects.toThrow('not allowed')
    })

    test('nesting is checked to a bounded depth: deeper than 64 is refused', () => {
      const { stack } = make({ backwardCompatibility: compat })
      let deep: any = { $where: 'x' }
      for (let i = 0; i < 100; i++) { deep = { $and: [deep] } }
      expect(() => entries(stack).query(deep)).toThrow('not allowed')
      let ok: any = { a: 1 }
      for (let i = 0; i < 10; i++) { ok = { $and: [ok] } }
      expect(() => entries(stack).query(ok)).not.toThrow()
    })

    test('ordinary values still pass', () => {
      const { ObjectId, Long, Decimal128, Timestamp } = require('mongodb')
      const { stack } = make({ backwardCompatibility: compat })
      expect(() => entries(stack).query({
        a: new Date(), b: /x/i, c: new ObjectId(), d: Long.fromNumber(1), e: Decimal128.fromString('1'),
        f: new Timestamp({ t: 1, i: 1 }), g: [1, 'a', null, { $in: [1] }], h: { $regex: 'abc', $options: 'i' },
      })).not.toThrow()
    })
  })
})

describe('RQ-2 the scope is always applied', () => {
  test.each(modes)('a user query cannot replace content type, locale or uid (compat %p)', async (compat) => {
    const { stack } = make({ backwardCompatibility: compat })
    // SDK-2: replacing the scope is refused with an error (it was narrowed in silence before)
    await expect(stack.contentType('blog').entries()
      .query({ _content_type_uid: { $exists: false }, locale: { $exists: false } }).find()).rejects.toThrow('cannot replace')
    await expect(stack.contentType('blog').entries().query({ _content_type_uid: 'author' }).find())
      .rejects.toThrow('cannot replace')
  })

  test.each(modes)('RQ-9: entry(uid) cannot be replaced by a later query (compat %p)', async (compat) => {
    const { stack } = make({ backwardCompatibility: compat }, buildData(compat ? 'en-us.content_types' : 'en-us.contents'))
    const res: any = await stack.contentType('blog').entry('b1').query({ uid: { $exists: true } }).find()
    expect(res.entry.uid).toBe('b1')
    const none: any = await stack.contentType('blog').entry('b1').query({ uid: 'b2' }).find()
    expect(none.entry).toBeUndefined()
    const asset: any = await stack.asset('asset1').query({ uid: { $exists: true } }).find()
    expect(asset.asset.uid).toBe('asset1')
    const schema: any = await stack.schema('blog').query({ uid: { $exists: true } }).find()
    expect(schema.content_type.uid).toBe('blog')
  })

  test('getQuery() still shows the uid of entry(uid)', () => {
    const { stack } = make()
    expect(stack.contentType('blog').entry('b1').getQuery().query).toEqual({ uid: 'b1' })
  })
})

describe('RQ-3 queryReferences() cap', () => {
  test('compat false: more documents than the cap is an error, one more than the cap is read', async () => {
    const { db, stack } = make({ backwardCompatibility: false, allowReferenceRegex: true, maxReferenceResults: 10 })
    await expect(stack.contentType('author').entries().queryReferences({ title: /Author/ }).find())
      .rejects.toThrow('maxReferenceResults')
    expect(db.calls[0].limit).toBe(11)
  })

  test('compat false: the default cap is 100000, a small type works', async () => {
    const { db, stack } = make({ backwardCompatibility: false })
    const res: any = await stack.contentType('blog').entries().queryReferences({ title: 'Blog 1' }).find()
    expect(res.entries.length).toBe(1)
    expect(db.calls[0].limit).toBe(100001)
  })

  test('compat true: no limit by default, an explicit option works, 0 turns the cap off', async () => {
    const free = make()
    const all: any = await free.stack.contentType('author').entries().queryReferences({ title: /Author/ }).limit(60).find()
    expect(all.entries.length).toBe(50)
    expect(free.db.calls[0].limit).toBeUndefined()
    const capped = make({ maxReferenceResults: 10 })
    await expect(capped.stack.contentType('author').entries().queryReferences({ title: /Author/ }).find())
      .rejects.toThrow('maxReferenceResults')
    const off = make({ backwardCompatibility: false, allowReferenceRegex: true, maxReferenceResults: 0 })
    await off.stack.contentType('author').entries().queryReferences({ title: /Author/ }).find()
    expect(off.db.calls[0].limit).toBeUndefined()
  })
})

describe('RQ-5 time limit and regex length', () => {
  const touchedAll = async (stack) => {
    await stack.contentType('blog').entries().includeReferences(2).includeContentType().includeCount().find()
    await stack.contentType('blog').entries().count()
  }

  test('compat false: maxTimeMS 30000 on find, count and findOne, and on the reference reads', async () => {
    const { db, stack } = make({ backwardCompatibility: false })
    jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    await touchedAll(stack)
    ;(console.warn as any).mockRestore()
    expect(db.calls.length).toBeGreaterThan(3)
    expect(db.calls.map((c) => c.method)).toEqual(expect.arrayContaining(['find', 'findOne', 'countDocuments']))
    db.calls.forEach((c) => expect(c.options && c.options.maxTimeMS).toBe(30000))
  })

  test('compat true: no maxTimeMS by default, an explicit option is used', async () => {
    const plain = make()
    await plain.stack.contentType('blog').entries().includeContentType().find()
    plain.db.calls.forEach((c) => expect(c.options && c.options.maxTimeMS).toBeUndefined())
    const timed = make({ maxTimeMS: 500 })
    await timed.stack.contentType('blog').entries().includeContentType().count()
    await timed.stack.contentType('blog').entries().includeContentType().find()
    timed.db.calls.forEach((c) => expect(c.options.maxTimeMS).toBe(500))
    const off = make({ backwardCompatibility: false, maxTimeMS: 0 })
    await off.stack.contentType('blog').entries().find()
    expect(off.db.calls[0].options && off.db.calls[0].options.maxTimeMS).toBeUndefined()
  })

  test('compat false: a $regex or RegExp longer than 256 is refused everywhere', async () => {
    const { db, stack } = make({ backwardCompatibility: false })
    const long = 'a'.repeat(257)
    const entries = () => stack.contentType('blog').entries()
    expect(() => entries().regex('title', long)).toThrow('maxRegexLength')
    expect(() => entries().query({ title: { $regex: long } })).toThrow('maxRegexLength')
    expect(() => entries().query({ $or: [{ title: { $regex: long } }] })).toThrow('maxRegexLength')
    expect(() => entries().query({ title: new RegExp(long) })).toThrow('maxRegexLength')
    expect(() => entries().queryReferences({ title: { $regex: long } })).toThrow('maxRegexLength')
    await expect(entries().find({ title: { $regex: long } })).rejects.toThrow('maxRegexLength')
    expect(() => entries().regex('title', 'a'.repeat(256))).not.toThrow()
    expect(db.calls.length).toBe(0)
  })

  test('compat true: no length limit by default, an explicit maxRegexLength is used', () => {
    const { stack } = make()
    const long = 'a'.repeat(5000)
    expect(() => stack.contentType('blog').entries().regex('title', long)).not.toThrow()
    expect(() => stack.contentType('blog').entries().query({ title: { $regex: long } })).not.toThrow()
    const small = make({ maxRegexLength: 10 }).stack
    expect(() => small.contentType('blog').entries().regex('title', 'a'.repeat(11))).toThrow('maxRegexLength')
    expect(() => small.contentType('blog').entries().query({ t: { $regex: 'a'.repeat(11) } })).toThrow('maxRegexLength')
  })

  test('the limit options must be non negative integers', () => {
    ;['maxTimeMS', 'maxReferenceResults', 'maxReferenceDepth', 'maxRegexLength'].forEach((name) => {
      expect(() => make({ [name]: -1 })).toThrow(name)
      expect(() => make({ [name]: 1.5 })).toThrow(name)
      expect(() => make({ [name]: '5' })).toThrow(name)
      expect(() => make({ [name]: 0 })).not.toThrow()
    })
  })
})

describe('RQ-6 includeReferences depth', () => {
  test('compat false: an integer from 0 to 10 only', () => {
    const { stack } = make({ backwardCompatibility: false })
    jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    const entries = () => stack.contentType('blog').entries()
    expect(() => entries().includeReferences(11)).toThrow('0 to 10')
    expect(() => entries().includeReferences(1e9)).toThrow('0 to 10')
    expect(() => entries().includeReferences(-1)).toThrow('0 to 10')
    expect(() => entries().includeReferences(1.5)).toThrow('0 to 10')
    expect(() => entries().includeReferences(10)).not.toThrow()
    ;(console.warn as any).mockRestore()
  })

  test('NaN is refused in both modes, other depths are not limited in compat mode', () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    const { stack } = make()
    expect(() => stack.contentType('blog').entries().includeReferences(NaN)).toThrow('Invalid depth')
    expect(() => stack.contentType('blog').entries().includeReferences(1000)).not.toThrow()
    const limited = make({ maxReferenceDepth: 3 }).stack
    expect(() => limited.contentType('blog').entries().includeReferences(4)).toThrow('0 to 3')
    ;(console.warn as any).mockRestore()
  })

  test.each(modes)('Infinity is refused in both modes, so a cycle cannot loop for ever (compat %p)', async (compat) => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    const { stack } = make({ backwardCompatibility: compat }, {
      'en-us.contents': [], 'en-us.content_types': [],
    })
    expect(() => stack.contentType('node').entries().includeReferences(Infinity)).toThrow('Invalid depth')
    expect(() => stack.contentType('node').entries().includeReferences(-Infinity)).toThrow('Invalid depth')
    ;(console.warn as any).mockRestore()
  })

  test('the default referenceDepth from the config is checked too', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    const { stack } = make({ backwardCompatibility: false, referenceDepth: 50 })
    await expect(stack.contentType('blog').entries().includeReferences().find()).rejects.toThrow('0 to 10')
    ;(console.warn as any).mockRestore()
  })

  test('the slow warning is printed once per process', () => {
    jest.resetModules()
    const fresh = require('../src')
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    const stack = fresh.Contentstack.Stack(cfg(), new FakeDb(buildData()))
    stack.contentType('blog').entries().includeReferences()
    stack.contentType('blog').entries().includeReferences()
    expect(warn.mock.calls.filter((c) => String(c[0]).includes('includeReferences')).length).toBe(1)
    warn.mockRestore()
  })
})

describe('cyclic references (characterisation, no visited set)', () => {
  const cyc = () => ({
    'en-us.contents': [
      { _content_type_uid: 'node', locale: 'en-us', uid: 'n1', title: 'one', updated_at: '1',
        next: [{ _content_type_uid: 'node', uid: 'n2' }] },
      { _content_type_uid: 'node', locale: 'en-us', uid: 'n2', title: 'two', updated_at: '0',
        next: [{ _content_type_uid: 'node', uid: 'n1' }] },
    ],
    'en-us.content_types': [
      { _content_type_uid: '_content_types', locale: 'en-us', uid: 'node', _references: { next: 'node' }, _assets: {} },
    ],
  })

  test('a cycle ends at the depth, it is expanded again inside itself until then', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    const { stack } = make({}, cyc())
    const res: any = await stack.contentType('node').entries().entry('n1').includeReferences(3).find()
    // depth 3 re-expands n1 inside itself. A visited set would change this output, so none was added (see the report).
    const n = (uid, title, updated, next) => ({ locale: 'en-us', next, title, uid, updated_at: updated })
    const stub = [{ _content_type_uid: 'node', uid: 'n2' }]
    expect(res.entry).toEqual(n('n1', 'one', '1', [n('n2', 'two', '0', [n('n1', 'one', '1', [n('n2', 'two', '0',
      [n('n1', 'one', '1', stub)])])])]))
    ;(console.warn as any).mockRestore()
  })
})

describe('connect() warnings', () => {
  const { MongoClient } = require('mongodb')
  afterEach(() => jest.restoreAllMocks())
  const connectWith = async (store: any) => {
    jest.spyOn(MongoClient.prototype, 'connect').mockResolvedValue(undefined as any)
    jest.spyOn(MongoClient.prototype, 'db').mockReturnValue({} as any)
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    await (Contentstack.Stack({ contentStore: { dbName: 'unit', ...store } }) as any).connect()

    return warn.mock.calls.map((c) => String(c[0]))
  }

  test('compat true: one warning that names the limits that are not set', async () => {
    const warnings = await connectWith({})
    expect(warnings.length).toBe(1)
    ;['maxTimeMS', 'maxReferenceResults', 'maxReferenceDepth', 'maxRegexLength'].forEach((n) => expect(warnings[0]).toContain(n))
  })

  test('compat true: only the missing limits are named, none when all are set', async () => {
    const some = await connectWith({ maxTimeMS: 1000, maxRegexLength: 10 })
    expect(some.length).toBe(1)
    expect(some[0]).not.toContain('maxTimeMS')
    expect(some[0]).toContain('maxReferenceDepth')
  })

  test('compat false: no limit warning with the strict defaults', async () => {
    expect(await connectWith({ backwardCompatibility: false })).toEqual([])
  })

  test('RQ-12: weak TLS options in the options or in the URL give a warning with names only', async () => {
    const warnings = await connectWith({
      backwardCompatibility: false,
      options: { tlsAllowInvalidCertificates: true },
      url: 'mongodb://user:SECRET@127.0.0.1:1/db?tlsAllowInvalidHostnames=true&retryWrites=true',
    })
    expect(warnings.length).toBe(1)
    expect(warnings[0]).toContain('tlsAllowInvalidCertificates')
    expect(warnings[0]).toContain('tlsAllowInvalidHostnames')
    expect(warnings[0]).not.toContain('SECRET')
  })

  test('RQ-11: a bad url never appears in the error', async () => {
    const stack: any = Contentstack.Stack({ contentStore: { dbName: 'unit', url: ['mongodb://u:SECRET@h/db'] } })
    const error: any = await stack.connect().catch((e) => e)
    expect(String(error.message)).not.toContain('SECRET')
    expect(String(error.message)).toContain('non empty string')
  })
})

describe('low findings', () => {
  test('RQ-12: an option that is set to false does not warn', () => {
    const { warnWeakConnectionOptions } = require('../src/util')
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    expect(warnWeakConnectionOptions('mongodb://h/db', { tlsInsecure: false, tlsAllowInvalidCertificates: false })).toEqual([])
    expect(warnWeakConnectionOptions('mongodb://h/db?tlsInsecure=false', {})).toEqual([])
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })

  test.each(modes)('RQ-7: language() takes letters, digits, - and _ only (compat %p)', (compat) => {
    const { stack } = make({ backwardCompatibility: compat })
    const e = () => stack.contentType('blog').entries()
    expect(() => e().language('es-es')).not.toThrow()
    expect(() => e().language('zh_CN')).not.toThrow()
    ;['other-app.private', 'system.x', '', 'a b', '$x', 'a'.repeat(65)].forEach((bad) => {
      expect(() => e().language(bad)).toThrow('language')
    })
  })

  test.each(modes)('RQ-8: limit() and skip() take integers only (compat %p)', (compat) => {
    const { stack } = make({ backwardCompatibility: compat })
    const e = () => stack.contentType('blog').entries()
    ;[1.5, Infinity, NaN, -1, '5'].forEach((bad) => {
      expect(() => e().limit(bad)).toThrow('limit')
      expect(() => e().skip(bad)).toThrow('skip')
    })
    expect(() => e().limit(5).skip(2)).not.toThrow()
  })

  test.each(modes)('RQ-10: a sort key that starts with $ is refused (compat %p)', (compat) => {
    const { stack } = make({ backwardCompatibility: compat })
    expect(() => stack.contentType('blog').entries().ascending('$natural')).toThrow('$')
    expect(() => stack.contentType('blog').entries().descending('$natural')).toThrow('$')
    expect(() => stack.contentType('blog').entries().ascending('title')).not.toThrow()
  })

  test('tags() does not change the caller array', async () => {
    const { stack } = make()
    const mine: any[] = ['a', 5, null, 'b']
    stack.contentType('blog').entries().tags(mine)
    expect(mine).toEqual(['a', 5, null, 'b'])
  })

  test('include() without a usable argument is a clear error', () => {
    const { stack } = make()
    ;[undefined, null, 5, {}].forEach((bad: any) => {
      expect(() => stack.contentType('blog').entries().include(bad)).toThrow('Invalid reference field path')
    })
    expect(() => stack.contentType('blog').entries().include([])).toThrow('Invalid reference field path')
    expect(() => stack.contentType('blog').entries().include('author')).not.toThrow()
  })

  test('findOne() and fetch() read one document', async () => {
    const { db, stack } = make()
    await stack.contentType('author').entries().findOne()
    await stack.contentType('author').entries().fetch()
    expect(db.calls.filter((c) => c.method === 'find').map((c) => c.limit)).toEqual([1, 1])
    const lim = make()
    await lim.stack.contentType('author').entries().limit(7).findOne()
    expect(lim.db.calls[0].limit).toBe(7)
  })

  test('include(path) matches a whole path or a dotted prefix, not a longer field name', async () => {
    const data: any = buildData()
    data['en-us.contents'].forEach((d) => { if (d.uid === 'b0') { d.author_bio = [{ _content_type_uid: 'author', uid: 'a2' }] } })
    data['en-us.content_types'].find((d) => d.uid === 'blog')._references = { author: 'author', author_bio: 'author' }
    const { stack } = make({}, data)
    const res: any = await stack.contentType('blog').entries().entry('b0').include(['author']).find()
    expect(res.entry.author[0].title).toBe('Author 1')
    // author_bio is not included by the path `author`
    expect(res.entry.author_bio[0]).toEqual({ _content_type_uid: 'author', uid: 'a2' })
  })
})
