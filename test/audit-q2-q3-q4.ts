/**
 * Q2 query operators and scope, Q3 maximum limit, Q4 schema collection,
 * and the backwardCompatibility option. Fake Db only.
 */
import { Contentstack } from '../src'
import { config as defaults } from '../src/config'
import { buildData } from './data/fake-data'
import { FakeDb } from './data/fake-db'

const cfg = (store: any = {}) => ({
  contentStore: {
    dbName: 'unit',
    locale: 'en-us',
    ...store,
  },
})

describe('backwardCompatibility option', () => {
  test('defaults to true', () => {
    const stack: any = Contentstack.Stack(cfg(), new FakeDb())
    expect(stack.contentStore.backwardCompatibility).toBe(true)
    expect(defaults.contentStore.backwardCompatibility).toBe(true)
  })

  test('an explicit false survives the merge, the child stacks and does not leak', () => {
    const stack: any = Contentstack.Stack(cfg({ backwardCompatibility: false }), new FakeDb())
    expect(stack.contentStore.backwardCompatibility).toBe(false)
    expect(stack.contentType('blog').contentStore.backwardCompatibility).toBe(false)
    expect(defaults.contentStore.backwardCompatibility).toBe(true)
    const next: any = Contentstack.Stack(cfg(), new FakeDb())
    expect(next.contentStore.backwardCompatibility).toBe(true)
  })
})

