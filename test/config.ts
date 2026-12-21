export const config = {
  contentStore: {
    collection: {
      asset: 'contents',
      entry: 'contents',
      schema: 'content_types',
    },
    dbName: 'sync-test',
    locale: 'en-us',
    referenceDepth: 2,
    // Never the default localhost:27017. Point DATASYNC_TEST_MONGO_URL at a private test mongod.
    url: process.env.DATASYNC_TEST_MONGO_URL || 'mongodb://127.0.0.1:37119',
  },
}
