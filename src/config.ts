/*!
 * Contentstack DataSync Mongodb SDK
 * Copyright (c) 2019 Contentstack LLC
 * MIT Licensed
 */

export const config = {
  contentStore: {
    // true keeps the behaviour of earlier versions (schema collection `content_types`, user query objects
    // reach MongoDB unchanged). false turns on the stricter behaviour, see the README.
    backwardCompatibility: true,
    collection: {
      asset: 'contents',
      entry: 'contents',
      schema: 'content_types',
    },
    dbName: 'contentstack-db',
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
    // http://mongodb.github.io/node-mongodb-native/3.1/api/MongoClient.html
    options: {
      connectTimeoutMS: 15000,
      // keepAlive: true, // The keepAlive option was deprecated in the Node.js Driver starting from version 5.3. In version 6.0 of the driver, the keepAlive option is permanently set to true
      noDelay: true,
      // useNewUrlParser was removed with driver 7 and is rejected by it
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