describe('Q2 user query objects', () => {
  const dangerous: any = [
    ['$where', { $where: 'sleep(1000)' }],
    ['$function', { $expr: { $function: { body: 'x', args: [], lang: 'js' } } }],
    ['$accumulator', { $and: [{ a: { $accumulator: {} } }] }],
    ['mapReduce', { mapReduce: 'x' }],
    ['$mapReduce', { $or: [{ $mapReduce: {} }] }],
    ['$out', { a: { $out: 'x' } }],
    ['$merge', { a: [{ $merge: { into: 'x' } }] }],
  ]

  const nest = (levels: number, leaf: any) => {
    let q: any = leaf
    for (let i = 0; i < levels; i++) {
      q = { $and: [q] }
    }
    return q
  }

  // the code operators are refused in every mode (changed in 2.0.0). $out and $merge only with backwardCompatibility false.
  const codeOperators = dangerous.filter(([name]) => !['$out', '$merge'].includes(name))
  const writeOperators = dangerous.filter(([name]) => ['$out', '$merge'].includes(name))

  test.each(codeOperators)('compat true: %s is refused too (closed in both modes)', async (_name, bad) => {
    const db = new FakeDb(buildData())
    const stack: any = Contentstack.Stack(cfg(), db)
    expect(() => stack.contentType('blog').entries().query(bad)).toThrow('not allowed')
    expect(() => stack.contentType('blog').entries().queryReferences(bad)).toThrow('not allowed')
    await expect(stack.contentType('blog').entries().find(bad)).rejects.toThrow('not allowed')
    expect(db.calls.length).toBe(0)
  })

  test.each(writeOperators)('compat true: %s still reaches MongoDB unchanged (only refused with false)', async (name, bad) => {
    const db = new FakeDb(buildData())
    const stack: any = Contentstack.Stack(cfg(), db)
    const q = stack.contentType('blog').entries().query(bad)
    try { await q.find() } catch (e) { /* sift may reject the operator, the filter was still sent */ }
    expect(JSON.stringify(db.calls[0].filter)).toContain(name)
  })

  test.each(dangerous)('compat false: %s is rejected', async (_name, bad) => {
    const db = new FakeDb(buildData())
    const stack: any = Contentstack.Stack(cfg({ backwardCompatibility: false }), db)
    expect(() => stack.contentType('blog').entries().query(bad)).toThrow('not allowed')
    expect(db.calls.length).toBe(0)
  })

  test('compat false: a bad operator hidden 33 and 100 levels deep is rejected (fails closed at the depth limit)', async () => {
    const stack: any = Contentstack.Stack(cfg({ backwardCompatibility: false }), new FakeDb(buildData()))
    for (const levels of [10, 31, 32, 33, 40, 100, 500]) {
      const deep = nest(levels, { $where: 'x' })
      expect(() => stack.contentType('blog').entries().query(deep)).toThrow('not allowed')
      expect(() => stack.contentType('blog').entries().queryReferences(deep)).toThrow('not allowed')
    }
    // a clean query that is too deep is also refused, never passed on
    expect(() => stack.contentType('blog').entries().query(nest(200, { a: 1 }))).toThrow('too deep')
    expect(() => stack.contentType('blog').entries().query(nest(5, { a: 1 }))).not.toThrow()
  })

  test('compat false: a bad operator inside .and() / .or() is rejected at find()', async () => {
    const db = new FakeDb(buildData())
    const stack: any = Contentstack.Stack(cfg({ backwardCompatibility: false }), db)
    await expect(stack.contentType('blog').entries().and([{ $where: 'x' }]).find()).rejects.toThrow('not allowed')
    await expect(stack.contentType('blog').entries().or([{ a: { $function: {} } }]).find()).rejects.toThrow('not allowed')
    expect(db.calls.length).toBe(0)
  })

  test('compat false: functions and Maps in a query are refused (toBSON can hide an operator)', () => {
    const stack: any = Contentstack.Stack(cfg({ backwardCompatibility: false }), new FakeDb())
    expect(() => stack.contentType('blog').entries().query({ a: { toBSON: () => ({ $where: 'x' }) } })).toThrow('not allowed')
    expect(() => stack.contentType('blog').entries().query({ a: new Map([['$where', 'x']]) })).toThrow('not allowed')
    expect(() => stack.contentType('blog').entries().query({ a: new Date(), b: /x/i, c: [1, 'a', null] })).not.toThrow()
  })

  test('compat false: toBSON on the prototype chain, a class instance and getters are refused', async () => {
    const db = new FakeDb(buildData())
    const stack: any = Contentstack.Stack(cfg({ backwardCompatibility: false }), db)
    const inherited: any = Object.create({ toBSON() { return { $where: 'x' } } })
    inherited.a = 1
    class Sneaky { public a = 1; public toBSON() { return { $where: 'x' } } }
    expect(() => stack.contentType('blog').entries().query(inherited)).toThrow('not allowed')
    expect(() => stack.contentType('blog').entries().query({ a: new Sneaky() })).toThrow('not allowed')
    expect(() => stack.contentType('blog').entries().queryReferences(inherited)).toThrow('not allowed')
    // a getter can answer differently each time it is read
    let reads = 0
    const getter = { get a() { return (++reads < 3) ? 'a' : { $where: 'x' } } }
    expect(() => stack.contentType('blog').entries().query(getter)).toThrow('not allowed')
    const nested = { $and: [{ get b() { return 'b' } }] }
    expect(() => stack.contentType('blog').entries().query(nested)).toThrow('not allowed')
    expect(db.calls.length).toBe(0)
  })

  test('compat false: a queryReferences object changed after it was set is checked again at find()', async () => {
    const db = new FakeDb(buildData())
    const stack: any = Contentstack.Stack(cfg({ backwardCompatibility: false }), db)
    const refs: any = { title: 'x' }
    const q = stack.contentType('blog').entries().queryReferences(refs)
    refs.$where = 'this.a == 1'
    await expect(q.find()).rejects.toThrow('not allowed')
  })

  describe('B-F1 arrays and Proxy objects', () => {
    const strict = () => Contentstack.Stack(cfg({ backwardCompatibility: false }), new FakeDb(buildData())) as any

    test('an accessor on an array index is refused, also when it answers clean first', () => {
      const arr: any = [{ a: 1 }]
      let reads = 0
      Object.defineProperty(arr, 0, { get() { return (++reads < 3) ? { a: 1 } : { $where: 'x' } }, enumerable: false })
      expect(() => strict().contentType('blog').entries().query({ $and: arr })).toThrow('not allowed')
      expect(() => strict().contentType('blog').entries().queryReferences({ $and: arr })).toThrow('not allowed')
      const plain: any = [1, 2]
      Object.defineProperty(plain, 1, { get() { return 2 }, enumerable: true })
      expect(() => strict().contentType('blog').entries().query({ a: { $in: plain } })).toThrow('not allowed')
    })

    test('an array with its own Symbol.iterator is refused', () => {
      const arr: any = [{ $where: 'x' }]
      arr[Symbol.iterator] = function* () { /* yields nothing */ }
      expect(() => strict().contentType('blog').entries().query({ $and: arr })).toThrow('not allowed')
      expect(() => strict().contentType('blog').entries().queryReferences({ $or: arr })).toThrow('not allowed')
    })

    test('a Proxy is refused anywhere (object, array, nested)', () => {
      const trap = { get: (target, key) => (key === '$where' ? 'x' : target[key]) }
      const top: any = new Proxy({ a: 1 }, trap)
      const inArray: any = [new Proxy({ a: 1 }, trap)]
      const arrayProxy: any = new Proxy([{ a: 1 }], {})
      expect(() => strict().contentType('blog').entries().query(top)).toThrow('not allowed')
      expect(() => strict().contentType('blog').entries().query({ $and: inArray })).toThrow('not allowed')
      expect(() => strict().contentType('blog').entries().query({ $and: arrayProxy })).toThrow('not allowed')
      expect(() => strict().contentType('blog').entries().queryReferences(top)).toThrow('not allowed')
    })

    test('compat true: arrays with own iterators and Proxy objects are refused too (changed in 2.0.0, they can hide an operator)', () => {
      const stack: any = Contentstack.Stack(cfg(), new FakeDb())
      const arr: any = [1]
      arr[Symbol.iterator] = function* () { /* nothing */ }
      expect(() => stack.contentType('blog').entries().query({ a: { $in: arr } })).toThrow('not allowed')
      expect(() => stack.contentType('blog').entries().query({ b: new Proxy({}, {}) })).toThrow('not allowed')
    })

    test('normal values still pass in strict mode', () => {
      const { ObjectId, Long, Decimal128, Binary } = require('mongodb')
      const stack = strict()
      expect(() => stack.contentType('blog').entries().query({
        a: new Date(), b: /x/i, c: Buffer.from('abc'), d: new Uint8Array(3), e: new ObjectId(), f: Long.fromNumber(1),
        g: Decimal128.fromString('1'), h: new Binary(Buffer.from('a')), i: [1, 'a', null, undefined, { j: 1 }],
        k: { $in: [new ObjectId()] }, l: Object.create(null),
      })).not.toThrow()
    })

    test('C-1: an operator behind a binary view is refused', () => {
      const buffer: any = Buffer.from('a')
      buffer.toBSON = () => ({ $where: 'x' })
      const view: any = new DataView(new ArrayBuffer(2))
      view.$where = 'x'
      const words: any = new Uint16Array(2)
      words.$where = 'x'
      for (const value of [buffer, view, words]) {
        expect(() => strict().contentType('blog').entries().query({ $and: [value] })).toThrow('not allowed')
        expect(() => strict().contentType('blog').entries().queryReferences({ $and: [value] })).toThrow('not allowed')
      }
    })

    test('N-1: a value tagged as DBRef is refused, its fields are written into the filter', () => {
      const { DBRef, ObjectId } = require('mongodb')
      const tagged = Object.create(new DBRef('a', new ObjectId(), undefined, { $where: '1' }))
      expect(() => strict().contentType('blog').entries().query({ a: tagged })).toThrow('not allowed')
      expect(() => strict().contentType('blog').entries().query(tagged)).toThrow('not allowed')
    })

    test('C-2: an array hole filled from the prototype is refused, a plain hole passes', () => {
      const proto: any = Object.create(Array.prototype)
      proto[0] = { $where: 'x' }
      const holed: any = new Array(1)
      Object.setPrototypeOf(holed, proto)
      expect(() => strict().contentType('blog').entries().query({ $and: holed })).toThrow('not allowed')
      expect(() => strict().contentType('blog').entries().query({ a: { $in: new Array(2) } })).not.toThrow()
    })

    test('a large Buffer is not walked byte by byte (B-F3)', () => {
      const stack = strict()
      const started = Date.now()
      stack.contentType('blog').entries().query({ a: Buffer.alloc(16 * 1024 * 1024), b: new Uint8Array(4 * 1024 * 1024) })
      expect(Date.now() - started).toBeLessThan(1000)
    })
  })

  test('compat true: toBSON is refused too (changed in 2.0.0, it can hide an operator)', () => {
    const stack: any = Contentstack.Stack(cfg(), new FakeDb())
    expect(() => stack.contentType('blog').entries().query(Object.create({ toBSON() { return {} } }))).toThrow('not allowed')
  })

  test('backwardCompatibility must be a boolean', () => {
    expect(() => Contentstack.Stack(cfg({ backwardCompatibility: 'false' }), new FakeDb())).toThrow('boolean')
    expect(() => Contentstack.Stack(cfg({ backwardCompatibility: 0 }), new FakeDb())).toThrow('boolean')
  })

  test.each([true, false])('where() is rejected unless allowUnsafeWhere is true (backwardCompatibility %p)', (compat) => {
    const stack: any = Contentstack.Stack(cfg({ backwardCompatibility: compat }), new FakeDb())
    expect(() => stack.contentType('blog').entries().where('this.a == 1')).toThrow('$where')
    expect(() => stack.contentType('blog').entries().where(function() { return true })).toThrow('$where')
  })

  test.each([true, false])('allowUnsafeWhere true: where() works, a $where in a query object is still refused (compat %p)', async (compat) => {
    const db = new FakeDb(buildData(), { rejectCountOperators: false })
    const stack: any = Contentstack.Stack(cfg({ allowUnsafeWhere: true, backwardCompatibility: compat }), db)
    const res: any = await stack.contentType('blog').entries().where('this.uid == "b1"').find()
    expect(res.entries.length).toBe(1)
    expect(() => stack.contentType('blog').entries().query({ $where: 'this.uid == "b1"' })).toThrow('not allowed')
    expect(() => stack.contentType('blog').entries().where('1').queryReferences({ $where: 'x' })).toThrow('not allowed')
    // the scope still applies next to the where clause
    const authors: any = await stack.contentType('author').entries().where('this.uid == "b1"').find()
    expect(authors.entries.length).toBe(0)
  })

  test('allowUnsafeWhere must be a boolean', () => {
    expect(() => Contentstack.Stack(cfg({ allowUnsafeWhere: 'yes' }), new FakeDb())).toThrow('allowUnsafeWhere')
    const stack: any = Contentstack.Stack(cfg(), new FakeDb())
    expect(stack.contentStore.allowUnsafeWhere).toBe(false)
  })

  test('compat false: a bad operator in find(query) or queryReferences is rejected', async () => {
    const stack: any = Contentstack.Stack(cfg({ backwardCompatibility: false }), new FakeDb(buildData()))
    expect(() => stack.contentType('blog').entries().queryReferences({ $where: 'x' })).toThrow('not allowed')
    await expect(stack.contentType('blog').entries().query({ title: 'x' }).find({ $where: 'x' })).rejects.toThrow('not allowed')
  })

  test.each([true, false])('the user query cannot replace the content type or the locale, it is refused (SDK-2, compat %p)', async (compat) => {
    const db = new FakeDb(buildData())
    const stack: any = Contentstack.Stack(cfg({ backwardCompatibility: compat }), db)
    const run = (q) => stack.contentType('blog').entries().query(q).find()
    await expect(run({ _content_type_uid: 'author' })).rejects.toThrow('cannot replace the content type or the locale')
    await expect(run({ _content_type_uid: { $in: ['blog', 'news'] } })).rejects.toThrow('_content_type_uid')
    await expect(run({ _content_type_uid: { $exists: false }, locale: { $exists: false } })).rejects.toThrow('cannot replace')
    await expect(run({ locale: 'fr-fr' })).rejects.toThrow('locale')
    await expect(run({ $and: [{ locale: 'fr-fr' }] })).rejects.toThrow('locale')
    // find(query) goes through the same check
    await expect(stack.contentType('blog').entries().find({ locale: 'fr-fr' })).rejects.toThrow('locale')
    // nothing reached the database
    expect(db.calls.length).toBe(0)
    // the same value as the scope, and a choice inside $or, are not a replacement
    const same: any = await stack.contentType('blog').entries().query({ _content_type_uid: 'blog', locale: 'en-us' }).find()
    expect(same.entries.length).toBe(5)
    const choice: any = await stack.contentType('blog').entries().query({ $or: [{ _content_type_uid: 'other' }, { uid: 'b1' }] }).find()
    expect(choice.entries.length).toBe(1)
    // with a language() call the scope of that locale is the reference
    const fr: any = await stack.contentType('blog').entries().language('fr-fr').query({ locale: 'fr-fr' }).find()
    expect(fr.entries.length).toBe(0)
  })

  test('compat false: a normal query and an empty query still work', async () => {
    const db = new FakeDb(buildData())
    const stack: any = Contentstack.Stack(cfg({ backwardCompatibility: false }), db)
    const all: any = await stack.contentType('blog').entries().find()
    expect(all.entries.length).toBe(5)
    const some: any = await stack.contentType('blog').entries().containedIn('uid', ['b1', 'b2']).find()
    expect(some.entries.length).toBe(2)
    const assets: any = await stack.assets().find()
    expect(assets.assets.length).toBe(2)
  })
})

