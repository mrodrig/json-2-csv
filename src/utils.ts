'use strict';

import { evaluatePath, setPath } from 'doc-path';
import { defaultJson2CsvOptions, defaultCsv2JsonOptions } from './constants';
import type { Json2CsvOptions, Csv2JsonOptions, DefaultJson2CsvOptions, FullCsv2JsonOptions } from './types';

const dateStringRegex = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}.\d{3}Z/,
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

/**
 * Copies a record so that a path can be set in the copy. This is not a general purpose clone:
 * the result is the same as that of a copy made with JSON (eg. toJSON is used, and a Map becomes
 * an empty object), except that dates, undefined, BigInt and numbers such as NaN are kept.
 */
function cloneRecord(value: unknown, key = ''): unknown {
    // A date is only replaced by its JSON representation if that is a custom one
    if ((typeof value === 'object' || typeof value === 'bigint') && value !== null &&
        !(value instanceof Date && value.toJSON === Date.prototype.toJSON) &&
        typeof (value as { toJSON?: unknown }).toJSON === 'function') {
        value = (value as unknown as { toJSON: (key: string) => unknown }).toJSON(key);
    }

    if (value instanceof Date) {
        return value;
    }
    if (value instanceof Number || value instanceof Boolean || value instanceof String) {
        return value.valueOf();
    }
    if (Array.isArray(value)) {
        return value.map((child, index) => {
            const copy = cloneRecord(child, String(index));
            return isOmittedByJson(child, copy) ? null : copy;
        });
    }
    if (typeof value === 'object' && value !== null) {
        return Object.fromEntries(Object.entries(value)
            .map(([childKey, child]) => [childKey, child, cloneRecord(child, childKey)])
            .filter(([, child, copy]) => !isOmittedByJson(child, copy))
            .map(([childKey, , copy]) => [childKey, copy]));
    }
    return value;
}

/**
 * Checks if JSON has no representation for a copied value: a function, a symbol, or undefined
 * when that was returned by toJSON. A value that is undefined itself is kept.
 */
function isOmittedByJson(value: unknown, copy: unknown) {
    return typeof copy === 'function' || typeof copy === 'symbol' || copy === undefined && value !== undefined;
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
