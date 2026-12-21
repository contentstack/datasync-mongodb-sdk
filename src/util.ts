/*!
 * Contentstack DataSync Mongodb SDK
 * Copyright (c) 2019 Contentstack LLC
 * MIT Licensed
 */

import { types as utilTypes } from 'util'
import { ErrorMessages } from './messages'

/**
 * Checks that the MongoDB connection URL is a non empty string.
 * The error never contains the value, because a URL can hold a password.
 * @param uri - MongoDB connection URL
 * @returns The same URL
 * @throws Error when the URL is not a non empty string
 */
export const validateURI = (uri) => {
  if (typeof uri !== 'string' || uri.length === 0) {
    throw new Error(ErrorMessages.INVALID_MONGODB_URI)
  }

  return uri
}

// countDocuments runs an aggregation $match, which refuses these operators
const COUNT_UNSAFE_OPERATORS = ['$where', '$near', '$nearSphere']

// Options that set a limit. null or undefined means the default of the mode, 0 means no limit.
const LIMIT_OPTIONS = ['maxTimeMS', 'maxReferenceResults', 'maxReferenceDepth', 'maxRegexLength']

// Defaults that apply only when backwardCompatibility is false
export const STRICT_DEFAULTS = {
  maxReferenceDepth: 10,
  maxReferenceResults: 100000,
  maxRegexLength: 256,
  maxTimeMS: 30000,
}

/**
 * Resolves a limit option for the current mode.
 * An explicit value (0 included) always wins. When the option is not set, the strict default applies
 * with backwardCompatibility false, and there is no limit with true.
 * @param contentStore - The contentStore config
 * @param name - maxTimeMS, maxReferenceResults, maxReferenceDepth or maxRegexLength
 * @returns The limit, or 0 for no limit
 */
export const resolveLimit = (contentStore, name: string): number => {
  const value = contentStore[name]
  if (typeof value === 'number') {
    return value
  }

  return (contentStore.backwardCompatibility === false) ? STRICT_DEFAULTS[name] : 0
}

const validateContentStore = (contentStore) => {
  if (typeof contentStore.dbName !== 'string' || contentStore.dbName.length === 0) {
    throw new Error(ErrorMessages.INVALID_DBNAME)
  }

  if (typeof contentStore.backwardCompatibility !== 'boolean') {
    throw new Error(ErrorMessages.INVALID_BACKWARD_COMPATIBILITY)
  }

  if (!Number.isInteger(contentStore.maxLimit) || contentStore.maxLimit < 0) {
    throw new Error(ErrorMessages.INVALID_MAX_LIMIT)
  }

  if (typeof contentStore.allowUnsafeWhere !== 'boolean') {
    throw new Error(ErrorMessages.INVALID_ALLOW_UNSAFE_WHERE)
  }

  if (typeof contentStore.allowReferenceRegex !== 'boolean') {
    throw new Error(ErrorMessages.INVALID_ALLOW_REFERENCE_REGEX)
  }

  LIMIT_OPTIONS.forEach((name) => {
    const value = contentStore[name]
    if (value !== null && value !== undefined && (!Number.isInteger(value) || value < 0)) {
      throw new Error(ErrorMessages.INVALID_LIMIT_OPTION(name))
    }
  })

  if (typeof contentStore.collectionName === 'string') {
    contentStore.collection = {
      asset: contentStore.collectionName,
      entry: contentStore.collectionName,
      schema: contentStore.collectionName,
    }

    delete contentStore.collectionName
  }

  return
}

export const hasCountUnsafeOperator = (value: any, depth = 0): boolean => {
  if (value === null || typeof value !== 'object') {
    return false
  }
  if (depth > MAX_QUERY_DEPTH) {
    return true
  }
  if (Array.isArray(value)) {
    return value.some((item) => hasCountUnsafeOperator(item, depth + 1))
  }

  return Object.keys(value).some((key) => COUNT_UNSAFE_OPERATORS.indexOf(key) !== -1
    || hasCountUnsafeOperator(value[key], depth + 1))
}

