/**
 * Second review findings: SDK-1, SDK-2, SDK-3, SDK-5, SDK-8 and the $near, $nearSphere, $text filter shape.
 * Fake Db only, no MongoDB.
 */
import { Contentstack } from '../src'
import { collectRegexPatterns, findForbiddenOperator, isSafeRegexPattern } from '../src/util'
import { buildData } from './data/fake-data'
import { FakeDb } from './data/fake-db'

const make = (store: any = {}, data: any = buildData()) => {
  const db = new FakeDb(data)

  return { db, stack: Contentstack.Stack({ contentStore: { dbName: 'unit', locale: 'en-us', ...store } }, db) as any }
}
const strict = (store: any = {}) => make({ backwardCompatibility: false, ...store })

describe('SDK-1 queryReferences() regular expressions', () => {
  const evil = '^(a+)+$'

  test('the pattern check', () => {
    ;['^(a+)+$', '(a|a)*$', '(a*)*b', '(.*a){2,}', '((a+))+', '^(\\w+\\s?)*$', '(a)\\1', '(?<x>a)\\k<x>', '.*.*.*.*x', '(a|b)+'].forEach((p) => {
      expect(isSafeRegexPattern(p)).toBe(false)
    })
    ;['^Blog', 'Blog \\d+$', '^(foo|bar)$', '(?:ab)?c', '[a-z+*]+x', '\\(a+\\)+', 'a{1,3}b', '.*foo.*bar', '^(\\d+-)?x$'].forEach((p) => {
      expect(isSafeRegexPattern(p)).toBe(true)
    })
    expect(isSafeRegexPattern('a'.repeat(300), 256)).toBe(false)
    expect(isSafeRegexPattern('a'.repeat(300))).toBe(true)
  })

  test('collectRegexPatterns sees $regex strings, RegExp and BSONRegExp values', () => {
    const found = collectRegexPatterns({ a: { $regex: 'x+' }, b: [/y/, { $not: /z/ }], c: { _bsontype: 'BSONRegExp', pattern: 'w' }, d: 'plain' })
    expect(found.sort()).toEqual(['w', 'x+', 'y', 'z'])
  })

  test('strict mode with the opt-in refuses the reviewer pattern fast, in all three forms', async () => {
    const { db, stack } = strict({ allowReferenceRegex: true })
    const slow = 'a'.repeat(27) + '!'
    const forms: any[] = [{ title: { $regex: evil } }, { title: new RegExp(evil) }, { $or: [{ title: { $not: new RegExp(evil) } }] }]
    for (const form of forms) {
      const started = Date.now()
      expect(() => stack.contentType('blog').entries().queryReferences(form)).toThrow('queryReferences')
      expect(Date.now() - started).toBeLessThan(500)
    }
    // the document the reviewer used would block Node for seconds: nothing is evaluated
    const data: any = buildData()
    data['en-us.contents'].find((d) => d._content_type_uid === 'blog').title = slow
    const run = make({ backwardCompatibility: false, allowReferenceRegex: true }, data)
    const started = Date.now()
    await expect(Promise.resolve().then(() => run.stack.contentType('blog').entries().queryReferences({ title: { $regex: evil } }).find()))
      .rejects.toThrow()
    expect(Date.now() - started).toBeLessThan(500)
    expect(db.calls.length).toBe(0)
  })

  test('strict mode: a changed query object is checked again at find()', async () => {
    const { stack } = strict({ allowReferenceRegex: true })
    const q: any = { title: 'Blog 1' }
    const s = stack.contentType('blog').entries().queryReferences(q)
    q.title = { $regex: evil }
    const started = Date.now()
    await expect(s.find()).rejects.toThrow('queryReferences')
    expect(Date.now() - started).toBeLessThan(500)
  })

  test('strict mode with allowReferenceRegex: a safe pattern still works', async () => {
    const { stack } = strict({ allowReferenceRegex: true })
    const res: any = await stack.contentType('blog').entries().queryReferences({ title: { $regex: '^Blog 1$' } }).find()
    expect(res.entries.length).toBe(1)
  })

  test('strict mode: maxRegexLength applies to queryReferences too', () => {
    const { stack } = strict({ maxRegexLength: 8, allowReferenceRegex: true })
    expect(() => stack.contentType('blog').entries().queryReferences({ title: { $regex: 'abcdefghij' } })).toThrow('maxRegexLength')
  })

  test('default mode: a pattern is accepted, one warning per process, the length cap applies when set', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    try {
      const { stack } = make()
      const res: any = await stack.contentType('blog').entries().queryReferences({ title: { $regex: '^Blog 1$' } }).find()
      expect(res.entries.length).toBe(1)
      stack.contentType('blog').entries().queryReferences({ title: /Blog/ })
      const messages = warn.mock.calls.map((c) => String(c[0])).filter((m) => m.indexOf('queryReferences') !== -1)
      expect(messages.length).toBe(1)
      expect(() => make({ maxRegexLength: 4 }).stack.contentType('blog').entries().queryReferences({ title: { $regex: 'abcdefgh' } }))
        .toThrow('maxRegexLength')
    } finally {
      warn.mockRestore()
    }
  })
})

