/*!
 * Contentstack DataSync Mongodb SDK
 * Copyright (c) 2019 Contentstack LLC
 * MIT Licensed
 */

import { uniq } from 'lodash'
import { types as utilTypes } from 'util'
import { ErrorMessages } from './messages'

/**
 * @private
 * @method validateURI
 * @description
 * Validates the mongodb 'uri' passed
 * @param {string} uri - Mongodb connection 'uri' string
 * @returns {string} - Returns the `uri` after validating it, else throws an error
 */
export const validateURI = (uri) => {
  if (typeof uri !== 'string' || uri.length === 0) {
    throw new Error(ErrorMessages.INVALID_MONGODB_URI(uri))
  }

  return uri
}

/**
 * @private
 * @method checkCyclic
 * @summary Checks for `cyclic` references
 * @param {string} uid Uid to check if it exists on `map`
 * @param {object} mapping Map of the uids tracked thusfar
 * @returns {boolean} Returns `true` if the `uid` is part of the map (i.e. cyclic)
 */
export const checkCyclic = (uid, mapping) => {
  let flag = false
  let list = [uid]
  // tslint:disable-next-line: prefer-for-of
  for (let i = 0; i < list.length; i++) {
    const parent = getParents(list[i], mapping)
    if (parent.indexOf(uid) !== -1) {
      flag = true
      break
    }
    list = uniq(list.concat(parent))
  }

  return flag
}

const getParents = (child, mapping) => {
  const parents = []
  for (const key in mapping) {
    if (mapping[key].indexOf(child) !== -1) {
      parents.push(key)
    }
  }

  return parents
}

// countDocuments runs an aggregation $match, which refuses these operators
const COUNT_UNSAFE_OPERATORS = ['$where', '$near', '$nearSphere']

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

const FORBIDDEN_OPERATORS = ['$where', '$function', '$accumulator', '$mapReduce', 'mapReduce', '$out', '$merge']

/**
 * @private
 * @method findForbiddenOperator
 * @description Walks a user query object and returns the first operator that runs code on the server
 * (or writes), or `undefined` when the query is clean
 * @param {any} value - Query object, array or primitive
 * @returns {string | undefined}
 */
export const MAX_QUERY_DEPTH = 64

export const findForbiddenOperator = (value: any, depth = 0): string | undefined => {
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
      const found = findForbiddenOperator(descriptor ? descriptor.value : undefined, depth + 1)
      if (found) {
        return found
      }
    }

    return undefined
  }
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_OPERATORS.indexOf(key) !== -1) {
      return key
    }
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    if (descriptor && (descriptor.get || descriptor.set)) {
      // a getter can answer differently each time it is read
      return '(getter property)'
    }
    const found = findForbiddenOperator(value[key], depth + 1)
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
