/**
 * Small data set for the fake Db. Collections follow the SDK default names:
 * `<locale>.contents` for entries and assets, `<locale>.<schema collection>` for schemas.
 */
const ENTRIES = 'en-us.contents'

let idCounter = 0
const withId = (rows: any[]) => rows.map((r) => ({ _id: `id${++idCounter}`, ...r }))

export const buildData = (schemaCollection = 'en-us.content_types', extraAuthors = 50) => {
  const authors: any[] = []
  for (let i = 0; i < extraAuthors; i++) {
    authors.push({ _content_type_uid: 'author', locale: 'en-us', uid: `a${i}`, title: `Author ${i}`,
      updated_at: `2020-01-${String(i % 28 + 1).padStart(2, '0')}` })
  }
  const blogs: any[] = []
  for (let i = 0; i < 5; i++) {
    blogs.push({ _content_type_uid: 'blog', locale: 'en-us', uid: `b${i}`, title: `Blog ${i}`,
      updated_at: `2021-01-0${i + 1}`,
      author: i === 0 ? [{ _content_type_uid: 'author', uid: 'a1' }] : [],
      cover: i === 0 ? 'asset1' : undefined })
  }
  const assets = [
    { _content_type_uid: '_assets', locale: 'en-us', uid: 'asset1', _version: 1, filename: 'one.png' },
    { _content_type_uid: '_assets', locale: 'en-us', uid: 'asset2', _version: 1, filename: 'two.png' },
  ]
  const schemas = [
    { _content_type_uid: '_content_types', locale: 'en-us', uid: 'blog',
      _references: { author: 'author' }, _assets: { cover: 'asset' } },
    { _content_type_uid: '_content_types', locale: 'en-us', uid: 'author', _references: {}, _assets: {} },
  ]
  const data: any = { [ENTRIES]: withId([...authors, ...blogs, ...assets]) }
  data[schemaCollection] = (data[schemaCollection] || []).concat(withId(schemas))

  return data
}
