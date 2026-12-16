/*!
 * Contentstack DataSync Mongodb SDK
 * Copyright (c) 2019 Contentstack LLC
 * MIT Licensed
 */
/**
 * @private
 * @method validateURI
 * @description
 * Validates the mongodb 'uri' passed
 * @param {string} uri - Mongodb connection 'uri' string
 * @returns {string} - Returns the `uri` after validating it, else throws an error
 */
export declare const validateURI: (uri: any) => string;
/**
 * @private
 * @method checkCyclic
 * @summary Checks for `cyclic` references
 * @param {string} uid Uid to check if it exists on `map`
 * @param {object} mapping Map of the uids tracked thusfar
 * @returns {boolean} Returns `true` if the `uid` is part of the map (i.e. cyclic)
 */
export declare const checkCyclic: (uid: any, mapping: any) => boolean;
export declare const hasCountUnsafeOperator: (value: any, depth?: number) => boolean;
export declare const validateConfig: (config: any) => void;
export declare const getCollectionName: ({ locale, content_type_uid }: {
    locale: any;
    content_type_uid: any;
}, collection: any) => string;
/**
 * @private
 * @method findForbiddenOperator
 * @description Walks a user query object and returns the first operator that runs code on the server
 * (or writes), or `undefined` when the query is clean
 * @param {any} value - Query object, array or primitive
 * @returns {string | undefined}
 */
export declare const MAX_QUERY_DEPTH = 64;
export declare const findForbiddenOperator: (value: any, depth?: number) => string | undefined;
/**
 * @private
 * @method removeLegacyOptions
 * @description Returns a copy of the MongoClient options without the options driver 7 no longer accepts
 * @param {object} options - MongoClient options from config
 * @returns {object}
 */
export declare const removeLegacyOptions: (options?: any) => any;