describe('SDK-2 the scope cannot be replaced', () => {
  test.each([true, false])('refused with a clear error, not narrowed (compat %p)', async (compat) => {
    const { db, stack } = make({ backwardCompatibility: compat })
    await expect(stack.contentType('blog').entries().query({ _content_type_uid: { $in: ['blog', 'news'] } }).find())
      .rejects.toThrow('A query cannot replace the content type or the locale')
    expect(db.calls.length).toBe(0)
  })
})

describe('SDK-3 language(system)', () => {
  test.each(['system', 'SYSTEM', 'System'])('%s is refused', (code) => {
    const { stack } = make()
    expect(() => stack.contentType('blog').entries().language(code)).toThrow('Invalid')
    expect(() => stack.contentType('blog').entries().language('en-us')).not.toThrow()
    expect(() => stack.contentType('blog').entries().language('systems')).not.toThrow()
  })
})

describe('SDK-5 query() does not write into the caller object', () => {
  test.each([true, false])('find(q) after query(obj) leaves obj as it was (compat %p)', async (compat) => {
    const { stack } = make({ backwardCompatibility: compat })
    const mine: any = { title: 'Blog 1' }
    const res: any = await stack.contentType('blog').entries().query(mine).find({ uid: 'b1' })
    expect(res.entries.length).toBeLessThanOrEqual(1)
    expect(mine).toEqual({ title: 'Blog 1' })
  })
})

describe('SDK-8 regex expressions inside $expr', () => {
  test.each(['$regexMatch', '$regexFind', '$regexFindAll'])('%s: the pattern length counts', (op) => {
    const long = { $expr: { [op]: { input: '$title', regex: 'a'.repeat(300) } } }
    expect(findForbiddenOperator(long, 0, { maxRegexLength: 256 })).toContain('longer than 256')
    expect(findForbiddenOperator(long, 0, { maxRegexLength: 0 })).toBeUndefined()
    expect(findForbiddenOperator({ $expr: { [op]: { input: '$title', regex: 'a' } } }, 0, { maxRegexLength: 256 })).toBeUndefined()
    const { stack } = strict()
    expect(() => stack.contentType('blog').entries().query(long)).toThrow('maxRegexLength')
  })
})

describe('$near, $nearSphere and $text in a caller query', () => {
  // Checked against a real mongod 7.0.24: all three work inside a top level $and next to the scope.
  // $near is refused only inside $or ("geo $near must be top-level expr"), which the SDK never adds.
  const operators: any = {
    $near: { loc: { $near: { $geometry: { type: 'Point', coordinates: [1, 1] }, $maxDistance: 100 } } },
    $nearSphere: { loc: { $nearSphere: { $geometry: { type: 'Point', coordinates: [1, 1] }, $maxDistance: 100 } } },
    $text: { $text: { $search: 'hello' } },
  }
  test.each(Object.keys(operators))('%s stays a direct child of the top level $and', async (name) => {
    const { db, stack } = make()
    await stack.contentType('blog').entries().query(operators[name]).find().catch(() => undefined)
    const filter = db.calls[0].filter
    expect(filter).toEqual({ $and: [operators[name], { _content_type_uid: 'blog', locale: 'en-us' }] })
  })
})