export const validateConfig = (config) => {
  validateContentStore(config.contentStore)

  return
}

export const getCollectionName = ({locale, content_type_uid}, collection) => {
  switch (content_type_uid) {
    case '_assets':
      return `${locale}.${collection.asset}`
    case '_content_types':
      return `${locale}.${collection.schema}`
    default:
      return `${locale}.${collection.entry}`
  }
}

// Operators that run code. Refused in a query object in every mode.
export const CODE_OPERATORS = ['$where', '$function', '$accumulator', '$mapReduce', 'mapReduce']
// Refused with backwardCompatibility false: the code operators and the operators that write
export const FORBIDDEN_OPERATORS = CODE_OPERATORS.concat(['$out', '$merge'])

/** Deepest nesting the query walk accepts. A deeper query is refused. */
export const MAX_QUERY_DEPTH = 64

export interface IWalkOptions {
  /** Operator keys to refuse. Defaults to FORBIDDEN_OPERATORS */
  operators?: string[],
  /** Longest `$regex` string or RegExp source accepted. 0 or undefined means no limit */
  maxRegexLength?: number,
}

// Aggregation expressions that take a pattern in their `regex` field
const REGEX_EXPRESSIONS = ['$regexMatch', '$regexFind', '$regexFindAll']

// Length of the pattern of a string, a RegExp or a BSONRegExp. 0 for anything else.
const regexLength = (value: any): number => {
  if (typeof value === 'string') {
    return value.length
  }
  if (value instanceof RegExp) {
    return value.source.length
  }
  if (value && value._bsontype === 'BSONRegExp' && typeof value.pattern === 'string') {
    return value.pattern.length
  }

  return 0
}

/**
 * Walks a query object that a caller passed and returns the first thing that must be refused,
 * or `undefined` when the query is clean. It refuses the operator keys in `options.operators`
 * (at any depth, in arrays too, to MAX_QUERY_DEPTH), a `$regex` (or the `regex` of `$regexMatch`, `$regexFind`, `$regexFindAll`) longer than `options.maxRegexLength`,
 * and values that could show the walk something other than what the driver sends
 * (Proxy, function, Map, Set, toBSON, DBRef, getters, nesting too deep).
 * @param value - Query object, array or primitive
 * @param depth - Current depth, leave out
 * @param options - Operators to refuse and the regex length limit
 * @returns The offending operator or a short description, or `undefined`
 */
