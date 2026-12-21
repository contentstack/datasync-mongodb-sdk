/*!
 * Contentstack DataSync Mongodb SDK
 * Copyright (c) 2019 Contentstack LLC
 * MIT Licensed
 */
/**
 * Checks that the MongoDB connection URL is a non empty string.
 * The error never contains the value, because a URL can hold a password.
 * @param uri - MongoDB connection URL
 * @returns The same URL
 * @throws Error when the URL is not a non empty string
 */
export declare const validateURI: (uri: any) => string;
export declare const STRICT_DEFAULTS: {
    maxReferenceDepth: number;
    maxReferenceResults: number;
    maxRegexLength: number;
    maxTimeMS: number;
};
/**
 * Resolves a limit option for the current mode.
 * An explicit value (0 included) always wins. When the option is not set, the strict default applies
 * with backwardCompatibility false, and there is no limit with true.
 * @param contentStore - The contentStore config
 * @param name - maxTimeMS, maxReferenceResults, maxReferenceDepth or maxRegexLength
 * @returns The limit, or 0 for no limit
 */
export declare const resolveLimit: (contentStore: any, name: string) => number;
export declare const hasCountUnsafeOperator: (value: any, depth?: number) => boolean;
export declare const validateConfig: (config: any) => void;
export declare const getCollectionName: ({ locale, content_type_uid }: {
    locale: any;
    content_type_uid: any;
}, collection: any) => string;
export declare const CODE_OPERATORS: string[];
export declare const FORBIDDEN_OPERATORS: string[];
/** Deepest nesting the query walk accepts. A deeper query is refused. */
export declare const MAX_QUERY_DEPTH = 64;
export interface IWalkOptions {
    /** Operator keys to refuse. Defaults to FORBIDDEN_OPERATORS */
    operators?: string[];
    /** Longest `$regex` string or RegExp source accepted. 0 or undefined means no limit */
    maxRegexLength?: number;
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
export declare const findForbiddenOperator: (value: any, depth?: number, options?: IWalkOptions) => string | undefined;
/**
 * @private
 * @method removeLegacyOptions
 * @description Returns a copy of the MongoClient options without the options driver 7 no longer accepts
 * @param {object} options - MongoClient options from config
 * @returns {object}
 */
export declare const removeLegacyOptions: (options?: any) => any;
/**
 * Logs one warning when the connection options, or the options inside the URL, switch TLS checks off.
 * The warning has option names only, never values and never the URL.
 * @param url - MongoDB connection URL
 * @param options - MongoClient options from config
 * @returns The names of the weak options found
 */
export declare const warnWeakConnectionOptions: (url: string, options?: any) => string[];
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
export declare const isSafeRegexPattern: (pattern: string, maxLength?: number) => boolean;
/**
 * Collects every regular expression pattern in a query object: `$regex` strings, RegExp values and BSONRegExp values.
 * @param value - Query object (already checked by `findForbiddenOperator`)
 * @param found - Result list, leave out
 * @param depth - Current depth, leave out
 * @returns The patterns found
 */
export declare const collectRegexPatterns: (value: any, found?: string[], depth?: number) => string[];
/**
 * Finds a `$regex` whose value MongoDB would refuse and sift would run: an array, an object or a number.
 * In strict mode every value that is not a string, a RegExp or a BSONRegExp counts (`undefined`, `null`, a boolean too).
 * In the default mode `undefined` and `null` pass, as before: sift turns them into a pattern.
 * @param value - Query object (already checked by `findForbiddenOperator`)
 * @param depth - Current depth, leave out
 * @param strict - `true` with backwardCompatibility false
 * @returns `true` when one is found
 */
export declare const hasInvalidRegexValue: (value: any, depth?: number, strict?: boolean) => boolean;