// Third review round
describe('R3-1 queryReferences() regular expressions, strict mode refuses them without an opt-in', () => {
  const slow: Array<[string, any]> = [
    ['array $regex', { title: { $regex: ['^(a+)+$'] } }],
    ['long repeat count', { title: { $regex: '^(a+){1,999999999999999999999999}$' } }],
    ['bounded quantifiers', { title: { $regex: '^' + 'a{0,99}'.repeat(8) + '$' } }],
    ['three unbounded quantifiers', { title: { $regex: '^\\d+\\d+\\d+$' } }],
  ]

  test.each(slow)('strict mode refuses %s in under 500 ms and never touches the data', async (_name, query) => {
    const { db, stack } = strict()
    const started = Date.now()
    await expect(Promise.resolve().then(() => stack.contentType('blog').entries().queryReferences(query).find())).rejects.toThrow('queryReferences')
    expect(Date.now() - started).toBeLessThan(500)
    expect(db.calls.length).toBe(0)
  })

  test('strict mode refuses a regular expression in every position', () => {
    const { stack } = strict()
    const forms: any[] = [
      { title: { $regex: 'abc' } }, { title: /abc/ }, { title: { $not: /abc/ } }, { title: { $in: [/abc/, 'x'] } },
      { $nor: [{ title: { $regex: 'a' } }] }, { tags: { $elemMatch: { $regex: 'a' } } },
      { $or: [{ $and: [{ 'a.b': { $not: { $regex: 'a' } } }] }] }, { title: { $regex: 'a', $options: 'i' } },
    ]
    forms.forEach((form) => {
      expect(() => stack.contentType('blog').entries().queryReferences(form)).toThrow('allowReferenceRegex')
    })
    // plain values still work
    expect(() => stack.contentType('blog').entries().queryReferences({ title: 'Blog 1', n: { $gt: 1 } })).not.toThrow()
  })

  test('with the opt-in the old check applies, and the array form is still refused', () => {
    const { stack } = strict({ allowReferenceRegex: true })
    const ok = (q) => stack.contentType('blog').entries().queryReferences(q)
    expect(() => ok({ title: { $regex: '^Blog' } })).not.toThrow()
    // the fourth form (three unbounded quantifiers) passes the best effort check: that is why the opt-in is off by default
    slow.slice(0, 3).forEach(([, query]) => expect(() => ok(query)).toThrow('queryReferences'))
    expect(() => ok({ title: { $regex: ['^Blog'] } })).toThrow('string or a RegExp')
    expect(() => ok({ title: { $regex: [/a/] } })).toThrow('string or a RegExp')
    expect(() => ok({ title: { $regex: { x: 1 } } })).toThrow('string or a RegExp')
    expect(() => ok({ title: { $regex: 5 } })).toThrow('string or a RegExp')
  })

  test('default mode refuses a $regex that is not a string or a RegExp, and accepts the rest as before', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    try {
      const { stack } = make()
      expect(() => stack.contentType('blog').entries().queryReferences({ title: { $regex: ['^(a+)+$'] } })).toThrow('string or a RegExp')
      expect(() => stack.contentType('blog').entries().queryReferences({ title: { $regex: '^(a+)+$' } })).not.toThrow()
      expect(() => stack.contentType('blog').entries().queryReferences({ title: /a/ })).not.toThrow()
    } finally {
      warn.mockRestore()
    }
  })

  test('the shape check reads the whole repeat count and counts bounded quantifiers', () => {
    ;['^(a+){1,999999999999999999999999}$', '^(a+){999999999999999999999999,}$', '^(a+){0000000000000000000000001,}$',
      '^' + 'a{0,99}'.repeat(8) + '$', '^a{1,}a{1,}a{1,}a{1,}$'].forEach((p) => expect(isSafeRegexPattern(p)).toBe(false))
    ;['a{3}b{2}c{10}d{4}e', 'a{2,2}b{2,2}c{2,2}d{2,2}', '^[a-z]{1,8}-\\d{4}$', 'a{1,3}b{2,5}'].forEach((p) => expect(isSafeRegexPattern(p)).toBe(true))
  })

  test('allowReferenceRegex must be a boolean', () => {
    expect(() => make({ allowReferenceRegex: 'yes' })).toThrow('allowReferenceRegex')
  })
})