export const findForbiddenOperator = (value: any, depth = 0, options: IWalkOptions = {}): string | undefined => {
  const operators = options.operators || FORBIDDEN_OPERATORS
  const maxRegex = options.maxRegexLength || 0
  // fail closed: a query nested deeper than the walk checks is refused, never passed on as clean
  if (depth > MAX_QUERY_DEPTH) {
    return '(query nesting too deep)'
  }
  if ((typeof value === 'object' || typeof value === 'function') && value !== null && utilTypes.isProxy(value)) {
    // a Proxy can answer differently for the walk and for the driver
    return '(Proxy value)'
  }
  if (typeof value === 'function' || value instanceof Map || value instanceof Set) {
    // a function (toBSON) or a Map is serialised to something this walk cannot see
    return '(function, Map or Set value)'
  }
  if (value === null || typeof value !== 'object') {
    return undefined
  }
  if (maxRegex > 0 && regexLength(value) > maxRegex) {
    return 'regular expression (longer than ' + maxRegex + ' characters)'
  }
  if ('toBSON' in value) {
    // toBSON anywhere on the prototype chain can return another object when the driver serialises the query
    return '(toBSON value)'
  }
  if (value._bsontype === 'DBRef') {
    // the driver writes the extra fields of a DBRef into the filter, this walk does not see them
    return '(DBRef value)'
  }
  if (utilTypes.isUint8Array(value)) {
    // Buffer and Uint8Array are written as binary, there is nothing to find inside them.
    // The driver writes every other view as a plain object, so those are walked below.
    return undefined
  }
  if (Array.isArray(value)) {
    if (Object.prototype.hasOwnProperty.call(value, Symbol.iterator)) {
      // the driver reads by index, an own iterator could show this walk something else
      return '(array with its own iterator)'
    }
    // walk by index over own data properties, the way the driver reads the array
    for (let i = 0; i < value.length; i++) {
      const descriptor = Object.getOwnPropertyDescriptor(value, String(i))
      if (descriptor && (descriptor.get || descriptor.set)) {
        return '(getter property)'
      }
      if (!descriptor && i in value) {
        // a hole that the prototype fills: the driver reads it, the own properties do not show it
        return '(inherited array item)'
      }
      const found = findForbiddenOperator(descriptor ? descriptor.value : undefined, depth + 1, options)
      if (found) {
        return found
      }
    }

    return undefined
  }
  for (const key of Object.keys(value)) {
    if (operators.indexOf(key) !== -1) {
      return key
    }
    if (maxRegex > 0 && key === '$regex' && regexLength(value[key]) > maxRegex) {
      return '$regex (longer than ' + maxRegex + ' characters)'
    }
    if (maxRegex > 0 && REGEX_EXPRESSIONS.indexOf(key) !== -1 && value[key] && typeof value[key] === 'object'
      && regexLength(value[key].regex) > maxRegex) {
      // $expr: {$regexMatch: {input, regex}} and the two other expressions that take a pattern
      return 'regular expression in ' + key + ' (longer than ' + maxRegex + ' characters)'
    }
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    if (descriptor && (descriptor.get || descriptor.set)) {
      // a getter can answer differently each time it is read
      return '(getter property)'
    }
    const found = findForbiddenOperator(value[key], depth + 1, options)
    if (found) {
      return found
    }
  }

  return undefined
}

// Connection options that driver 7 rejects ("option x is not supported"). Older configs still carry them.
// Each name was checked against driver 7.10.1: building a MongoClient with it throws "option x is not supported".
// keepAliveInitialDelay is still accepted by the driver, so it is kept.
const REMOVED_DRIVER_OPTIONS = ['useNewUrlParser', 'useUnifiedTopology', 'keepAlive', 'autoReconnect',
  'reconnectTries', 'reconnectInterval', 'bufferMaxEntries', 'sslValidate', 'poolSize', 'useCreateIndex',
  'useFindAndModify', 'native_parser', 'domainsEnabled', 'validateOptions', 'loggerLevel']

/**
 * @private
 * @method removeLegacyOptions
 * @description Returns a copy of the MongoClient options without the options driver 7 no longer accepts
 * @param {object} options - MongoClient options from config
 * @returns {object}
 */
export const removeLegacyOptions = (options: any = {}) => {
  const copy = { ...options }
  const dropped = REMOVED_DRIVER_OPTIONS.filter((name) => Object.prototype.hasOwnProperty.call(copy, name))
  dropped.forEach((name) => delete copy[name])
  if (dropped.length > 0) {
    // names only, never values
    let message = `datasync-mongodb-sdk: MongoDB driver 7 does not support these connection options, they were dropped: ${dropped.join(', ')}.`
    if (dropped.indexOf('sslValidate') !== -1) {
      message += ' sslValidate was dropped, so server certificate validation is now ON. To turn it off use'
        + ' tlsAllowInvalidCertificates: true (the opposite value of sslValidate).'
    }
    console.warn(message)
  }

  return copy
}

// Connection options that weaken TLS. Names are compared in lower case, URI option names are case insensitive.
const WEAK_TLS_OPTIONS = ['tlsallowinvalidcertificates', 'tlsallowinvalidhostnames', 'tlsinsecure',
  'tlsdisableocspendpointcheck', 'tlsdisablecertificaterevocationcheck']

