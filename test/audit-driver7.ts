/**
 * Driver 7: connect() must build a MongoClient the driver accepts. No connection is made.
 */
import { MongoClient } from 'mongodb'
import { Contentstack } from '../src'
import { config as defaults } from '../src/config'

describe('mongodb driver 7', () => {
  afterEach(() => jest.restoreAllMocks())

  test('the default options are accepted by the driver', () => {
    expect(() => new MongoClient('mongodb://localhost:27017', defaults.contentStore.options)).not.toThrow()
  })

  test('connect() drops options driver 7 rejects and keeps the rest', async () => {
    jest.spyOn(MongoClient.prototype, 'connect').mockResolvedValue(undefined as any)
    jest.spyOn(MongoClient.prototype, 'db').mockReturnValue({ name: 'fake' } as any)
    const stack: any = Contentstack.Stack({
      contentStore: {
        dbName: 'unit',
        options: { autoReconnect: true, keepAlive: true, useNewUrlParser: true, reconnectTries: 3, maxPoolSize: 7, keepAliveInitialDelay: 1234, poolSize: 3, useCreateIndex: true, useFindAndModify: false },
      },
    })
    const db = await stack.connect()
    expect(db).toEqual({ name: 'fake' })
    expect(stack.client.options.maxPoolSize).toBe(7)
    expect(stack.client.options.keepAliveInitialDelay).toBe(1234)
    ;['autoReconnect', 'keepAlive', 'useNewUrlParser', 'reconnectTries', 'poolSize', 'useCreateIndex', 'useFindAndModify']
      .forEach((name) => expect(Object.keys(stack.client.options)).not.toContain(name))
  })

  test('dropped options give one warning that names them and never shows values', async () => {
    jest.spyOn(MongoClient.prototype, 'connect').mockResolvedValue(undefined as any)
    jest.spyOn(MongoClient.prototype, 'db').mockReturnValue({} as any)
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    const stack: any = Contentstack.Stack({
      contentStore: { dbName: 'unit', options: { useNewUrlParser: 'SECRET-A', sslValidate: false, poolSize: 'SECRET-B' } },
    })
    await stack.connect()
    // one more warning at connect: no limit is set in the default mode
    const dropped = warn.mock.calls.map((c) => String(c[0])).filter((t) => t.includes('dropped'))
    expect(dropped.length).toBe(1)
    const text = dropped[0]
    expect(text).toContain('useNewUrlParser')
    expect(text).toContain('poolSize')
    expect(text).toContain('sslValidate')
    expect(text).toContain('tlsAllowInvalidCertificates')
    expect(text).not.toContain('SECRET')
  })

  test('no warning when nothing is dropped', async () => {
    jest.spyOn(MongoClient.prototype, 'connect').mockResolvedValue(undefined as any)
    jest.spyOn(MongoClient.prototype, 'db').mockReturnValue({} as any)
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    const stack: any = Contentstack.Stack({
      contentStore: { dbName: 'unit', maxTimeMS: 1000, maxReferenceResults: 10, maxReferenceDepth: 3, maxRegexLength: 50 },
    })
    await stack.connect()
    expect(warn).not.toHaveBeenCalled()
  })

  test('connect() rejects an empty url without a connection', async () => {
    const stack: any = Contentstack.Stack({ contentStore: { dbName: 'unit', url: '' } })
    await expect(stack.connect()).rejects.toThrow('must be a non empty string')
  })
})