describe('R3-2 a query that keeps the scope is accepted', () => {
  test.each([true, false])('keeps: $eq, $in with only the value, $exists true (compat %p)', async (compat) => {
    const { stack } = make({ backwardCompatibility: compat })
    const run = (q) => stack.contentType('blog').entries().query(q).find()
    for (const q of [
      { _content_type_uid: { $eq: 'blog' } }, { _content_type_uid: { $in: ['blog'] } }, { _content_type_uid: { $in: ['blog', 'blog'] } },
      { locale: { $exists: true } }, { locale: { $eq: 'en-us', $exists: true } }, { $and: [{ locale: { $in: ['en-us'] } }] },
    ]) {
      const res: any = await run(q)
      expect(res.entries.length).toBe(5)
    }
  })

  test.each([true, false])('still refused: anything else on the scope keys (compat %p)', async (compat) => {
    const { db, stack } = make({ backwardCompatibility: compat })
    const run = (q) => stack.contentType('blog').entries().query(q).find()
    for (const q of [
      { _content_type_uid: { $eq: 'author' } }, { _content_type_uid: { $in: ['blog', 'author'] } }, { _content_type_uid: { $in: [] } },
      { _content_type_uid: { $exists: false } }, { locale: { $ne: 'fr-fr' } }, { locale: { $in: 'en-us' } }, { locale: {} },
      { locale: { $eq: 'en-us', $ne: 'x' } }, { locale: /en/ }, { locale: ['en-us'] }, { locale: null }, { locale: { $exists: 1 } },
    ]) {
      await expect(run(q)).rejects.toThrow('cannot replace')
    }
    expect(db.calls.length).toBe(0)
  })
})

describe('R4-3 queryReferences() filters with a copy made at the check', () => {
  const evil = '^(a+)+$'
  const slowData = () => {
    const data: any = buildData()
    data['en-us.contents'].find((d) => d._content_type_uid === 'blog').title = 'a'.repeat(27) + '!'

    return data
  }

  test('strict mode: a change to the caller object after find() starts does not run the pattern', async () => {
    const run = make({ backwardCompatibility: false, allowReferenceRegex: true }, slowData())
    const q: any = { title: { $exists: true } }
    const started = Date.now()
    const pending = run.stack.contentType('blog').entries().queryReferences(q).find()
    q.title = { $regex: evil }
    const res: any = await pending
    expect(Date.now() - started).toBeLessThan(2000)
    // the copy has $exists, so every blog entry matches, nothing was filtered by the regex
    expect(res.entries.length).toBe(5)
  })

  test('RegExp objects stay RegExp objects in the copy', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    try {
      const { stack } = make()
      const res: any = await stack.contentType('blog').entries().queryReferences({ title: /^Blog 1$/ }).find()
      expect(res.entries.length).toBe(1)
      const again: any = await stack.contentType('blog').entries().queryReferences({ title: { $in: [/^Blog 1$/, 'x'] } }).find()
      expect(again.entries.length).toBe(1)
    } finally {
      warn.mockRestore()
    }
  })
})

describe('R4-4 $regex undefined and null in queryReferences()', () => {
  test('default mode lets undefined and null through, as before', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    try {
      const { stack } = make()
      const res: any = await stack.contentType('blog').entries().queryReferences({ title: { $regex: undefined } }).find()
      expect(res.entries.length).toBe(5)
      expect(() => stack.contentType('blog').entries().queryReferences({ title: { $regex: null } })).not.toThrow()
    } finally {
      warn.mockRestore()
    }
  })

  test.each([true, false])('arrays, objects and numbers are refused in both modes (compat %p)', (compat) => {
    const { stack } = make({ backwardCompatibility: compat, allowReferenceRegex: true })
    for (const value of [['a'], { x: 1 }, 5]) {
      expect(() => stack.contentType('blog').entries().queryReferences({ title: { $regex: value } })).toThrow('string or a RegExp')
    }
  })

  test('strict mode refuses undefined and null', () => {
    const { stack } = strict({ allowReferenceRegex: true })
    expect(() => stack.contentType('blog').entries().queryReferences({ title: { $regex: undefined } })).toThrow('string or a RegExp')
    expect(() => stack.contentType('blog').entries().queryReferences({ title: { $regex: null } })).toThrow('string or a RegExp')
  })
})