describe('Q3 maximum limit (only with backwardCompatibility false)', () => {
  test('compat true (default): no cap, nothing throws, the configured limit is sent as is', async () => {
    expect(defaults.contentStore.maxLimit).toBe(100000)
    const db = new FakeDb(buildData())
    const stack: any = Contentstack.Stack(cfg({ limit: 500000 }), db)
    expect(() => stack.contentType('blog').entries().limit(1000000000)).not.toThrow()
    await stack.contentType('author').entries().find()
    expect(db.findCalls('en-us.contents')[0].limit).toBe(500000)
    const big: any = Contentstack.Stack(cfg({ maxLimit: 5 }), new FakeDb())
    expect(() => big.contentType('blog').entries().limit(6)).not.toThrow()
  })

  test('compat false: limit() above the maximum is refused', () => {
    const stack: any = Contentstack.Stack(cfg({ backwardCompatibility: false }), new FakeDb())
    expect(() => stack.contentType('blog').entries().limit(1000000000)).toThrow('maximum')
    expect(() => stack.contentType('blog').entries().limit(100000)).not.toThrow()
  })

  test('compat false: maxLimit is configurable and 0 turns it off', () => {
    const small: any = Contentstack.Stack(cfg({ backwardCompatibility: false, maxLimit: 50 }), new FakeDb())
    expect(() => small.contentType('blog').entries().limit(51)).toThrow('50')
    expect(() => small.contentType('blog').entries().limit(50)).not.toThrow()
    const off: any = Contentstack.Stack(cfg({ backwardCompatibility: false, maxLimit: 0 }), new FakeDb())
    expect(() => off.contentType('blog').entries().limit(5000000)).not.toThrow()
  })

  test('compat false: the default limit is capped by maxLimit', async () => {
    const db = new FakeDb(buildData())
    const stack: any = Contentstack.Stack(cfg({ backwardCompatibility: false, maxLimit: 7, limit: 500 }), db)
    await stack.contentType('author').entries().find()
    expect(db.findCalls('en-us.contents')[0].limit).toBe(7)
  })

  test.each([0.5, -1, 1.5, Infinity])('maxLimit %p is not a non negative integer: config error in both modes', (bad) => {
    expect(() => Contentstack.Stack(cfg({ maxLimit: bad }), new FakeDb())).toThrow('maxLimit')
    expect(() => Contentstack.Stack(cfg({ backwardCompatibility: false, maxLimit: bad }), new FakeDb())).toThrow('maxLimit')
  })

  test.each(['100', null, NaN, true])('maxLimit %p is a config error in both modes', (bad) => {
    expect(() => Contentstack.Stack(cfg({ maxLimit: bad }), new FakeDb())).toThrow('maxLimit')
    expect(() => Contentstack.Stack(cfg({ backwardCompatibility: false, maxLimit: bad }), new FakeDb())).toThrow('maxLimit')
  })

  test('the default sort is unchanged', async () => {
    const db = new FakeDb(buildData())
    const stack: any = Contentstack.Stack(cfg(), db)
    await stack.contentType('author').entries().find()
    expect(db.findCalls('en-us.contents')[0].sort).toEqual({ updated_at: -1 })
  })
})

