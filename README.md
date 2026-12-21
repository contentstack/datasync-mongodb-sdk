[![Contentstack](https://www.contentstack.com/docs/static/images/contentstack.png)](https://www.contentstack.com/)

Contentstack is a headless CMS with an API-first approach. It is a CMS that developers can use to build powerful cross-platform applications in their favorite languages. Build your application frontend, and Contentstack will take care of the rest. [Read More](https://www.contentstack.com/).

## Contentstack DataSync MongoDB SDK

[Contentstack DataSync](https://www.contentstack.com/docs/guide/synchronization/contentstack-datasync) provides MongoDB SDK to query applications that have locally stored contents in mongodb. Given below is the detailed guide and helpful resources to get started.

### Prerequisite

- Nodejs, v20.19 or later (MongoDB driver 7)
- MongoDB, v4.4 or higher (MongoDB driver 7)
- You should have the data synced through [Contentstack DataSync](https://www.contentstack.com/docs/guide/synchronization/contentstack-datasync) 

**Note**
The SDK does not create indexes. `datasync-content-store-mongodb` creates them when it starts.

The default sort is `updated_at: -1` and collections are read one locale at a time (`<locale>.<collection>`).
`datasync-content-store-mongodb` creates the index for this sort (`cs_entry_updated_at`) unless `createIndexes` is
`false`. Without it a default sorted read sorts in memory and slows down on large collections. If you use an older
version of the store or manage indexes yourself, create it on each locale collection that holds entries or assets:

```js
db.getCollection('en-us.contents').createIndex({ _content_type_uid: 1, locale: 1, updated_at: -1 }, { name: 'cs_entry_updated_at' })
```

A query on another field, such as `url`, reads every entry of the content type unless that field is indexed too:

```js
db.getCollection('en-us.contents').createIndex({ _content_type_uid: 1, locale: 1, url: 1 })
```

In a local test with 300,000 entries of one content type, the first page took 236 ms without the first index and
1 ms with it. A `url` query took 213 ms without the second index and under 1 ms with it.

If your own tests run the SDK or the store in Jest, start Node with `--experimental-vm-modules`. The MongoDB driver 7
loads a module with `import()`, which Jest blocks without that flag, and the connection then times out.

Paging uses `skip` and `limit`. Deep `skip` values read and drop every skipped document, so they get slower the
further you page. Use `.limit()` and `.skip()` for small pages and filter on a field (for example
`greaterThan('updated_at', lastSeen)` with a matching sort) to walk large sets. `.limit()` throws above
`maxLimit` when `backwardCompatibility` is `false` (default 100000, set `0` to turn the cap off). With `true` there is no cap.

### Configuration

|Property|Type|Default value|Description|
|--|--|--|--|
|dbName|string|contentstack-persistent-db|**Optional** The MongoDB database name|
|collection|string|contents|**Optional** MongoDB database's collection names|
|url|string|mongodb://localhost:27017 |**Optional.** The MongoDB connection URI|
|limit|number|100|**Optional.** Caps the total no of objects returned in a single call|
|maxLimit|number|100000|**Optional.** Highest value `.limit()` accepts. Applies only when `backwardCompatibility` is `false`: `.limit()` throws above it and a larger default `limit` is lowered to it. `0` turns the cap off. Must be a non negative integer|
|backwardCompatibility|boolean|true|**Optional.** `true` keeps the behaviour of earlier versions. `false` turns on the stricter behaviour, see [Compatibility option](#compatibility-option)|
|allowUnsafeWhere|boolean|false|**Optional.** Lets `.where()` run JavaScript on the database server. It is off by default in both modes. Turn it on only when no request input can reach `.where()`. See [Security](#security)|
|allowReferenceRegex|boolean|false|**Optional.** Only matters with `backwardCompatibility: false`. `.queryReferences()` filters inside Node, where nothing can stop a slow regular expression, so strict mode refuses every regular expression there (`$regex`, `RegExp` values, at any depth). `true` lets them through a best effort pattern check. That check is not a guarantee. See [Security](#security)|
|maxTimeMS|number|30000 when `backwardCompatibility` is `false`, otherwise no limit|**Optional.** Server side time limit in milliseconds for every query and count. `0` turns it off. Applies in both modes when set|
|maxReferenceResults|number|100000 when `backwardCompatibility` is `false`, otherwise no limit|**Optional.** Most documents `.queryReferences()` may match. More than this is an error. `0` turns it off|
|maxReferenceDepth|number|10 when `backwardCompatibility` is `false`, otherwise no limit|**Optional.** Highest depth `.includeReferences(depth)` accepts. `0` turns it off|
|maxRegexLength|number|256 when `backwardCompatibility` is `false`, otherwise no limit|**Optional.** Longest regular expression pattern accepted by `.regex()`, `$regex` and `RegExp` values. `0` turns it off|
|skip|number|0|**Optional.** Number of objects skipped before the result is returned|
| indexes | object |**[see config below](https://github.com/contentstack/datasync-content-store-mongodb#detailed-configs)** |**Optional.** Not used by the SDK. The store creates the indexes, see its README|
|projections|object|**[see config below](https://github.com/contentstack/datasync-content-store-mongodb#detailed-configs)** |**Optional.** Mongodb projections. Keys provided here would be displayed/filtered out when fetching the result|
|options|object|**[see config below](https://github.com/contentstack/datasync-content-store-mongodb#detailed-configs)** |**Optional.** MongoDB connection options [Ref.](https://www.mongodb.com/docs/drivers/node/current/connect/mongoclient/) for more info|
|referenceDepth|number|2|**Optional** The default nested-reference-field depth that'd be considered when calling .includeReferences(). This can be overridden by passing a numerical argument to .includeReferences(4)|

### Config Overview

Here's an overview of the SDK's configurable properties

```ts
{
  contentStore: {
    collection: {
      asset: 'contents',
      entry: 'contents',
      schema: 'content_types',
    },
    backwardCompatibility: true,
    dbName: 'contentstack-db',
    indexes: {
      _content_type_uid: 1,
      locale: 1,
      uid: 1,
      updated_at: -1,
    },
    limit: 100,
    locale: 'en-us',
    maxLimit: 100000,
    // Set these explicitly in the default mode. With backwardCompatibility false they default to 30000, 100000, 10 and 256.
    maxTimeMS: 30000,
    maxReferenceResults: 100000,
    maxReferenceDepth: 10,
    maxRegexLength: 256,
    allowUnsafeWhere: false,
    allowReferenceRegex: false,
    // https://www.mongodb.com/docs/drivers/node/current/connect/mongoclient/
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
```

Options that MongoDB driver 7 no longer accepts (`useNewUrlParser`, `useUnifiedTopology`, `keepAlive`,
`autoReconnect`, `reconnectTries`, `reconnectInterval` and a few more) are dropped by `connect()`, with one console warning that names them (never their values).
`sslValidate` is dropped too, which turns server certificate validation on. Driver 7 replaces it with
`tlsAllowInvalidCertificates` (the opposite value: `sslValidate: false` becomes `tlsAllowInvalidCertificates: true`).

### Compatibility option

`contentStore.backwardCompatibility` is `true` by default. Set it to `false` to turn on these changes:

- Query limits. `maxTimeMS`, `maxReferenceResults`, `maxReferenceDepth` and `maxRegexLength` get the defaults in
  the table above. With `true` they have no limit unless you set them, and `connect()` logs one warning that
  names the limits that are not set.
- `$out` and `$merge` are rejected anywhere in a query object. With `true` they still reach MongoDB.
- Schema collection. The SDK reads content type schemas from `<locale>.contents`, where
  `datasync-content-store-mongodb` writes them by default. With `true` the SDK reads `<locale>.content_types`
  as before. An explicit `collection.schema` or `collectionName` in your config is always used as given.
  If your store config sets its own `collection.schema`, set the same value here.
- Limit cap. `.limit()` throws above `maxLimit` and a larger default `limit` is lowered to it. With `true` there
  is no cap and nothing throws.

These are closed in both modes, with no option to turn them off:

- `$where`, `$function`, `$accumulator`, `$mapReduce` and `mapReduce` are refused anywhere in a query object
  (`.query()`, `.find(query)`, `.findOne(query)`, `.count(query)`, `.queryReferences()`, `.and()`, `.or()`), also
  inside `$or`, `$and`, `$nor`, `$elemMatch` and arrays. A function value in `$where` is refused too.
- A query object cannot replace the content type, the locale or the uid of `entry(uid)`. The scope is always
  combined with `$and` and wins. A query that names `_content_type_uid` or `locale` (at the top level or inside `$and`)
  with another value than the scope throws `A query cannot replace the content type or the locale`. Before, it
  returned fewer documents and no error. A query that keeps the scope is accepted: the same value, `{$eq: value}`,
  `{$in: [value]}` (only the scope value in the list) and `{$exists: true}`. Anything else on those two keys is refused. A query with `$near`, `$nearSphere` or `$text`
  keeps working: it is sent as a direct child of the top level `$and` next to the scope, which MongoDB accepts.
- `.where()` throws unless `allowUnsafeWhere` is `true`.
- The structural checks below (function, `Map`, `Set`, `toBSON`, getters, `Proxy`, depth over 64).
- `.language()` takes letters, digits, `-` and `_` only (1 to 64 characters), and not the word `system`. `.ascending()` and `.descending()`
  refuse a field that starts with `$`. `.limit()` and `.skip()` take integers. `.includeReferences(NaN)` throws.
- `find(query)`, `count(query)`, `findOne(query)` and `fetch(query)` use their argument when no `.query()` came
  before. Earlier versions dropped it and returned the whole set.

The operator check protects against query objects that come from JSON, such as a request body. It is not a
barrier against code in the same process, which can build objects that hide an operator from it.

`backwardCompatibility` must be a boolean and `maxLimit` a non negative integer, anything else is a config error. Query
objects with a function, `Map` or `Set` value, a `toBSON` method (own or inherited), a getter property
(also on an array index), an array with its own iterator, a `Proxy`, or nesting deeper than 64 levels are rejected in both modes. The `queryReferences()` object is checked again
when `find()` runs.

These fixes are on whatever the value: `count()` and `includeCount()` use the whole filter (not the page),
`except()` no longer changes shared defaults, references load only the uids they need, and each `Stack` gets
its own copy of the config. A later `Stack` no longer inherits `dbName`, `url`, `collection` or `locale` from an
earlier one through the module default, so pass the full config to every `Stack`. `count()` and `includeCount()`
fall back to the older count (or a find) for filters that `countDocuments` refuses (`$where`, `$near`,
`$nearSphere`). `includeContentType()` looks the schema up by `_content_type_uid` as well as `uid`.

This release needs Node 20.19 or later and MongoDB 4.4 or later (driver 7).

### Security

- Never pass request input as a query object unless a schema checked it first. A query object is a MongoDB filter.
  Build it from fixed field names and check each value.
- Refused in both modes: `$where`, `$function`, `$accumulator`, `$mapReduce`, `mapReduce`. Also refused with
  `backwardCompatibility: false`: `$out`, `$merge`. A refused query throws before it reaches MongoDB.
- `.where()` runs JavaScript on the database server. It throws unless `allowUnsafeWhere` is `true`. Never pass
  request input to it.
- Never pass request input as a regular expression. A long or nested pattern can use the database CPU for a long time.
  `maxRegexLength` and `maxTimeMS` limit the damage, they do not make a pattern safe. `maxRegexLength` also measures the
  `regex` of `$regexMatch`, `$regexFind` and `$regexFindAll` inside `$expr`.
- `queryReferences()` filters inside Node, after the references are bound. `maxTimeMS` does not apply there and nothing
  can stop a pattern that backtracks. No check of the pattern can make that safe. With `backwardCompatibility: false`
  every regular expression in the object is refused (`$regex`, `RegExp` values, also under `$not`, `$in`, `$nor`,
  `$elemMatch` and any nesting), unless `allowReferenceRegex` is `true`. With the option a best effort check still
  refuses a pattern that is longer than `maxRegexLength`, holds a back reference, repeats a group that holds a
  quantifier or an alternation (`(a+)+`, `(a|b)*`), or has more than 3 variable quantifiers (`*`, `+`, `{n,}` and
  `{n,m}`). That check is not a guarantee. A pattern that passes can still block Node: `^\d+\d+\d+$` on a long text
  field is one. Use `.regex()` or `.query()` instead, MongoDB applies `maxTimeMS` to those. In both modes a `$regex`
  whose value is an array, an object or a number is refused, because MongoDB refuses it as well. `$regex: undefined` and
  `$regex: null` still work in the default mode, as before, and are refused with `backwardCompatibility: false`.
  `queryReferences()` filters with a copy of the object made when `find()` starts, so a change to your object after
  that has no effect. In the
  default mode the length cap applies when `maxRegexLength` is set, and one warning is logged per process.
  `maxReferenceResults` bounds how many documents are scanned.
- Limits: `maxTimeMS` (queries and counts), `maxReferenceResults` (`queryReferences()`), `maxReferenceDepth`
  (`includeReferences()`), `maxRegexLength`, `maxLimit` (`.limit()`, only with `backwardCompatibility: false`).
  Set them explicitly in the default mode.
- `connect()` warns, with option names only, when the options or the URL turn off TLS checks
  (`tlsAllowInvalidCertificates`, `tlsAllowInvalidHostnames`, `tlsInsecure` and the two revocation options).
  A bad connection URL is reported without its value, so a password never reaches a log.
- The warning about missing limits comes from `connect()`. If you pass your own `db` to `Stack` and never call
  `connect()`, no warning is shown.

### Sample SDK Query

Here's a sample SDK query to get started.

Learn more on how to query using datasync-mongodb-sdk [here](https://contentstack.github.io/datasync-mongodb-sdk/).

```ts
import { Contentstack } from 'datasync-mongodb-sdk'
const Stack = Contentstack.Stack(config)

Stack.connect()
  .then(() => {
    return Stack.contentType('blog')
      .entries()
      .language('en-gb') // Optional. If not provided, defaults to en-us
      .include(['authors'])
      .includeCount()
      .includeContentType()
      .queryReferences({'authors.firstName': 'R.R. Martin'})
      .then((result) => {
        // Your result would be
        // {
        //   entries: [...], // All entries, who's first name is R.R. Martin
        //   content_type_uid: 'blog',
        //   locale: 'es-es',
        //   content_type: {...}, // Blog content type's schema
        //   count: 3, // Total count of blog content type
        // }
      })
  })
  .catch((error) => {
    // handle errors..
  })
```
> Important: You need to call .connect(), to initiate SDK queries!

Once you have initialized the SDK, you can start querying on mongodb

### Querying
- Notes
  - By default, 'content_type_uid' and 'locale' keys as part of the response.
  - If `.language()` is not provided, then the 1st language, provided in `config.defaultLocale` would be considered.
  - If querying for a single entry/asset (using `.entry()` OR `.findOne()`), the result will be an object i.e. `{ entry: {} }`, if the entry or asset is not found, `{ entry: null }` will be returned.
  - Querying multiple entries, would return `{ entries: [ {...} ] }`.
  - By default, all entry responses would include their referred assets. If `.excludeReferences()` is called, no references (including assets) would **not** be returned in the response.

- Query a single entry
```ts
// Sample 1. Returns the 1st entry that matches query filters
Stack.contentType('blog')
  .entry() // OR .asset()
  .find()
  .then((result) => {
    // Response
    // result = {
    //   entry: any | null,
    //   content_type_uid: string,
    //   locale: string,
    // }
  })
  .catch(reject)

// Sample 2. Returns the 1st entry that matches query filters
Stack.contentType('blogs')
  .entries() // for .assets() 
  .findOne()
  .then((result) => {
    // Response
    // result = {
    //   entry: any | null,
    //   content_type_uid: string,
    //   locale: string,
    // }
  })
  .catch(reject)
```

- Querying a set of entries, assets or content types
```ts
Stack.contentType('blog')
  .entries() // for .assets() 
  .includeCount()
  .find()
  .then((result) => {
    // Response
    // result = {
    //   entry: any | null,
    //   content_type_uid: string,
    //   count: number,
    //   locale: string,
    // }
  })
  .catch(reject)
```

## Advanced Queries

In order to learn more about advance queries please refer the API documentation, [here](https://contentstack.github.io/datasync-mongodb-sdk/).

### Further Reading

- [Getting started with Contentstack DataSync](https://www.contentstack.com/docs/guide/synchronization/contentstack-datasync)    
- [Contentstack DataSync](https://www.contentstack.com/docs/guide/synchronization/contentstack-datasync/configuration-files-for-contentstack-datasync) doc lists the configuration for different modules

### Support and Feature requests

If you have any issues working with the library, please file an issue [here](https://github.com/contentstack/datasync-mongodb-sdk/issues) at Github.

You can send us an e-mail at [support@contentstack.com](mailto:support@contentstack.com) if you have any support or feature requests. Our support team is available 24/7 on the intercom. You can always get in touch and give us an opportunity to serve you better!

### License

This repository is published under the [MIT license](LICENSE).