/**
 * Logs one warning when the connection options, or the options inside the URL, switch TLS checks off.
 * The warning has option names only, never values and never the URL.
 * @param url - MongoDB connection URL
 * @param options - MongoClient options from config
 * @returns The names of the weak options found
 */
export const warnWeakConnectionOptions = (url: string, options: any = {}): string[] => {
  const found: string[] = []
  Object.keys(options || {}).forEach((name) => {
    if (WEAK_TLS_OPTIONS.indexOf(name.toLowerCase()) !== -1 && options[name] === true) {
      found.push(name)
    }
  })
  const queryStart = (typeof url === 'string') ? url.indexOf('?') : -1
  if (queryStart !== -1) {
    url.slice(queryStart + 1).split('&').forEach((pair) => {
      const [name, value] = pair.split('=')
      if (WEAK_TLS_OPTIONS.indexOf(name.toLowerCase()) !== -1 && String(value).toLowerCase() === 'true') {
        found.push(name)
      }
    })
  }
  if (found.length > 0) {
    console.warn(`datasync-mongodb-sdk: these connection options switch TLS checks off: ${found.join(', ')}. `
      + 'Use them only against a test database.')
  }

  return found
}

// `{n}`, `{n,}` and `{n,m}` of any length. Sticky, so it reads at `lastIndex` without copying the pattern.
const REPEAT_COUNT = /\{(\d+)(,(\d*))?\}/y
const stripZeros = (digits: string): string => digits.replace(/^0+(?=\d)/, '')

/**
 * Best effort filter for a regular expression pattern that is to run inside Node, where nothing can stop it.
 * It is NOT a guarantee: a pattern that passes can still block the event loop (for example `^\\d+\\d+\\d+$` on a long value).
 * It refuses: a pattern longer than `maxLength` (0 means no length limit), a back reference,
 * a group that holds a quantifier or an alternation and is itself repeated (the shape of catastrophic
 * backtracking, such as `(a+)+` or `(a|a)*`), and more than 3 variable quantifiers (`*`, `+`, `{n,}` and
 * `{n,m}` with m above n, whatever the size of the numbers).
 * The check is deliberately strict. A pattern it refuses can still run in MongoDB through `.regex()`.
 * @param pattern - Pattern source, without the slashes
 * @param maxLength - Longest pattern accepted, 0 for no limit
 * @returns `true` when the pattern passes the check
 */
export const isSafeRegexPattern = (pattern: string, maxLength = 0): boolean => {
  if (maxLength > 0 && pattern.length > maxLength) {
    return false
  }
  const groups: Array<{ quant: boolean, alt: boolean }> = []
  let unbounded = 0
  let i = 0
  // reads a quantifier at position `at`. Returns its length and whether it can repeat more than a fixed number
  // of times (`*`, `+`, `{n,}`, `{n,m}` with m above n). Reads the whole repeat count, whatever its length.
  const quantifierAt = (at: number): { length: number, unbounded: boolean } | undefined => {
    const c = pattern[at]
    if (c === '*' || c === '+') {
      return { length: 1, unbounded: true }
    }
    if (c === '?') {
      return { length: 1, unbounded: false }
    }
    if (c === '{') {
      REPEAT_COUNT.lastIndex = at
      const m = REPEAT_COUNT.exec(pattern)
      if (m) {
        const variable = m[2] !== undefined && (m[3] === '' || stripZeros(m[3]) !== stripZeros(m[1]))

        return { length: m[0].length, unbounded: variable }
      }
    }

    return undefined
  }
  const markQuantified = () => {
    if (groups.length > 0) {
      groups[groups.length - 1].quant = true
    }
  }
  while (i < pattern.length) {
    const c = pattern[i]
    if (c === '\\') {
      const next = pattern[i + 1]
      if (next === undefined || (next >= '1' && next <= '9') || next === 'k') {
        // back reference (or a trailing backslash, which is not a valid pattern)
        return false
      }
      i += 2
    } else if (c === '[') {
      i++
      while (i < pattern.length && pattern[i] !== ']') {
        i += (pattern[i] === '\\') ? 2 : 1
      }
      i++
    } else if (c === '(') {
      groups.push({ quant: false, alt: false })
      i++
      if (pattern[i] === '?') {
        // (?: (?= (?! (?<= (?<! (?<name>
        i++
      }
      continue
    } else if (c === '|') {
      if (groups.length > 0) {
        groups[groups.length - 1].alt = true
      }
      i++
      continue
    } else if (c === ')') {
      const group = groups.pop()
      i++
      const q = quantifierAt(i)
      if (group && groups.length > 0) {
        // what an inner group holds counts for the group around it
        groups[groups.length - 1].quant = groups[groups.length - 1].quant || group.quant
        groups[groups.length - 1].alt = groups[groups.length - 1].alt || group.alt
      }
      if (group && q && pattern[i] !== '?') {
        if (group.quant || group.alt) {
          return false
        }
        markQuantified()
        unbounded += q.unbounded ? 1 : 0
        i += q.length
        if (pattern[i] === '?') {
          i++
        }
      }
      continue
    } else {
      // a quantifier on a single atom (the atom, escape or class before it was read already)
      const q = quantifierAt(i)
      if (q) {
        markQuantified()
        unbounded += q.unbounded ? 1 : 0
        i += q.length
        if (pattern[i] === '?') {
          // lazy form
          i++
        }
        continue
      }
      i++
      continue
    }
  }

  return unbounded <= 3
}

