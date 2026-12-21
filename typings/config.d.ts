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
export declare const config: {
    contentStore: {
        allowUnsafeWhere: boolean;
        allowReferenceRegex: boolean;
        backwardCompatibility: boolean;
        collection: {
            asset: string;
            entry: string;
            schema: string;
        };
        dbName: string;
        indexes: {
            _content_type_uid: number;
            locale: number;
            uid: number;
            updated_at: number;
        };
        internal: {
            types: {
                assets: string;
                content_types: string;
                references: string;
            };
        };
        limit: number;
        locale: string;
        maxLimit: number;
        options: {
            connectTimeoutMS: number;
            noDelay: boolean;
        };
        projections: {
            _content_type_uid: number;
            _id: number;
        };
        referenceDepth: number;
        skip: number;
        url: string;
    };
};