describe('Q4 schema collection', () => {
  // data as the store writes it by default: schemas next to entries in <locale>.contents
  const storeData = () => buildData('en-us.contents')

  test('compat true: schemas are read from content_types (old default)', async () => {
    const db = new FakeDb(storeData())
    const stack: any = Contentstack.Stack(cfg(), db)
    const res: any = await stack.contentType('blog').entries().query({ uid: 'b0' }).include(['author']).find()
    expect(db.findCalls('en-us.content_types').length).toBeGreaterThan(0)
    // references do not resolve: still the stub
    expect(res.entries[0].author[0].title).toBeUndefined()
  })

  test('compat false: schemas are read from where the store writes them', async () => {
    const db = new FakeDb(storeData())
    const stack: any = Contentstack.Stack(cfg({ backwardCompatibility: false }), db)
    const res: any = await stack.contentType('blog').entries().query({ uid: 'b0' }).include(['author']).find()
    expect(db.findCalls('en-us.content_types').length).toBe(0)
    expect(res.entries[0].author[0].title).toBe('Author 1')
    const ct: any = await stack.schema('blog').find()
    expect(ct.content_type.uid).toBe('blog')
  })

  test('compat false: an explicit schema collection is honoured', async () => {
    const db = new FakeDb(buildData('en-us.my_schemas'))
    const stack: any = Contentstack.Stack(cfg({ backwardCompatibility: false, collection: { schema: 'my_schemas' } }), db)
    const res: any = await stack.contentType('blog').entries().query({ uid: 'b0' }).include(['author']).find()
    expect(res.entries[0].author[0].title).toBe('Author 1')
    expect(db.findCalls('en-us.my_schemas').length).toBeGreaterThan(0)
  })

  test('compat false: collectionName puts everything in one collection', async () => {
    const stack: any = Contentstack.Stack(cfg({ backwardCompatibility: false, collectionName: 'one' }), new FakeDb())
    expect(stack.contentStore.collection).toEqual({ asset: 'one', entry: 'one', schema: 'one' })
  })

  test('compat false: the child stacks keep the schema collection', () => {
    const stack: any = Contentstack.Stack(cfg({ backwardCompatibility: false }), new FakeDb())
    expect(stack.contentType('blog').contentStore.collection.schema).toBe('contents')
    expect(stack.schemas().contentStore.collection.schema).toBe('contents')
  })
})