/**
 * Collects every regular expression pattern in a query object: `$regex` strings, RegExp values and BSONRegExp values.
 * @param value - Query object (already checked by `findForbiddenOperator`)
 * @param found - Result list, leave out
 * @param depth - Current depth, leave out
 * @returns The patterns found
 */
export const collectRegexPatterns = (value: any, found: string[] = [], depth = 0): string[] => {
  if (value === null || typeof value !== 'object' || depth > MAX_QUERY_DEPTH) {
    return found
  }
  if (value instanceof RegExp) {
    found.push(value.source)

    return found
  }
  if (value._bsontype === 'BSONRegExp' && typeof value.pattern === 'string') {
    found.push(value.pattern)

    return found
  }
  if (Array.isArray(value)) {
    value.forEach((item) => collectRegexPatterns(item, found, depth + 1))

    return found
  }
  for (const key of Object.keys(value)) {
    if (key === '$regex' && typeof value[key] === 'string') {
      found.push(value[key])
    } else {
      collectRegexPatterns(value[key], found, depth + 1)
    }
  }

  return found
}

/**
 * Finds a `$regex` whose value MongoDB would refuse and sift would run: an array, an object or a number.
 * In strict mode every value that is not a string, a RegExp or a BSONRegExp counts (`undefined`, `null`, a boolean too).
 * In the default mode `undefined` and `null` pass, as before: sift turns them into a pattern.
 * @param value - Query object (already checked by `findForbiddenOperator`)
 * @param depth - Current depth, leave out
 * @param strict - `true` with backwardCompatibility false
 * @returns `true` when one is found
 */
export const hasInvalidRegexValue = (value: any, depth = 0, strict = true): boolean => {
  if (value === null || typeof value !== 'object' || depth > MAX_QUERY_DEPTH
    || value instanceof RegExp || value._bsontype === 'BSONRegExp') {
    return false
  }
  if (Array.isArray(value)) {
    return value.some((item) => hasInvalidRegexValue(item, depth + 1, strict))
  }

  return Object.keys(value).some((key) => {
    if (key === '$regex') {
      const v = value[key]
      const ok = typeof v === 'string' || v instanceof RegExp || (v !== null && typeof v === 'object' && v._bsontype === 'BSONRegExp')
      if (ok) {
        return false
      }
      if (!strict && (v === undefined || v === null || typeof v === 'boolean')) {
        return false
      }

      return true
    }

    return hasInvalidRegexValue(value[key], depth + 1, strict)
  })
}
