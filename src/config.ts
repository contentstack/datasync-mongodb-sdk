/*!
 * Contentstack DataSync Mongodb SDK
 * Copyright (c) 2019 Contentstack LLC
 * MIT Licensed
 */

/**
 * Default config. Every key can be overridden by the config passed to `Stack()`.
 *
 * The limit options `maxTimeMS`, `maxReferenceResults`, `maxReferenceDepth` and `maxRegexLength` are not set here
 * on purpose. Not set means: the strict default with `backwardCompatibility` false, no limit with `true`.
 * An explicit number (0 means no limit) is used in both modes.
 */
export const config = {
  contentStore: {
    // false (default). true lets the developer call .where(fn) or .where(string). It runs JavaScript
    // on the MongoDB server. Never use it with request input. A $where inside a query object is refused always.
    allowUnsafeWhere: false,
    // false (default). Only matters with backwardCompatibility false: .queryReferences() then refuses every regular
    // expression, because it runs in Node where nothing can stop one. true lets them through a best effort pattern
    // check (length cap, shape check). That check is not a guarantee. The default mode always lets them through.
    allowReferenceRegex: false,
    // true keeps the behaviour of earlier versions (schema collection `content_types`, no default limits).
    // false turns on the stricter behaviour, see the README. Code operators in a query object
    // and a query object that replaces the content type or locale are refused in both modes.
    backwardCompatibility: true,
    collection: {
      asset: 'contents',
      entry: 'contents',
      schema: 'content_types',
    },
    dbName: 'contentstack-db',
    // Not used by the SDK. The content store creates the indexes. Kept so that an existing config still merges.
    indexes: {
      _content_type_uid: 1,
      locale: 1,
      uid: 1,
      updated_at: -1,
    },
    internal: {
      types: {
        assets: '_assets',
        content_types: '_content_types',
        references: '_references',
      },
    },
    limit: 100,
    locale: 'en-us',
    // highest value .limit() accepts. 0 turns the cap off. Applies only when backwardCompatibility is false.
    maxLimit: 100000,
    // MongoClient options: https://www.mongodb.com/docs/drivers/node/current/connect/mongoclient/
    options: {
      connectTimeoutMS: 15000,
      noDelay: true,
    },
    projections: {
      _content_type_uid: 0,
      _id: 0,
    },
    referenceDepth: 2,
    skip: 0,
    url: 'mongodb://localhost:27017',
  },
}