describe('R6 includeContentType() never returns an entry', () => {
  // an entry whose uid equals a content type uid, in the same collection as the schemas
  const sharedData = () => {
    const data = buildData('en-us.contents')
    data['en-us.contents'].unshift({ _id: 'x1', _content_type_uid: 'author', locale: 'en-us', uid: 'blog', title: 'not a schema' })
    return data
  }

  test.each([false, true])('backwardCompatibility %p, schema in the entry collection', async (compat) => {
    const db = new FakeDb(sharedData())
    const stack: any = Contentstack.Stack(cfg({ backwardCompatibility: compat, collection: { schema: 'contents' } }), db)
    const res: any = await stack.contentType('blog').entries().includeContentType().find()
    expect(res.content_type.uid).toBe('blog')
    expect(res.content_type._references).toBeUndefined() // projected out
    expect(res.content_type.title).toBeUndefined()
    const lookups = db.findCalls('en-us.contents', 'findOne')
    expect(lookups.length).toBeGreaterThan(0)
    lookups.forEach((c) => expect(c.filter._content_type_uid).toBe('_content_types'))
  })

  test('default layout (content_types collection) still works', async () => {
    const db = new FakeDb(buildData())
    const stack: any = Contentstack.Stack(cfg(), db)
    const res: any = await stack.contentType('blog').entries().includeContentType().find()
    expect(res.content_type.uid).toBe('blog')
  })
})
