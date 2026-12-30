'use strict';
import assert from 'assert';
import {
    arrayDifference,
    buildC2JOptions,
    buildJ2COptions,
    computeSchemaDifferences,
    deepCopy,
    escapeRegExp,
    flatten,
    getNCharacters,
    isDateRepresentation,
    isEmptyField,
    isError,
    isInexactInteger,
    isInvalid,
    isNumber,
    isObject,
    isString,
    isStringRepresentation,
    removeEmptyFields,
    unique,
    unwind,
    validate
} from '../src/utils';
import { defaultJson2CsvOptions } from '../src/constants';
import * as nestedFlatteningTestData from './data/json/nestedFlattening';

export function runTests() {
    describe('utils', () => {
        describe('option and value helpers', () => {
            it('should escape regular expression metacharacters', () => {
                assert.equal(escapeRegExp('a.b[0]+(x)?'), 'a\\.b\\[0\\]\\+\\(x\\)\\?');
            });

            it('should merge JSON-to-CSV options with defaults', () => {
                const options = buildJ2COptions({
                    delimiter: { field: ';', wrap: '', eol: '' },
                    trimHeaderFields: true
                });

                assert.equal(options.delimiter.field, ';');
                assert.equal(options.delimiter.wrap, '"');
                assert.equal(options.delimiter.eol, '\n');
                assert.equal(options.trimHeaderFields, true);
            });

            it('should ignore undefined JSON-to-CSV options so that defaults are kept', () => {
                const options = buildJ2COptions({
                    prependHeader: undefined,
                    escapeHeaderNestedDots: undefined,
                    expandNestedObjects: undefined
                });

                assert.equal(options.prependHeader, true);
                assert.equal(options.escapeHeaderNestedDots, true);
                assert.equal(options.expandNestedObjects, true);
            });

            it('should ignore undefined CSV-to-JSON options so that defaults are kept', () => {
                const options = buildC2JOptions({ expandNestedPaths: undefined });

                assert.equal(options.expandNestedPaths, true);
            });

            it('should merge CSV-to-JSON options with defaults', () => {
                const apostrophe = String.fromCharCode(39);
                const options = buildC2JOptions({
                    delimiter: { field: '|', wrap: apostrophe, eol: '\r\n' },
                    trimFieldValues: true
                });

                assert.equal(options.delimiter.field, '|');
                assert.equal(options.delimiter.wrap, apostrophe);
                assert.equal(options.delimiter.eol, '\r\n');
                assert.equal(options.trimFieldValues, true);
            });

            it('should validate data and validation functions', () => {
                const errors = { cannotCallOn: 'Cannot call converter on', dataCheckFailure: 'Invalid data.' };

                assert.throws(() => validate(null, isObject, errors), /Cannot call converter on null/);
                assert.throws(() => validate('not an object', isObject, errors), /Invalid data/);
                assert.equal(validate({}, isObject, errors), true);
            });

            it('should identify wrapped strings, dates, numbers, and empty fields', () => {
                assert.equal(isStringRepresentation('"value"', defaultJson2CsvOptions), true);
                assert.equal(isStringRepresentation('"', defaultJson2CsvOptions), false);
                assert.equal(isDateRepresentation('2026-12-23T04:55:41.188Z'), true);
                assert.equal(isDateRepresentation('2026-12-23'), false);
                assert.equal(isNumber('-10'), true);
                assert.equal(isNumber('not-a-number'), false);
                assert.equal(isEmptyField(undefined), true);
                assert.equal(isEmptyField(null), true);
                assert.equal(isEmptyField(''), true);
                assert.equal(isEmptyField(false), false);
            });

            it('should recognize complete ISO date representations with optional JSON quotes', () => {
                for (const timestamp of [
                    '2026-12-28T17:00:00.000Z',
                    '+010000-01-01T00:00:00.000Z',
                    '-000001-01-01T00:00:00.000Z'
                ]) {
                    assert.strictEqual(isDateRepresentation(timestamp), true);
                    assert.strictEqual(isDateRepresentation(`"${timestamp}"`), true);
                }
            });

            it('should not recognize arbitrary text containing an ISO timestamp as a date', () => {
                for (const value of [
                    'logged at 2026-12-28T17:00:00.000Z',
                    '2026-12-28T17:00:00.000Z complete',
                    '"start 2026-12-28T17:00:00.000Z end"',
                    '2026-12-28T17:00:00x000Z',
                    '"2026-12-28T17:00:00.000Z',
                    '2026-12-28T17:00:00.000Z"'
                ]) {
                    assert.strictEqual(isDateRepresentation(value), false, value);
                }
            });

            it('should not recognize timestamps followed by line terminators as complete dates', () => {
                const timestamp = '2026-12-28T17:00:00.000Z';
                for (const ending of ['\n', '\r', '\r\n', '\u2028', '\u2029']) {
                    assert.strictEqual(isDateRepresentation(timestamp + ending), false);
                    assert.strictEqual(isDateRepresentation(`"${timestamp}"${ending}`), false);
                }
            });

            it('should deep copy values and remove empty fields', () => {
                const source = { nested: { value: 1 } };
                const copy = deepCopy(source);
                copy.nested.value = 2;

                assert.equal(source.nested.value, 1);
                assert.deepEqual(removeEmptyFields([undefined, null, '', false, 0, 'value']), [false, 0, 'value']);
            });

            it('should read each property once for a copy when unwinding', () => {
                let reads = 0;
                const record = {
                    get a() {
                        reads++;
                        return 'A';
                    },
                    get b() {
                        return reads;
                    },
                    nested: [{
                        get c() {
                            return new Date(++reads);
                        }
                    }],
                    list: []
                };

                assert.deepEqual(unwind([record], 'list'), [{ a: 'A', b: 1, nested: [{ c: new Date(2) }], list: '' }] as unknown);
            });

            it('should read array items with a hidden getter once for a copy when unwinding', () => {
                let reads = 0;
                const values = [0];
                Object.defineProperty(values, 0, { enumerable: false, get: () => ++reads });

                assert.deepEqual(unwind([{ values, list: [] }], 'list'), [{ values: [1], list: '' }] as unknown);
            });

            it('should not copy the whole array for each of its items when unwinding', () => {
                let copies = 0;
                // A copied record contains the same Date, whose toJSON method is read for every copy
                const date = Object.defineProperty(new Date(0), 'toJSON', {
                    get: () => {
                        copies++;
                        return Date.prototype.toJSON;
                    }
                });

                assert.equal(unwind([{ list: Array(100).fill(date) }], 'list').length, 100);
                assert.equal(copies, 100);
            });

            it('should copy a property that is frozen by its toJSON method when unwinding', () => {
                const record: Record<string, unknown> = {
                    get a() {
                        return {
                            toJSON: () => {
                                Object.defineProperty(record, 'a', { value: 'frozen', configurable: false, writable: false });
                                return 'A';
                            }
                        };
                    },
                    list: []
                };

                assert.deepEqual(unwind([record], 'list'), [{ a: 'A', list: '' }]);
            });

            it('should not take other objects for boxed primitives when unwinding', () => {
                const text = Object.create(String.prototype),
                    proxy = new Proxy(new String('ab'), {}),
                    tag = {
                        get a() {
                            return 1;
                        },
                        get [Symbol.toStringTag]() {
                            throw new Error('tag');
                        }
                    };

                assert.deepEqual(unwind([{ text, proxy, tag, list: [] }], 'list') as unknown,
                    [{ text: {}, proxy: { 0: 'a', 1: 'b' }, tag: { a: 1 }, list: '' }]);
            });

            it('should copy a property named __proto__ and reject records that JSON rejects when unwinding', () => {
                const record = JSON.parse('{"__proto__":{"a":1},"list":[]}');
                const [copy] = unwind([record], 'list');
                assert.deepEqual(Object.keys(copy), ['__proto__', 'list']);
                assert.equal(Object.getPrototypeOf(copy), Object.prototype);

                record.self = record;
                assert.throws(() => unwind([record], 'list'), TypeError);
                assert.throws(() => unwind([{ toJSON: () => undefined }], 'list'), TypeError);
            });

            it('should return the requested characters and unwind nested arrays', () => {
                assert.equal(getNCharacters('abcde', 2, 2), 'cd');
                assert.deepEqual(unwind(
                    [{ id: 1, tags: ['a', 'b'] }, { id: 2, tags: [] }],
                    'tags'
                ), [
                    { id: 1, tags: 'a' },
                    { id: 1, tags: 'b' },
                    { id: 2, tags: '' }
                ]);
            });
        });

        describe('collection helpers', () => {
            it('should compute schema differences symmetrically', () => {
                assert.deepEqual(computeSchemaDifferences(['a', 'b'], ['b', 'c']), ['a', 'c']);
                assert.deepEqual(arrayDifference(['a', 'b', 'c'], ['b']), ['a', 'c']);
                assert.deepEqual(unique(['a', 'b', 'a', 'c']), ['a', 'b', 'c']);
            });
        });

        describe('type helpers', () => {
            it('should identify strings, objects, and invalid JSON parser results', () => {
                assert.equal(isString('text'), true);
                assert.equal(isString(1), false);
                assert.equal(isObject({}), true);
                assert.equal(isObject(null), true);
                assert.equal(isError(new Error('failure')), true);
                assert.equal(isError('failure'), false);
                assert.equal(isInvalid(Infinity), true);
                assert.equal(isInvalid(-Infinity), true);
                assert.equal(isInvalid(42), false);
            });

            it('should identify integers whose digits are changed by the JSON parser', () => {
                for (const value of ['9007199254740993', '-9007199254740993', ' 9007199254740993 ', '1' + '0'.repeat(21)]) {
                    assert.equal(isInexactInteger(value, JSON.parse(value)), true, value);
                }
                for (const value of ['0', '-0', '42', '9007199254740991', '9007199254740992', '1e21', '0.12345678901234567890', '"9007199254740993"']) {
                    assert.equal(isInexactInteger(value, JSON.parse(value)), false, value);
                }
            });
        });

        describe('flatten()', () => {
            it('should flatten a nested array', (done) => {
                const nested = [[1], [2], [3], [4], [5]],
                    expected = [1, 2, 3, 4, 5],
                    result = flatten(nested);

                assert.deepEqual(result, expected);
                done();
            });

            it('should handle extremely large arrays', (done) => {
                const result = flatten(nestedFlatteningTestData.nested);
                assert.deepEqual(result, nestedFlatteningTestData.expected);
                done();
            });

            it('should use the reduce fallback when Array.prototype.flat is unavailable', () => {
                const flatDescriptor = Object.getOwnPropertyDescriptor(Array.prototype, 'flat');

                try {
                    Object.defineProperty(Array.prototype, 'flat', {
                        configurable: true,
                        value: undefined,
                        writable: true
                    });

                    assert.deepEqual(flatten([[1], [2, 3], [4]]), [1, 2, 3, 4]);
                } finally {
                    if (flatDescriptor) {
                        Object.defineProperty(Array.prototype, 'flat', flatDescriptor);
                    } else {
                        delete (Array.prototype as { flat?: unknown }).flat;
                    }
                }
            });

            it('should exercise the chunk fallback for arrays over 100,000 entries', () => {
                const flatDescriptor = Object.getOwnPropertyDescriptor(Array.prototype, 'flat');

                try {
                    Object.defineProperty(Array.prototype, 'flat', {
                        configurable: true,
                        value: undefined,
                        writable: true
                    });

                    const nested = Array(100001).fill([1]);
                    const result = flatten(nested);
                    assert.equal(result.length, 100001);
                    assert.deepStrictEqual(result, Array(100001).fill(1));
                } finally {
                    if (flatDescriptor) {
                        Object.defineProperty(Array.prototype, 'flat', flatDescriptor);
                    } else {
                        delete (Array.prototype as { flat?: unknown }).flat;
                    }
                }
            });
        });
    });
}
