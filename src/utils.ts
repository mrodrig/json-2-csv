'use strict';

import { evaluatePath, setPath } from 'doc-path';
import { defaultJson2CsvOptions, defaultCsv2JsonOptions } from './constants';
import type { Json2CsvOptions, Csv2JsonOptions, DefaultJson2CsvOptions, FullCsv2JsonOptions } from './types';

const dateStringRegex = /^("?)(?:\d{4}|[+-]\d{6})-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z\1$/,
    MAX_ARRAY_LENGTH = 100000,
    regexMetacharacterRegex = /[.*+?^${}()|[\]\\]/g;

/**
 * Escapes regex metacharacters in the provided string so that it can be
 * safely used as a literal pattern source for RegExp
 */
export function escapeRegExp(value: string): string {
    return value.replace(regexMetacharacterRegex, '\\$&');
}

/**
 * Returns a copy of the provided options without the keys whose value is undefined,
 * so that an explicitly undefined option falls back to its default instead of
 * overriding it (eg. { prependHeader: undefined } must behave like omitting it)
 */
function omitUndefinedOptions<T extends object>(opts: T | undefined): Partial<T> {
    return Object.fromEntries(
        Object.entries(opts ?? {}).filter(([, value]) => value !== undefined)
    ) as Partial<T>;
}

/**
 * Build the options to be passed to the appropriate function
 * If a user does not provide custom options, then we use our default
 * If options are provided, then we set each valid key that was passed
 */
export function buildJ2COptions(opts: Json2CsvOptions): DefaultJson2CsvOptions {
    return {
        ...defaultJson2CsvOptions,
        ...omitUndefinedOptions(opts),
        delimiter: {
            field: opts?.delimiter?.field ?? defaultJson2CsvOptions.delimiter.field,
            wrap: opts?.delimiter?.wrap || defaultJson2CsvOptions.delimiter.wrap,
            eol: opts?.delimiter?.eol || defaultJson2CsvOptions.delimiter.eol,
        },
        // Copied since the titles of the provided keys are added to it
        fieldTitleMap: { ...opts?.fieldTitleMap },
    };
}

/**
 * Build the options to be passed to the appropriate function
 * If a user does not provide custom options, then we use our default
 * If options are provided, then we set each valid key that was passed
 */
export function buildC2JOptions(opts: Csv2JsonOptions): FullCsv2JsonOptions {
    return {
        ...defaultCsv2JsonOptions,
        ...omitUndefinedOptions(opts),
        delimiter: {
            field: opts?.delimiter?.field ?? defaultCsv2JsonOptions.delimiter.field,
            wrap: opts?.delimiter?.wrap || defaultCsv2JsonOptions.delimiter.wrap,
            eol: opts?.delimiter?.eol || defaultCsv2JsonOptions.delimiter.eol,
        },
    };
}

export function validate(data: unknown, validationFn: (data: unknown) => boolean, errorMessages: Record<string, string>) {
    if (!data) throw new Error(`${errorMessages.cannotCallOn} ${data}.`);
    if (!validationFn(data)) throw new Error(errorMessages.dataCheckFailure);
    return true;
}

/**
 * Utility function to deep copy an object, used by the module tests
 */
export function deepCopy<T>(obj: T): T {
    return JSON.parse(JSON.stringify(obj));
}

/**
 * Helper function that determines whether the provided value is a representation
 *   of a string. Given the RFC4180 requirements, that means that the value is
 *   wrapped in value wrap delimiters (usually a quotation mark on each side).
 */
export function isStringRepresentation(fieldValue: string, options: DefaultJson2CsvOptions | FullCsv2JsonOptions) {
    const firstChar = fieldValue[0],
        lastIndex = fieldValue.length - 1,
        lastChar = fieldValue[lastIndex];

    // If the field starts and ends with a wrap delimiter (at least two chars long)
    return fieldValue.length >= 2 && firstChar === options.delimiter.wrap && lastChar === options.delimiter.wrap;
}

/**
 * Helper function that determines whether the provided value is a representation
 *   of a date.
 */
export function isDateRepresentation(fieldValue: string) {
    return dateStringRegex.test(fieldValue);
}

/**
 * Helper function that determines the schema differences between two objects.
 */
export function computeSchemaDifferences<T>(schemaA: T[], schemaB: T[]): T[] {
    return arrayDifference(schemaA, schemaB)
        .concat(arrayDifference(schemaB, schemaA));
}

/**
 * Utility function to check if a field is considered empty so that the emptyFieldValue can be used instead
 */
export function isEmptyField(fieldValue: unknown) {
    return isUndefined(fieldValue) || isNull(fieldValue) || fieldValue === '';
}

/**
 * Helper function that removes empty field values from an array.
 */
export function removeEmptyFields(fields: unknown[]) {
    return fields.filter((field: unknown) => !isEmptyField(field));
}

/**
 * Helper function that trims each component of a key path. An escaped dot is part of
 *   the key it appears in, so the whitespace around it is kept. A dot is only escaped
 *   after an odd number of backslashes, since a backslash can be escaped as well.
 */
export function trimKeyPath(keyPath: string) {
    return keyPath.replace(/(?:[^\\.]|\\[\s\S]?)+/g, (component) => component.trim());
}

/**
 * Helper function that retrieves the next n characters from the start index in
 *   the string including the character at the start index. This is used to
 *   check if are currently at an EOL value, since it could be multiple
 *   characters in length (eg. '\r\n')
 */
export function getNCharacters(str: string, start: number, n: number) {
    return str.substring(start, start + n);
}

/**
 * The following unwind functionality is a heavily modified version of @edwincen's
 * unwind extension for lodash. Since lodash is a large package to require in,
 * and all of the required functionality was already being imported, either
 * natively or with doc-path, I decided to rewrite the majority of the logic
 * so that an additional dependency would not be required. The original code
 * with the lodash dependency can be found here:
 *
 * https://github.com/edwincen/unwind/blob/master/index.js
 */

/**
 * Checks if setPath writes to the provided path. It ignores keys such as `constructor`,
 * so an array stored there would still be there after every pass.
 */
export function canSetPath(fieldPath: string) {
    if (!fieldPath) return false;

    const target = setPath(Object.create(null), fieldPath, true, { maxArrayLength: Number.MAX_SAFE_INTEGER });
    return evaluatePath(target, fieldPath) === true;
}

/**
 * Retrieves the array stored at the provided path, or null if there is none.
 * When the path leads through an array (eg. `a.b` when `a` is an array), evaluatePath
 * collects the values of all of its items in a new array. That array is not part of
 * the item, so it cannot be unwound - the array it leads through has to be instead.
 */
export function getStoredArray(item: unknown, fieldPath: string): unknown[] | null {
    const value = evaluatePath(item, fieldPath);

    // Collected values are in a different array on each call, a stored array is always the same one
    return Array.isArray(value) && value === evaluatePath(item, fieldPath) ? value : null;
}

// Kept to tell a date with the built-in method from one with a custom method, even if the prototype is changed later
const nativeDateToJson = Date.prototype.toJSON;

const noJsonValue = Symbol('noJsonValue');

/**
 * Checks if an object is a boxed primitive (eg. new String('a')) of the type that the valueOf method belongs to
 */
function isBoxed(valueOf: () => unknown, value: object): boolean {
    try {
        valueOf.call(value);
        return true;
    } catch {
        return false;
    }
}

/**
 * A quick way to rule out boxed primitives for most objects, since isBoxed is slow. It does not depend on the prototype
 */
function isPlain(value: object): boolean {
    try {
        return !(Symbol.toStringTag in value) && /Object|Array/.test(Object.prototype.toString.call(value));
    } catch {
        // The traps of a Proxy may throw for this symbol, which JSON.stringify does not read
        return false;
    }
}

/**
 * Converts a boxed primitive in the way JSON.stringify does, and returns other objects as they are
 */
function unboxPrimitive(value: object): unknown {
    if (isPlain(value)) return value;
    if (isBoxed(String.prototype.valueOf, value)) return String(value);
    if (isBoxed(Number.prototype.valueOf, value)) return +value;
    if (isBoxed(Boolean.prototype.valueOf, value)) return Boolean.prototype.valueOf.call(value);
    if (isBoxed(BigInt.prototype.valueOf, value)) return BigInt.prototype.valueOf.call(value);
    return value;
}

/**
 * Checks for a value made by JSON.rawJSON, which older supported runtimes do not have
 */
function isRawJson(value: unknown): value is { rawJSON: string } {
    const { isRawJSON } = JSON as { isRawJSON?: (value: unknown) => boolean };
    return isRawJSON !== undefined && isRawJSON(value);
}

/**
 * Copies the value of a property in the way JSON.stringify and JSON.parse do (eg. toJSON is used, and
 * a Map becomes an empty object), but keeps dates, undefined, BigInt and numbers such as NaN.
 * Returns noJsonValue for a value that JSON leaves out.
 */
function cloneProperty(holder: object, key: string, parents: object[]): unknown {
    let value: unknown = Reflect.get(holder, key);

    if (typeof value === 'object' && value !== null || typeof value === 'function' || typeof value === 'bigint') {
        const { toJSON } = value as { toJSON?: unknown };
        if (toJSON === nativeDateToJson && value instanceof Date) return value;
        if (typeof toJSON === 'function') value = Reflect.apply(toJSON, value, [key]);
        if (value === undefined) return noJsonValue;
    }
    if (isRawJson(value)) return JSON.parse(value.rawJSON);
    if (typeof value === 'object' && value !== null) value = unboxPrimitive(value);
    if (typeof value === 'function' || typeof value === 'symbol') return noJsonValue;
    if (typeof value !== 'object' || value === null) return value;
    if (parents.includes(value)) throw new TypeError('Converting circular structure to JSON');

    const source = value,
        path = [...parents, source];

    if (Array.isArray(source)) {
        return Array.from({ length: source.length }, (_, index) => {
            const item = cloneProperty(source, String(index), path);
            return item === noJsonValue ? null : item;
        });
    }

    const copy = {};
    Object.keys(source).forEach((name) => {
        const item = cloneProperty(source, name, path);
        if (item !== noJsonValue) {
            // Not an assignment, since that would set the prototype for the name __proto__
            Object.defineProperty(copy, name, { value: item, configurable: true, enumerable: true, writable: true });
        }
    });
    return copy;
}

/**
 * Copies a record so that a path can be set in the copy
 */
function cloneRecord(record: unknown): unknown {
    const copy = cloneProperty({ '': record }, '', []);
    if (copy === noJsonValue) throw new TypeError('A record without a JSON representation can not be unwound');
    return copy;
}

/**
 * Core function that unwinds an item at the provided path
 */
function unwindItem(accumulator: unknown[], item: unknown, fieldPath: string) {
    const valueToUnwind = getStoredArray(item, fieldPath);
    let cloned = cloneRecord(item);

    if (valueToUnwind && valueToUnwind.length) {
        valueToUnwind.forEach((val) => {
            cloned = cloneRecord(item);
            accumulator.push(setPath(cloned, fieldPath, val));
        });
    } else if (valueToUnwind) {
        // Push an empty string so the value is empty since there are no values
        setPath(cloned, fieldPath, '');
        accumulator.push(cloned);
    } else {
        accumulator.push(cloned);
    }
}

/**
 * Main unwind function which takes an array and a field to unwind.
 */
export function unwind<T>(array: T[], field: string) {
    const result: T[] = [];
    array.forEach((item) => {
        unwindItem(result, item, field);
    });
    return result;
}

/**
 * Checks whether value can be converted to a number
 */
export function isNumber(value: unknown) {
    return !isNaN(Number(value));
}

/*
 * Helper functions which were created to remove underscorejs from this package.
 */

export function isString(value: unknown) {
    return typeof value === 'string';
}

export function isObject(value: unknown) {
    return typeof value === 'object';
}

export function isNull(value: unknown) {
    return value === null;
}

export function isUndefined(value: unknown) {
    return typeof value === 'undefined';
}

export function isError(value: unknown) {
    // TODO(mrodrig): test this possible change
    // return value instanceof Error;
    return Object.prototype.toString.call(value) === '[object Error]';
}

export function arrayDifference<T>(a: T[], b: T[]) {
    return a.filter((x) => !b.includes(x));
}

export function unique<T>(array: T[]): T[] {
    return [...new Set(array)];
}

export function flatten<T>(array: T[][]): T[] {
    // Node 11+ - use the native array flattening function
    if (array.flat) {
        return array.flat();
    }

    // #167 - allow browsers to flatten very long 200k+ element arrays
    if (array.length > MAX_ARRAY_LENGTH) {
        let safeArray: T[] = [];
        for (let a = 0; a < array.length; a += MAX_ARRAY_LENGTH) {
            safeArray = safeArray.concat(...array.slice(a, a + MAX_ARRAY_LENGTH));
        }
        return safeArray;
    }
    return array.reduce((accumulator, value) => accumulator.concat(value), []);
}

/**
 * Used to help avoid incorrect values returned by JSON.parse when converting
 * CSV back to JSON, such as '39e1804' which JSON.parse converts to Infinity
 */
export function isInvalid(parsedJson: unknown) {
    return parsedJson === Infinity ||
        parsedJson === -Infinity;
}

/**
 * Checks if the field delimiter splits fields. One with more than one character that contains the wrap or
 * the end of line delimiter does not, since it cannot be told apart from a wrapped value (eg. an escaped
 * wrap) or the end of a row. An empty one does not either.
 */
export function canSplitFields({ field, wrap, eol }: { field: string; wrap: string; eol: string }): boolean {
    return field.length === 1 || field.length > 1 && !field.includes(wrap) && !field.includes(eol);
}

/**
 * Used to help avoid changing the digits of an integer that a number cannot represent,
 * such as '9007199254740993' which JSON.parse converts to 9007199254740992
 */
export function isInexactInteger(fieldValue: string, parsedJson: unknown) {
    const integer = fieldValue.trim();
    return typeof parsedJson === 'number' &&
        !Number.isSafeInteger(parsedJson) &&
        /^-?\d+$/.test(integer) &&
        String(parsedJson) !== integer;
}
