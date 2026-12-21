/**
 * Centralized error messages and warnings for the DataSync MongoDB SDK
 * This file contains all user-facing messages for consistency and maintainability
 */

export const ErrorMessages = {
  // Configuration errors
  INVALID_MONGODB_URI: 'MongoDB connection URL must be a non empty string',
  INVALID_BACKWARD_COMPATIBILITY: 'contentStore.backwardCompatibility must be a boolean (true or false)',
  INVALID_MAX_LIMIT: 'contentStore.maxLimit must be a non negative integer (0 turns the cap off)',
  INVALID_ALLOW_REFERENCE_REGEX: 'contentStore.allowReferenceRegex must be a boolean (true or false)',
  INVALID_ALLOW_UNSAFE_WHERE: 'contentStore.allowUnsafeWhere must be a boolean (true or false)',
  INVALID_LIMIT_OPTION: (name: string) => `contentStore.${name} must be a non negative integer (0 means no limit)`,
  INVALID_DBNAME: 'Content store dbName should be of type string and not empty',

  // Sorting errors
  INVALID_ASCENDING_PARAMS: 'Invalid parameters for .ascending(). Expected a valid string field name',
  INVALID_DESCENDING_PARAMS: 'Invalid parameters for .descending(). Expected a valid string field name',

  INVALID_SORT_FIELD: 'Invalid sort field. A field name must not start with $',

  // Language errors
  INVALID_LANGUAGE_PARAMS: 'Invalid parameters for .language(). Expected a language code of 1 to 64 letters, digits, - or _',

  // Logical operator errors
  INVALID_AND_PARAMS: 'Invalid parameters for .and(). Expected an array of query objects',
  INVALID_OR_PARAMS: 'Invalid parameters for .or(). Expected an array of query objects',

  // Comparison operator errors
  INVALID_LESSTHAN_PARAMS: 'Invalid key or value parameters for .lessThan(). Expected a string key and a value',
  INVALID_LESSTHAN_OR_EQUAL_PARAMS: 'Invalid key or value parameters for .lessThanOrEqualTo(). Expected a string key and a value',
  INVALID_GREATERTHAN_PARAMS: 'Invalid key or value parameters for .greaterThan(). Expected a string key and a value',
  INVALID_GREATERTHAN_OR_EQUAL_PARAMS: 'Invalid key or value parameters for .greaterThanOrEqualTo(). Expected a string key and a value',
  INVALID_NOTEQUAL_PARAMS: 'Invalid key or value parameters for .notEqualTo(). Expected a string key and a value',
  INVALID_CONTAINED_IN_PARAMS: 'Invalid key or value parameters for .containedIn(). Expected a string key and an array value',
  INVALID_NOT_CONTAINED_IN_PARAMS: 'Invalid key or value parameters for .notContainedIn(). Expected a string key and an array value',
  INVALID_EXISTS_PARAMS: 'Invalid key parameter for .exists(). Expected a valid string field name',
  INVALID_NOT_EXISTS_PARAMS: 'Invalid key parameter for .notExists(). Expected a valid string field name',

  // Content type errors
  MISSING_CONTENT_TYPE_UID: 'Content type UID is required. Please provide a valid content type UID',
  MISSING_CONTENT_TYPE_FOR_ENTRY: 'Please call .contentType() before .entry()',
  MISSING_CONTENT_TYPE_FOR_ENTRIES: 'Please call .contentType() before .entries()',

  // Pagination errors
  INVALID_LIMIT_VALUE: 'Invalid value for .limit(). Expected a non-negative integer',
  LIMIT_ABOVE_MAXIMUM: (value: number, max: number) => `Invalid value for .limit(): ${value} is above the maximum of ${max}. Page through the results with .skip(), or raise contentStore.maxLimit`,
  INVALID_SKIP_VALUE: 'Invalid value for .skip(). Expected a non-negative integer',

  // Projection errors
  INVALID_ONLY_PARAMS: 'Invalid field values for .only(). Expected a non-empty array of field names',
  INVALID_EXCEPT_PARAMS: 'Invalid field values for .except(). Expected a non-empty array of field names',

  // Query errors
  INVALID_REGEX_PARAMS: 'Invalid field or pattern parameters for .regex(). Expected string values for both field and pattern',
  INVALID_TAGS_PARAMS: 'Invalid field values for .tags(). Expected an array of tag values',
  INVALID_WHERE_PARAMS: 'Invalid expression for .where(). Expected a valid expression or function',
  INVALID_QUERY_REFERENCES_PARAMS: 'Invalid query object for .queryReferences(). Expected a valid query object',
  INVALID_INCLUDE_PARAMS: 'Invalid reference field path for .include(). Expected a valid string or array of strings',

  INVALID_REFERENCE_DEPTH: (max: number) => `Invalid depth for .includeReferences(). Expected ${max > 0 ? `an integer from 0 to ${max}` : 'a finite number'}`,

  // Query safety errors
  FORBIDDEN_QUERY_OPERATOR: (operator: string) => `The query operator ${operator} is not allowed in a query object. See the Security section of the README`,
  WHERE_NOT_ALLOWED: 'The query operator $where is not allowed. .where() works only with contentStore.allowUnsafeWhere set to true, and never with request input',
  REGEX_TOO_LONG: (max: number) => `The regular expression is longer than the maximum of ${max} characters (contentStore.maxRegexLength)`,
  SCOPE_REPLACED: (key: string) => `The query names ${key} with a value other than the one of the current scope. A query cannot replace the content type or the locale. Use .contentType() and .language() instead`,
  UNSAFE_REFERENCE_REGEX: (max: number) => `.queryReferences() runs regular expressions inside Node, where nothing can stop them. This pattern is refused: it is${max > 0 ? ` longer than ${max} characters, or it is` : ''} a back reference, a repeated group that holds a quantifier or an alternation, or has more than 3 variable quantifiers. Filter on the field with .query() or .regex() instead, MongoDB applies maxTimeMS to those`,
  REFERENCE_REGEX_NOT_ALLOWED: '.queryReferences() runs regular expressions inside Node, where nothing can stop them, and no check of a pattern can make that safe. With backwardCompatibility false they are refused unless contentStore.allowReferenceRegex is true. Filter on the field with .query() or .regex() instead, MongoDB applies maxTimeMS to those',
  INVALID_REGEX_VALUE: 'A $regex in .queryReferences() must be a string or a RegExp. MongoDB refuses any other value, such as an array',
  TOO_MANY_REFERENCE_RESULTS: (max: number) => `.queryReferences() needs more than ${max} documents (contentStore.maxReferenceResults). Narrow the query with .query() first`,

  // Query validation errors
  INVALID_QUERY: 'Invalid query provided. Please ensure your query is properly formatted',
  INVALID_QUERIES: 'Invalid queries provided. Please ensure all queries are properly formatted',
} as const

export const WarningMessages = {
  // Performance warnings
  NO_LIMITS_SET: (names: string) => `datasync-mongodb-sdk: no limit is set for: ${names}. Queries from untrusted input can run without bound. See the Security section of the README`,
  REFERENCE_REGEX_IN_PROCESS: 'datasync-mongodb-sdk: .queryReferences() runs a regular expression inside Node with no time limit. Use .query() or .regex() to filter on the database, or set backwardCompatibility to false to have them refused',
  SLOW_INCLUDE_REFERENCES: '.includeReferences(...) is a relatively slow query. Consider limiting the depth or using .include() for specific references',
} as const

