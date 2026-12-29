/* eslint-disable @typescript-eslint/no-explicit-any */
'use strict';

import assert from 'assert';
import { csv2json, csv2jsonStream, json2csv } from '../src/converter';
import * as constants from '../src/constants';
import * as utils from '../src/utils';
import testJsonFiles from './config/testJsonFilesList';
import testCsvFiles from './config/testCsvFilesList';

const defaultOptions = constants.defaultCsv2JsonOptions,
    testFailureError = new Error('Should not have succeeded');

export function runTests() {
    let options = utils.deepCopy(defaultOptions),
        jsonTestData: typeof testJsonFiles,
        csvTestData: typeof testCsvFiles;

    describe('csv2json Usage', () => {
        describe('Streaming', () => {
            async function readStream(stream: NodeJS.ReadableStream): Promise<object[]> {
                const documents: object[] = [];

                for await (const document of stream) {
                    documents.push(document as object);
                }

                return documents;
            }

            async function* chunks(data: string) {
                for (let index = 0; index < data.length; index += 2) {
                    yield data.slice(index, index + 2);
                }
            }

            it('should parse records across arbitrary chunk boundaries, including quoted newlines', async () => {
                const csv = 'name,notes\r\nAlice,"first line\r\nsecond line"\r\nBob,done',
                    streamed = await readStream(csv2jsonStream(chunks(csv), {
                        delimiter: { eol: '\r\n' },
                    }));

                assert.deepEqual(streamed, csv2json(csv, {
                    delimiter: { eol: '\r\n' },
                }));
            });

            it('should parse byte chunks split within multibyte UTF-8 characters', async () => {
                const csv = Buffer.from('name\nZoë\n'),
                    byteChunks = async function* () {
                        for (let index = 0; index < csv.length; index++) {
                            yield csv.subarray(index, index + 1);
                        }
                    };

                assert.deepEqual(
                    await readStream(csv2jsonStream(byteChunks())),
                    [{ name: 'Zoë' }]
                );
            });

            it('should preserve multibyte characters when empty string chunks separate byte chunks', async () => {
                const csv = Buffer.from('name\nZoë\n'),
                    characterStart = csv.indexOf(Buffer.from('ë')),
                    byteChunks = async function* () {
                        yield csv.subarray(0, characterStart + 1);
                        yield '';
                        yield csv.subarray(characterStart + 1);
                    };

                assert.deepEqual(
                    await readStream(csv2jsonStream(byteChunks())),
                    [{ name: 'Zoë' }]
                );
            });

            it('should strip only the initial BOM, including when its bytes are split across chunks', async () => {
                const csv = Buffer.from('\ufeffname\nAlice\n\ufeffBob'),
                    byteChunks = async function* () {
                        for (let index = 0; index < csv.length; index++) {
                            yield csv.subarray(index, index + 1);
                        }
                    };

                assert.deepEqual(
                    await readStream(csv2jsonStream(byteChunks(), { excelBOM: true })),
                    [{ name: 'Alice' }, { name: '\ufeffBob' }]
                );
            });

            it('should support explicit headers and custom delimiters', async () => {
                const csv = '1;"Alice"||2;"Bob"',
                    options = {
                        delimiter: { field: ';', eol: '||' },
                        headerFields: ['id', 'name'],
                    },
                    byteChunks = async function* () {
                        yield Buffer.from('1;"Alice"||2;');
                        yield Buffer.from('"Bob"');
                    };

                assert.deepEqual(
                    await readStream(csv2jsonStream(byteChunks(), options)),
                    csv2json(csv, options)
                );
            });

            it('should handle escaped wraps and EOL delimiters that overlap wrap delimiters', async () => {
                const cases: [string, Parameters<typeof csv2json>[1]][] = [
                    ['name\n"say ""hi"""\n', undefined],
                    ['a,b;"1,2;"', { delimiter: { eol: ';"' } }],
                    ['a,b;",x;"p,q', { delimiter: { eol: ';"' } }],
                    ['a,b;,1,2;,', { delimiter: { eol: ';,' } }],
                ];

                for (const [csv, options] of cases) {
                    assert.deepEqual(
                        await readStream(csv2jsonStream(chunks(csv), options)),
                        csv2json(csv, options)
                    );
                }
            });

            it('should match csv2json for all CSV fixtures', async () => {
                for (const csv of Object.values(testCsvFiles)) {
                    assert.deepEqual(
                        await readStream(csv2jsonStream(chunks(csv))),
                        csv2json(csv)
                    );
                }
            });

            it('should preserve empty records terminated by an EOL delimiter', async () => {
                const cases: [string, Parameters<typeof csv2json>[1]][] = [
                    ['a\n\n1', undefined],
                    ['a\n\n', { headerFields: ['a'] }],
                ];

                for (const [csv, options] of cases) {
                    assert.deepEqual(
                        await readStream(csv2jsonStream(chunks(csv), options)),
                        csv2json(csv, options)
                    );
                }
            });

            it('should support an empty field delimiter for single-column CSV', async () => {
                const csv = 'Alice\nBob',
                    options = {
                        delimiter: { field: '' },
                        headerFields: ['name'],
                    };

                assert.deepEqual(
                    await readStream(csv2jsonStream(chunks(csv), options)),
                    csv2json(csv, options)
                );
            });

            it('should reject invalid input and invalid stream chunks', async () => {
                assert.throws(
                    () => csv2jsonStream(undefined as never),
                    /Cannot call csv2json on undefined\./
                );

                async function* invalidChunks(): AsyncGenerator<string | Uint8Array> {
                    yield 1 as never;
                }

                await assert.rejects(
                    readStream(csv2jsonStream(invalidChunks())),
                    /CSV stream chunks must be strings or byte arrays\./
                );
            });

            it('should leave a non-BOM prefix unchanged when Excel BOM handling is enabled', async () => {
                assert.deepEqual(
                    await readStream(csv2jsonStream(chunks('name\nAlice'), { excelBOM: true })),
                    [{ name: 'Alice' }]
                );
            });

            it('should return no records for a header without a terminating EOL', async () => {
                assert.deepEqual(
                    await readStream(csv2jsonStream(chunks('name'))),
                    []
                );
            });

            it('should return an empty stream for empty input', async () => {
                async function* chunksEmpty(): AsyncGenerator<string> {
                    // No chunks
                }

                assert.deepEqual(await readStream(csv2jsonStream(chunksEmpty())), []);
            });
        });

        describe('Default Options', () => {
            beforeEach(() => {
                options = utils.deepCopy(defaultOptions);
                jsonTestData = utils.deepCopy(testJsonFiles);
                csvTestData = utils.deepCopy(testCsvFiles);
            });

            it('should return an empty array when provided an empty csv', () => {
                const json = csv2json(csvTestData.noData);
                assert.deepEqual(json, jsonTestData.noData);
            });

            it('should convert a single basic document from csv to json', () => {
                const json = csv2json(csvTestData.singleDocument);
                assert.deepEqual(json, jsonTestData.singleDocument);
            });

            it('should convert csv containing an array representation to json', () => {
                const json = csv2json(csvTestData.array);
                assert.deepEqual(json, jsonTestData.array);
            });

            it('should convert csv containing a date to json', () => {
                const json = csv2json(csvTestData.date);
                assert.deepEqual(json, [jsonTestData.date]);
            });

            it('should preserve quoted text containing ISO timestamps', () => {
                assert.deepStrictEqual(csv2json(csvTestData.quotedTimestampText), jsonTestData.quotedTimestampText);
            });

            it('should round-trip quoted timestamp text with wrapping and custom delimiters', () => {
                for (const settings of [{}, { wrapAllFields: true }, { delimiter: { field: ';', eol: '\r\n' } }]) {
                    const csv = json2csv(jsonTestData.quotedTimestampText, settings);
                    assert.deepStrictEqual(csv2json(csv, settings), jsonTestData.quotedTimestampText);
                }
            });

            it('should retain the existing parsing of complete quoted ISO timestamps', () => {
                for (const timestamp of [
                    '2026-12-28T17:00:00.000Z',
                    '+010000-01-01T00:00:00.000Z',
                    '-000001-01-01T00:00:00.000Z'
                ]) {
                    assert.deepStrictEqual(csv2json(`value\n"""${timestamp}"""`), [{ value: timestamp }]);
                    assert.deepStrictEqual(csv2json(`value\n${timestamp}`), [{ value: timestamp }]);
                }
            });

            it('should let a custom parser handle quoted timestamp text', () => {
                const text = '"logged at 2026-12-28T17:00:00.000Z"';
                const csv = json2csv([{ value: text }]);
                assert.deepStrictEqual(csv2json(csv, { parseValue: JSON.parse }), [
                    { value: 'logged at 2026-12-28T17:00:00.000Z' }
                ]);
            });

            it('should convert csv containing null to json', () => {
                const json = csv2json(csvTestData.null);
                assert.deepEqual(json, jsonTestData.null);
            });

            it('should convert csv containing undefined to json', () => {
                const json = csv2json(csvTestData.undefined);
                jsonTestData.undefined.colorPreference = undefined;
                assert.deepEqual(json, [jsonTestData.undefined]);
            });

            it('should convert csv representing nested json to the correct json structure', () => {
                const json = csv2json(csvTestData.nested);
                assert.deepEqual(json, jsonTestData.nested);
            });

            it('should convert csv representing nested json with a missing field to the correct json structure', () => {
                const json = csv2json(csvTestData.nestedMissingField);
                jsonTestData.nestedMissingField[0].level1.level2.level3 = { level: null };
                assert.deepEqual(json, jsonTestData.nestedMissingField);
            });

            it('should convert csv containing a field with a comma to json', () => {
                const json = csv2json(csvTestData.comma);
                assert.deepEqual(json, jsonTestData.comma);
            });

            it('should convert csv containing a field with a comma after an opening wrap to json', () => {
                const json = csv2json(csvTestData.commaAfterOpeningWrap);
                assert.deepEqual(json, jsonTestData.commaAfterOpeningWrap);
            });

            it('should convert csv containing a field with quotes to json', () => {
                const json = csv2json(csvTestData.quotes);
                assert.deepEqual(json, jsonTestData.quotes);
            });

            it('should convert csv containing a header with quotes to json', () => {
                const json = csv2json(csvTestData.quotesHeader);
                assert.deepEqual(json, jsonTestData.quotesHeader);
            });

            it('should unescape doubled quotes in a wrapped header', () => {
                const json = csv2json('"say ""hi"""\nx');
                assert.deepEqual(json, [{ 'say "hi"': 'x' }]);
            });

            it('should convert csv containing quotes and commas to json', () => {
                const json = csv2json(csvTestData.quotesAndCommas);
                assert.deepEqual(json, jsonTestData.quotesAndCommas);
            });

            it('should convert csv containing a field with eol characters to json', () => {
                const json = csv2json(csvTestData.eol);
                assert.deepEqual(json, jsonTestData.eol);
            });

            it('should ignore empty lines and not convert them to json', () => {
                const json = csv2json(csvTestData.eol + '\n');
                assert.deepEqual(json, jsonTestData.eol);
            });

            it('should convert csv containing an assortment of values to json', () => {
                const json = csv2json(csvTestData.assortedValues);
                assert.deepEqual(json, jsonTestData.assortedValues);
            });

            it('should handle an extra new line at the end of the csv', () => {
                const json = csv2json(csvTestData.extraLine);
                assert.deepEqual(json, jsonTestData.assortedValues);
            });

            it('should not include the trailing eol delimiter in the last field value', () => {
                const json = csv2json(csvTestData.trailingEol);
                assert.deepEqual(json, jsonTestData.trailingEol);
            });

            it('should not include a trailing multi-character eol delimiter in the last field value', () => {
                const json = csv2json(csvTestData.trailingEolCRLF, {
                    delimiter: { eol: '\r\n' }
                });
                assert.deepEqual(json, jsonTestData.trailingEolCRLF);
            });

            // Test case for #109
            it('should properly handle the cases involving an empty field value', () => {
                const json = csv2json(csvTestData.csvEmptyLastValue);
                assert.deepEqual(json, jsonTestData.csvEmptyLastValue);
            });

            // Test case for #115
            it('should properly handle quoted empty field values', () => {
                const json = csv2json(csvTestData.quotedEmptyFieldValue);
                assert.deepEqual(json, jsonTestData.quotedEmptyFieldValue);
            });

            // Test case for #149
            it('should properly handle invalid parsed values', () => {
                const json = csv2json(csvTestData.invalidParsedValues);
                assert.deepEqual(json, jsonTestData.invalidParsedValues);
            });

            // Test case for #155
            it('should properly convert empty field values if they occur at the end of the csv', () => {
                const json = csv2json(csvTestData.emptyLastFieldValue);
                assert.deepEqual(json, jsonTestData.emptyLastFieldValue);
            });

            // Test case for #161
            it('should properly convert an empty field value if it occurs at the end of the csv with no EOL at the end', () => {
                const json = csv2json(csvTestData.lastCharFieldDelimiter);
                assert.deepEqual(json, jsonTestData.emptyLastFieldValue);
            });

            // Test case for #161
            it('should properly convert two empty field values if they occur at the end of the csv with no EOL at the end', () => {
                const json = csv2json(csvTestData.emptyLastFieldValueNoEol);
                assert.deepEqual(json, jsonTestData.emptyLastFieldValueNoEol);
            });

            it('should preserve a wrapped field followed by an empty final field at EOF', () => {
                const json = csv2json('a,b,c\nx,",",');
                assert.deepEqual(json, [{ a: 'x', b: ',', c: '' }]);
            });

            it('should round-trip a wrapped first field followed by an empty final field', () => {
                const records = [{ b: ',', c: '' }];
                assert.deepEqual(csv2json(json2csv(records)), records);
            });

            it('should preserve a final wrapped newline after a wrapped empty field', () => {
                const json = csv2json('h0,h1,h2\n",","","\n"');
                assert.deepEqual(json, [{ h0: ',', h1: '', h2: '\n' }]);
            });

            it('should preserve a lone wrap delimiter character as header or value', () => {
                assert.deepEqual(csv2json('col\n"'), [{ col: '"' }]);
                assert.deepEqual(csv2json('"\nx'), [{ '"': 'x' }]);
                assert.deepEqual(csv2json('col\na"x'), [{ col: 'a"x' }]);
                assert.deepEqual(csv2json('col\n"a"""'), [{ col: 'a"' }]);
                assert.deepEqual(csv2json('col\n""'), [{ col: '' }]);
                assert.deepEqual(csv2json('col\n""""'), [{ col: '"' }]);
                assert.deepEqual(csv2json('col\n"""quoted"""'), [{ col: '"quoted"' }]);
                assert.equal(utils.isStringRepresentation('"', defaultOptions), false);
                assert.equal(utils.isStringRepresentation('""', defaultOptions), true);
            });

            // Test case for #184
            it('should properly convert keys with escaped/nested dots in them', () => {
                const json = csv2json(csvTestData.nestedDotKeys);
                assert.deepEqual(json, jsonTestData.nestedDotKeys);
            });

            // Test case for #184
            it('should properly convert keys with escaped/nested dots in them even when they appear in an array', () => {
                const json = csv2json(csvTestData.nestedDotKeysWithArray);
                assert.deepEqual(json, jsonTestData.nestedDotKeysWithArray);
            });

            // Test case for #184
            it('should properly convert keys with escaped/nested dots in them even when they appear in an expanded, unwound array', () => {
                const json = csv2json(csvTestData.nestedDotKeysWithArrayExpandedUnwound);
                assert.deepEqual(json, jsonTestData.nestedDotKeysWithArrayExpandedUnwound);
            });

            // Test case for #204
            it('should drop any values with empty column headers', () => {
                const json = csv2json(csvTestData.emptyColumns);
                assert.deepEqual(json, jsonTestData.emptyColumns);
            });

            // Test case for #214
            it('should handle quoted fields with nested EOL characters', () => {
                const json = csv2json(csvTestData.quotedFieldWithNewline);
                assert.deepEqual(json, jsonTestData.quotedFieldWithNewline);
            });

            // Test case for #254
            it('should handle keys with ending dots', () => {
                const json = csv2json(csvTestData.keyWithEndingDot);
                assert.deepEqual(json, jsonTestData.keyWithEndingDot);
            });

            // Test case for #265
            it('should handle fields starting with an EOL delimiter', () => {
                const json = csv2json(csvTestData.fieldEolAtStart);
                assert.deepEqual(json, jsonTestData.fieldEolAtStart);
            });

            it('should handle a wrapped field that starts a record and begins with an EOL delimiter', () => {
                assert.deepEqual(csv2json('a\n"\nabc"'), [{ a: '\nabc' }]);
                assert.deepEqual(csv2json('a\n"\n"'), [{ a: '\n' }]);
                assert.deepEqual(csv2json('a\n"\n\na"'), [{ a: '\n\na' }]);
            });

            it('should round-trip values that begin with an EOL delimiter', () => {
                const records = [{ value: '\nabc' }, { value: '\n' }, { value: '\n\na' }];

                assert.deepEqual(csv2json(json2csv(records)), records);
            });

            it('should only treat a wrap as opening when a closing wrap follows it', () => {
                assert.deepEqual(csv2json('a\n"\nx'), [{ a: '"' }, { a: 'x' }]);
                assert.deepEqual(csv2json('"\nx'), [{ '"': 'x' }]);
                assert.deepEqual(csv2json('a\n"\nx"y'), [{ a: '"' }, { a: 'x"y' }]);
                assert.deepEqual(csv2json('a\n"\nx\n"y'), [{ a: '"' }, { a: 'x' }, { a: '"y' }]);
            });

            it('should keep an escaped wrap pair intact when the field begins with the configured eol delimiter', () => {
                const input = [{ a: ';";"x', b: 'y' }],
                    options = { delimiter: { eol: ';"' } },
                    csv = json2csv(input, options);

                assert.deepEqual(csv2json(csv, options), input);
            });

            it('should handle a wrapped first field that begins with an EOL delimiter in a multi-column record', () => {
                assert.deepEqual(csv2json('a,b\n"\nabc",x'), [{ a: '\nabc', b: 'x' }]);
                assert.deepEqual(csv2json('a,b\nx,"\nabc"'), [{ a: 'x', b: '\nabc' }]);
            });

            it('should not swallow the records that follow an unclosed wrap at the start of a record', () => {
                // No closing wrap anywhere after the opening one, so it is a literal value and the records below stand.
                assert.deepEqual(csv2json('a\n"\nx\ny\nz'), [{ a: '"' }, { a: 'x' }, { a: 'y' }, { a: 'z' }]);
                assert.deepEqual(csv2json('a,b\n"\nx,1\ny,2'), [{ a: '"', b: undefined }, { a: 'x', b: 1 }, { a: 'y', b: 2 }]);
            });

            it('should not swallow the records that follow an unclosed wrap at the start of a record when the headers are provided', () => {
                const json = csv2json('a\n"\nx\ny', { headerFields: ['a'] });

                assert.deepEqual(json, [{ a: 'a' }, { a: '"' }, { a: 'x' }, { a: 'y' }]);
            });
        });

        describe('Error Handling', () => {
            it('should throw an error about not having been passed data - null', () => {
                try {
                    csv2json(null as any);
                    throw testFailureError;
                } catch (error) {
                    assert.equal(error instanceof Error ? error.message : '', `${constants.errors.csv2json.cannotCallOn} null.`);
                }
            });

            it('should throw an error about not having been passed data - undefined', () => {
                try {
                    csv2json(undefined as any);
                    throw testFailureError;
                } catch (error) {
                    assert.equal(error instanceof Error ? error.message : '', `${constants.errors.csv2json.cannotCallOn} undefined.`);
                }
            });

            it('should throw an error if data is not the proper type - no options provided', () => {
                try {
                    csv2json([] as any);
                    throw testFailureError;
                } catch (error) {
                    assert.equal(error instanceof Error ? error.message : '', constants.errors.csv2json.dataCheckFailure);

                }
            });

            it('should throw an error if data is not the proper type - options provided', () => {
                try {
                    csv2json([] as any, {});
                    throw testFailureError;
                } catch (error) {
                    assert.equal(error instanceof Error ? error.message : '', constants.errors.csv2json.dataCheckFailure);

                }
            });

            it('should throw an error when the provided data is of the wrong type', () => {
                try {
                    csv2json(new Date() as any);
                    throw testFailureError;
                } catch (error) {
                    assert.equal(error instanceof Error ? error.message : '', constants.errors.csv2json.dataCheckFailure);
                }
            });
        });

        describe('RFC 4180 Compliance', () => {
            beforeEach(() => {
                options = utils.deepCopy(defaultOptions);
                jsonTestData = utils.deepCopy(testJsonFiles);
                csvTestData = utils.deepCopy(testCsvFiles);
            });

            /**
             * TODO: tests for these conditions:
             * 1. Each record is on a separate line, delimited by a line break
             * 2. Last record in the file may or may not have an ending line break
             * 3. There may be an optional header line appearing as the first line in the file
             *      a. Should contain same number of fields as records in rest of file
             * 4. There may be one or more fields separated by commas.
             *      a. Spaces are considered part of a field and should not be ignored.
             *      b. The last field in a record must not contain a comma
             * 5. Each field may or may not be enclosed in double quotes.
             *      a. If fields are enclosed, then double quotes may not appear inside the field.
             * 6. Fields containing line breaks, CRLF, double quotes, and commas should be enclosed in double quotes
             * 7. If double quotes are used to enclose fields, then a double quote appearing insid a field must be escaped by preceding it with another double quote.
             */

        });

        describe('Custom Options', () => {
            describe('skip and limit', () => {
                const csv = 'a,b\n1,2\n3,4\n5,6';

                it('should convert only the requested page of records', () => {
                    assert.deepEqual(csv2json(csv, { skip: 1, limit: 1 }), [{ a: 3, b: 4 }]);
                });

                it('should convert the remaining records when only skip is set', () => {
                    assert.deepEqual(csv2json(csv, { skip: 2 }), [{ a: 5, b: 6 }]);
                });

                it('should return nothing for a limit of 0 or a skip past the end', () => {
                    assert.deepEqual(csv2json(csv, { limit: 0 }), []);
                    assert.deepEqual(csv2json(csv, { skip: 10 }), []);
                });

                it('should not re-read the header when a page is empty', () => {
                    const unclosed = '"\nh",b\n"x\n,';

                    assert.deepEqual(csv2json(unclosed, { expandNestedPaths: false, skip: 1 }), []);
                });

                it('should not count a provided headerFields option as a skipped line', () => {
                    assert.deepEqual(csv2json('1,2\n3,4', { headerFields: ['a', 'b'], limit: 1 }), [{ a: 1, b: 2 }]);
                });

                ['skip', 'limit'].forEach((option) => {
                    [-1, 1.5, NaN, Infinity, '1', null].forEach((value) => {
                        it(`should reject a ${option} of ${typeof value === 'string' ? `'${value}'` : value}`, () => {
                            assert.throws(() => csv2json(csv, { [option]: value as any }),
                                { message: `The ${option} option must be a non-negative integer.` });
                        });
                    });
                });
            });

            beforeEach(() => {
                options = utils.deepCopy(defaultOptions);
                jsonTestData = utils.deepCopy(testJsonFiles);
                csvTestData = utils.deepCopy(testCsvFiles);
            });

            // Test case for https://github.com/mrodrig/json-2-csv/issues/282
            it('should leave dots in the header fields intact when expandNestedPaths is disabled', () => {
                const csv = 'og (product.metafields.custom.og),Google: Custom Product (product.metafields.mm-google-shopping.custom_product)\nv1,v2';

                const json = csv2json(csv, { expandNestedPaths: false });

                assert.deepEqual(json, [{
                    'og (product.metafields.custom.og)': 'v1',
                    'Google: Custom Product (product.metafields.mm-google-shopping.custom_product)': 'v2'
                }]);
            });

            it('should leave dots in the provided header fields intact when expandNestedPaths is disabled', () => {
                const json = csv2json('v1,v2', {
                    headerFields: ['a.b', 'c'],
                    expandNestedPaths: false
                });

                assert.deepEqual(json, [{ 'a.b': 'v1', c: 'v2' }]);
            });

            it('should skip empty header fields when nested path expansion is disabled', () => {
                assert.deepEqual(
                    csv2json(',name\nignored,Alice', { expandNestedPaths: false }),
                    [{ name: 'Alice' }]
                );
            });

            it('should still expand dots in the header fields by default', () => {
                const json = csv2json('a.b.c\n1');

                assert.deepEqual(json, [{ a: { b: { c: 1 } } }]);
            });

            it('should still expand dots in the header fields when expandNestedPaths is explicitly undefined', () => {
                const json = csv2json('a.b.c\n1', { expandNestedPaths: undefined });

                assert.deepEqual(json, [{ a: { b: { c: 1 } } }]);
            });

            it('should propagate doc-path depth limit errors', () => {
                const deepPath = Array(1001).fill('a').join('.');

                assert.throws(() => csv2json(`${deepPath}\n1`), RangeError);
            });

            it('should skip empty nested header paths', () => {
                assert.deepEqual(csv2json('a,,b\n1,2,3'), [{ a: 1, b: 3 }]);
            });

            it('should preserve prototype-like header names as own literal properties', () => {
                const json = csv2json('__proto__,constructor,prototype\nsafe,safe2,safe3', {
                    expandNestedPaths: false
                });
                const record = json[0] as Record<string, unknown>;

                assert.equal(Object.prototype.hasOwnProperty.call(record, '__proto__'), true);
                assert.equal(Object.getPrototypeOf(record) === Object.prototype, true);
                assert.equal(record['__proto__'], 'safe');
                assert.equal(record.constructor, 'safe2');
                assert.equal(record.prototype, 'safe3');
            });

            it('should leave prototype-like headers absent with default nested path expansion', () => {
                assert.deepEqual(
                    csv2json('__proto__,constructor,prototype\nsafe,safe2,safe3'),
                    [{}]
                );
            });

            // Regression tests for review feedback on PR #300: trimming each
            //   dot-separated component would fold distinct literal keys such as
            //   'a . b' and 'a.b' into the same key and silently drop a value.
            it('should not collapse distinct literal header fields when expandNestedPaths is disabled and trimHeaderFields is specified', () => {
                const json = csv2json('a . b,a.b\n1,2', {
                    expandNestedPaths: false,
                    trimHeaderFields: true
                });

                assert.deepEqual(json, [{ 'a . b': 1, 'a.b': 2 }]);
            });

            it('should not collapse distinct provided header fields when expandNestedPaths is disabled and trimHeaderFields is specified', () => {
                const json = csv2json('1,2', {
                    headerFields: ['a . b', 'a.b'],
                    expandNestedPaths: false,
                    trimHeaderFields: true
                });

                assert.deepEqual(json, [{ 'a . b': 1, 'a.b': 2 }]);
            });

            it('should still trim the edges of literal header fields when expandNestedPaths is disabled and trimHeaderFields is specified', () => {
                const json = csv2json(' a.b , c \n1,2', {
                    expandNestedPaths: false,
                    trimHeaderFields: true
                });

                assert.deepEqual(json, [{ 'a.b': 1, c: 2 }]);
            });

            it('should use the provided field delimiter and still convert to json', () => {
                const testFieldDelimiter = '/',
                    replacementRegex = new RegExp(options.delimiter.field, 'g'),
                    testCsv = csvTestData.nested.replace(replacementRegex, testFieldDelimiter);

                const json = csv2json(testCsv, {
                    delimiter: { field: testFieldDelimiter }
                });
                assert.deepEqual(json, jsonTestData.nested);
            });

            it('should use the provided wrap delimiter and still convert to json', () => {
                const testWrapDelimiter = '\'',
                    replacementRegex = new RegExp(options.delimiter.wrap, 'g'),
                    testCsv = csvTestData.comma.replace(replacementRegex, testWrapDelimiter);

                const json = csv2json(testCsv, {
                    delimiter: { wrap: testWrapDelimiter }
                });
                assert.deepEqual(json, jsonTestData.comma);
            });

            it('should round-trip escaped headers and a trailing empty field with custom delimiters', () => {
                const records = [{ 'say \'hi\'': ';', c: '' }],
                    delimiter = { field: ';', wrap: '\'', eol: '\r\n' };
                assert.deepEqual(csv2json(json2csv(records, { delimiter }), { delimiter }), records);
            });

            it('should preserve a selected header wrapped with a literal period', () => {
                const json = csv2json('.abc.\nx', {
                    delimiter: { wrap: '.' },
                    keys: ['abc']
                });
                assert.deepEqual(json, [{ abc: 'x' }]);
            });

            it('should unescape literal dollar signs in headers and field values', () => {
                const json = csv2json('$cost$$usd$\n$a$$b$$c$', {
                    delimiter: { wrap: '$' }
                });
                assert.deepEqual(json, [{ 'cost$usd': 'a$b$c' }]);
            });

            it('should round-trip wrapped fields with regex metacharacter delimiters', () => {
                for (const wrap of ['$', '.', '+']) {
                    const records = [{ value: `left${wrap}right` }],
                        delimiter = { wrap };

                    assert.deepEqual(csv2json(json2csv(records, { delimiter }), { delimiter }), records);
                }
            });

            it('should preserve a lone custom wrap delimiter character', () => {
                assert.deepEqual(csv2json('col\n\'', { delimiter: { wrap: '\'' } }), [{ col: '\'' }]);
            });

            it('should preserve numeric wrap delimiter literals as strings', () => {
                const customOptions = { delimiter: { wrap: '1' } };
                assert.deepStrictEqual(csv2json('col\n1', customOptions), [{ col: '1' }]);
                assert.deepStrictEqual(csv2json('col\n1111', customOptions), [{ col: '1' }]);
                assert.deepStrictEqual(csv2json('col\n2', customOptions), [{ col: 2 }]);
                assert.strictEqual(utils.isStringRepresentation('1', utils.buildC2JOptions(customOptions)), false);
            });

            it('should use the provided end of line delimiter and still convert to json', () => {
                const testEolDelimiter = '\r\n',
                    replacementRegex = new RegExp(options.delimiter.eol, 'g'),
                    testCsv = csvTestData.comma.replace(replacementRegex, testEolDelimiter);

                const json = csv2json(testCsv, {
                    delimiter: { eol: testEolDelimiter }
                });
                assert.deepEqual(json, jsonTestData.comma);
            });

            it('should skip all characters of a consumed multi-character end of line delimiter', () => {
                const json = csv2json('a,b;,1,2;,', {
                    delimiter: { eol: ';,' }
                });
                assert.deepEqual(json, [{ a: 1, b: 2 }]);
            });

            it('should skip a consumed multi-character end of line delimiter after a trailing empty field', () => {
                const jsonWithTrailingEmptyField = csv2json('a,b;,1,;,', {
                    delimiter: { eol: ';,' }
                });
                assert.deepEqual(jsonWithTrailingEmptyField, [{ a: 1, b: '' }]);
            });

            it('should not treat a wrap delimiter inside a consumed EOL as the next field state', () => {
                const json = csv2json('a,b;"1,2;"', {
                    delimiter: { eol: ';"' }
                });
                assert.deepEqual(json, [{ a: 1, b: 2 }]);
            });

            it('should preserve an empty first field after an eol ending in the wrap delimiter', () => {
                const json = csv2json('a,b;",x;"p,q', {
                    delimiter: { eol: ';"' }
                });
                assert.deepEqual(json, [{ a: '', b: 'x' }, { a: 'p', b: 'q' }]);
            });

            it('should leave a quoted next field to the quote handler after an eol ending in the wrap delimiter', () => {
                const json = csv2json('a,b;","x"', {
                    delimiter: { eol: ';"' }
                });
                assert.deepEqual(json, [{ a: '', b: 'x' }]);
            });

            it('should preserve a quoted value beginning with the configured eol delimiter', () => {
                const json = csv2json('a,b;"' + ',";"""', {
                    delimiter: { eol: ';"' }
                });
                assert.deepEqual(json, [{ a: '', b: ';"' }]);
            });

            it('should preserve a wrapped field whose content starts with a wrap-prefixed eol delimiter', () => {
                const options = { delimiter: { eol: '""' } };

                assert.deepStrictEqual(csv2json('a\n"""abc"', options), [{ a: '""abc' }]);
                assert.deepStrictEqual(csv2json('a\r\n"""abc"', options), [{ a: '""abc' }]);
                assert.deepStrictEqual(csv2json('"""abc"', {
                    ...options,
                    headerFields: ['a']
                }), [{ a: '""abc' }]);
            });

            it('should round-trip quote-leading values with a wrap-prefixed eol delimiter', () => {
                const options = { delimiter: { eol: '""' } };

                ['"', '""', '"abc', '""abc', '"abc"def', '""abc""def', '"""abc'].forEach((value) => {
                    const csv = json2csv([{ a: value }], {
                        ...options,
                        prependHeader: false
                    });

                    assert.deepStrictEqual(csv2json(csv, {
                        ...options,
                        headerFields: ['a']
                    }), [{ a: value }]);
                });
            });

            it('should not recognize a marker in a malformed wrapped field', () => {
                const json = csv2json('"'.repeat(7) + 'abc', {
                    delimiter: { eol: '""' },
                    headerFields: ['a']
                });

                assert.deepStrictEqual(json, [{ a: '"abc' }]);
            });

            it('should preserve a record whose first quoted field begins with the configured eol delimiter', () => {
                const input = [{ a: ';"x', b: 'y' }],
                    options = { delimiter: { eol: ';"' } },
                    csv = json2csv(input, options);

                assert.deepEqual(csv2json(csv, options), input);
            });

            it('should keep the record count of a file whose first record starts with a wrap followed by the eol', () => {
                // No width is known on the first record, so the wrap is a literal character.
                assert.deepStrictEqual(csv2json('"\n;"'), [{ '"': ';"' }]);
                assert.deepStrictEqual(csv2json('"\nabc"'), [{ '"': 'abc"' }]);
            });

            it('should read a wrapped first field that begins with the eol delimiter when the record keeps the width', () => {
                assert.deepStrictEqual(csv2json('x,y\n"\na,b",z'), [{ x: '\na,b', y: 'z' }]);
            });

            it('should keep the literal reading for a record narrower than the header when more input follows', () => {
                // The record after the wrap cannot reach the header's width and the file continues, so the
                //   wrap is a literal character and the record is left as it was.
                assert.strictEqual(csv2json('a,b,c\n"\nx"\n1,2,3').length, 3);
            });

            it('should read a record narrower than the header that ends the file as a wrapped field', () => {
                // Nothing follows it that the reading could swallow, and the record parsing pads a short
                //   row, so a well formed record that ends the file is read as a wrapped field (see #316).
                //   The same bytes with a record after them keep the literal reading, and both readings
                //   are asserted here on purpose.
                assert.deepStrictEqual(csv2json('a,b,c\n"\nabc",x'), [{ a: '\nabc', b: 'x', c: '' }]);
                assert.deepStrictEqual(csv2json('a,b,\n"\nabc",x'), [{ a: '\nabc', b: 'x' }]);
                assert.deepStrictEqual(csv2json('a,b,\n"\nx",y'), [{ a: '\nx', b: 'y' }]);
                assert.deepStrictEqual(csv2json('a,b,c\n"\nabc",x\n1,2,3'), [
                    { a: '"', b: undefined, c: undefined },
                    { a: 'abc"', b: 'x', c: undefined },
                    { a: 1, b: 2, c: 3 }
                ]);
            });

            it('should round-trip a value that begins with the eol delimiter and contains the field delimiter', () => {
                const records = [{ a: '\nq,r' }];

                assert.deepEqual(csv2json(json2csv(records)), records);
            });

            it('should round-trip a multi-column record whose first field begins with the eol delimiter', () => {
                const records = [{ a: '\nabc', b: 'x' }, { a: 'y', b: 'z' }];

                assert.deepEqual(csv2json(json2csv(records)), records);
            });

            it('should round-trip values that end in an escaped pair before the closing wrap', () => {
                const records = [{ a: '\n"x"' }, { a: '\n""' }, { a: '\n"q"r"' }];

                assert.deepEqual(csv2json(json2csv(records)), records);
            });

            it('should keep the answer it had for a value whose only leading whitespace is not the eol delimiter', () => {
                // The quoted-value check is gated on the eol prefix, so a value that merely starts with
                //   whitespace is parsed as it was before.
                assert.deepStrictEqual(csv2json('a\n "x"'), [{ a: 'x' }]);
                assert.deepStrictEqual(csv2json('a\n  "1"'), [{ a: '1' }]);
                assert.deepStrictEqual(csv2json('a\n\t"true"'), [{ a: 'true' }]);
                assert.deepStrictEqual(csv2json('a\n 5'), [{ a: 5 }]);
                assert.deepStrictEqual(csv2json('a\n "5"'), [{ a: '5' }]);
            });

            it('should round-trip a value that begins with the eol delimiter and has whitespace around the wrap', () => {
                const records = [{ a: '\n "x"' }, { a: '\n  "x"  ' }];

                assert.deepEqual(csv2json(json2csv(records)), records);
            });

            it('should read a wrapped first field that begins with the eol delimiter in a record wider than the header', () => {
                // A record may carry more fields than the header; the extra ones are dropped as they are
                //   for any wide row, so the quoted reading only has to reach the header's width.
                assert.deepStrictEqual(csv2json('a,b\n"\nq",y,z'), [{ a: '\nq', b: 'y' }]);
                assert.deepStrictEqual(csv2json('"\nabc",x', { headerFields: ['a'] }), [{ a: '\nabc' }]);
            });

            it('should count a header that ends with the field delimiter without the implied field', () => {
                // The split line holds an entry for the field implied by the trailing delimiter, so a
                //   header that ends with the delimiter has one column fewer than that. The same row
                //   under headerFields of the same width is the answer to match.
                assert.deepStrictEqual(csv2json('a,b,\n"\nabc",x,y'), [{ a: '\nabc', b: 'x' }]);
                assert.deepStrictEqual(csv2json('"\nabc",x,y', { headerFields: ['a', 'b', ''] }), [{ a: '\nabc', b: 'x' }]);
                assert.deepStrictEqual(csv2json('a,b,,\n"\nabc",x,y,z'), [{ a: '\nabc', b: 'x' }]);
                assert.deepStrictEqual(csv2json('"\nabc",x,y,z', { headerFields: ['a', 'b', '', ''] }), [{ a: '\nabc', b: 'x' }]);
            });

            it('should read a record whose last column is empty under a header that ends with the field delimiter', () => {
                assert.deepStrictEqual(csv2json('a,b,\n"\nabc",x,'), [{ a: '\nabc', b: 'x' }]);
                assert.deepStrictEqual(csv2json('"\nabc",x,', { headerFields: ['a', 'b', ''] }), [{ a: '\nabc', b: 'x' }]);
            });

            it('should keep the quotes and whitespace of a wrapped value that is a quoted string', () => {
                for (const value of ['"hello"\n', '"hello" ', ' "hello" ', '\t"5"', '"a","b" ']) {
                    assert.deepStrictEqual(csv2json(json2csv([{ a: value, b: 1 }])), [{ a: value, b: 1 }]);
                }
            });

            it('should keep a value that begins with the eol delimiter and is a double quoted string as text', () => {
                // json detection reads a double quoted string whatever the configured wrap is, so a value
                //   that opens with the eol delimiter keeps its quotes and its whitespace.
                const single = { delimiter: { wrap: '\'' } };

                for (const value of ['\n"x"', '\n"5"', '\n"a,b"', '\n\t"x"']) {
                    assert.deepEqual(csv2json(json2csv([{ a: value }], single), single), [{ a: value }]);
                }

                const pipe = { delimiter: { wrap: '|' } };

                assert.deepEqual(csv2json(json2csv([{ a: '\n"x"' }], pipe), pipe), [{ a: '\n"x"' }]);
            });

            it('should keep a mid-record field that begins with the eol delimiter and is a double quoted string', () => {
                const single = { delimiter: { wrap: '\'' } };
                const csv = 'a,b\nx,\'\n"y"\'';

                assert.deepEqual(csv2json(csv, single), [{ a: 'x', b: '\n"y"' }]);
            });

            it('should leave the json detection alone for a value that does not begin with the eol delimiter', () => {
                assert.deepEqual(csv2json('a\n"x"'), [{ a: 'x' }]);
                assert.deepEqual(csv2json('a\n"x"', { delimiter: { wrap: '\'' } }), [{ a: 'x' }]);
                assert.deepEqual(csv2json('a\n"\n[1,2]"'), [{ a: [1, 2] }]);
                assert.deepEqual(csv2json('a\n{"k":1}'), [{ a: { k: 1 } }]);
            });

            it('should pass an eol-leading value to a custom parseValue function', () => {
                const seen: string[] = [];
                const parseValue = (value: string) => {
                    seen.push(value);
                    return `seen:${value}`;
                };
                const single = { delimiter: { wrap: '\'' }, parseValue };

                assert.deepEqual(csv2json('a\n"\nabc"', { parseValue }), [{ a: 'seen:\nabc' }]);
                assert.deepEqual(csv2json('a,b\nx,"\nabc"', { parseValue }), [{ a: 'seen:x', b: 'seen:\nabc' }]);
                assert.deepEqual(csv2json('a\n"\n""x"""', { parseValue }), [{ a: 'seen:\n"x"' }]);
                assert.deepEqual(csv2json('a\n\'\nabc\'', single), [{ a: 'seen:\nabc' }]);
                assert.deepEqual(seen, ['\nabc', 'x', '\nabc', '\n"x"', '\nabc']);
            });

            it('should keep the built-in json detection when no parseValue is given', () => {
                assert.deepEqual(csv2json('a\n"\n""x"""'), [{ a: '\n"x"' }]);
                assert.deepEqual(csv2json('a\n"x"'), [{ a: 'x' }]);
                assert.deepEqual(csv2json('a\n"x"', { parseValue: undefined }), [{ a: 'x' }]);
            });

            it('should treat a parseValue of JSON.parse the same as a function that calls it', () => {
                const csvs = ['a\n"x"', 'a\n"\n""x"""', 'a\n{"k":1}', 'a\n"\n[1,2]"', 'a,b\nx,"\ny"'],
                    byReference = (csv: string) => csv2json(csv, { parseValue: JSON.parse }),
                    byCall = (csv: string) => csv2json(csv, { parseValue: (value: string) => JSON.parse(value) });

                csvs.forEach((csv) => assert.deepStrictEqual(byReference(csv), byCall(csv)));
                assert.deepStrictEqual(byReference('a\n"x"'), [{ a: 'x' }]);
            });

            it('should answer the closing-wrap lookup once per record on a large csv', function () {
                this.timeout(60000);

                // Each record starts with a wrap followed by the eol delimiter, so every record asks
                //   whether a closing wrap follows. The eol here neither begins nor ends with the wrap,
                //   which is what lets the question be asked at every record: an eol that begins with
                //   the wrap is blocked by the character after the opening wrap, and one that ends with
                //   it is blocked by the character before it. Every record is quoted, so a lookup that
                //   does not run, or that answers far from the right position, changes the record count
                //   this asserts. It does not pin the position itself: the values are long and the
                //   closing wrap is distant, so a one-character shift leaves the count alone.
                const recordCount = 6000,
                    eol = ';x',
                    record = '"' + eol + 'a'.repeat(100) + '",x',
                    csv = 'a,b' + eol + (record + eol).repeat(recordCount - 1) + record,
                    json = csv2json(csv, { delimiter: { eol } });

                assert.strictEqual(json.length, recordCount);
                assert.deepStrictEqual(json[0], { a: eol + 'a'.repeat(100), b: 'x' });
            });

            it('should read a quoted header field that begins with the eol delimiter', () => {
                // On the header line there is no width to check against and no earlier record to merge
                //   into, so the closing wrap only has to end the field, with a well formed remainder.
                assert.deepStrictEqual(csv2json('"\ncol",b\nx,y'), [{ '\ncol': 'x', b: 'y' }]);
                assert.deepStrictEqual(csv2json('"\ncol",b', { headerFields: ['\ncol', 'b'] }), [{ '\ncol': '\ncol', b: 'b' }]);
                assert.deepStrictEqual(csv2json('"\ncol"\nx,y'), [{ '\ncol': 'x' }]);
            });

            it('should keep the records after a quoted header field whose remainder is malformed', () => {
                // The closing wrap is followed by text before the next field delimiter, so the header
                //   reading is refused and the wrap is a literal character. Reading it as the header
                //   would swallow the records below it.
                assert.strictEqual(csv2json('"\nid,name\n1,a\n2,"b"\n3,c').length, 4);
                assert.strictEqual(csv2json('"\n1,a\n2,"b"\n3,c').length, 3);
                assert.strictEqual(csv2json('"\na,b\n1,"x"\n2,3').length, 3);
            });

            it('should leave a header with nothing after it with no records', () => {
                // A header line is not a record, and a header whose last field ends with the field
                //   delimiter leaves an empty last column, not a record after it.
                assert.deepStrictEqual(csv2json('"\ncol",b'), []);
                assert.deepStrictEqual(csv2json('"\ncol"\n'), []);
                assert.deepStrictEqual(csv2json('"\na",a,'), []);
                assert.deepStrictEqual(csv2json('"\n1",a,'), []);
                assert.deepStrictEqual(csv2json('"\ncol",b,'), []);
                assert.deepStrictEqual(csv2json('"\n1a,\nb",1,'), []);
                assert.deepStrictEqual(csv2json('"\na,  1\n,b 11", 11aa,'), []);
                assert.deepStrictEqual(csv2json('"\n\na1 a1a,a11\n ",,b,'), []);
            });

            it('should not throw on a header line whose quoted field is followed by a bare wrap', () => {
                // The remainder after the closing wrap is malformed, so the reading is refused and the
                //   line is split literally. Without that refusal these two lines reach the record
                //   parsing as a single quoted value and throw.
                assert.deepStrictEqual(csv2json('"\n1","\n'), []);
                assert.doesNotThrow(() => csv2json('"\n\nx","x""'));
            });

            it('should not leave a file whose records the header reading ate with no records', () => {
                // The header line is a quoted field that spans the line break and the splitter stops before
                //   the record below it, so the first pass reaches no record at all. Reading the file again
                //   with the header reading refused returns one. Its keys are the header line read literally,
                //   so this asserts that the record is there, not that the record is right.
                assert.strictEqual(csv2json('"\n"\n"""').length, 1);
                assert.strictEqual(csv2json('"\n"\n,a""').length, 1);
                // The escaped pair at the end of this one is kept in the first pass now, so the count
                //   is the one csv.reader returns rather than the one the second pass reached.
                assert.strictEqual(csv2json('"\n\n"\n,"""').length, 1);
            });

            it('should keep a header line whose quoted field never closes as it is', () => {
                assert.deepStrictEqual(csv2json('"\nabc'), [{ '"': 'abc' }]);
                assert.strictEqual(csv2json('"\nid,name\n1,a\n2,"b"\n3,c').length, 4);
                assert.strictEqual(csv2json('"\n1,a\n2,"b"\n3,c').length, 3);
                assert.strictEqual(csv2json('"\na,b\n1,"x"\n2,3').length, 3);
            });

            it('should take the closing wrap at or after the position the lookup is asked about', () => {
                // A wrap later in the file is not this field's closing wrap. A lookup that answers with
                //   one of those instead merges these records into a single one, so this asserts the
                //   three records the base commit returns.
                assert.deepStrictEqual(csv2json('a,b\n"\nx"y\n1,"z",w'), [
                    { a: '"', b: undefined },
                    { a: 'x"y', b: undefined },
                    { a: 1, b: 'z' }
                ]);
            });

            it('should keep the records of a file whose first field is empty and whose eol begins with the wrap delimiter', () => {
                // The first record is a pair of wraps, so the second wrap is not the start of an eol-leading field.
                const json = csv2json('"","count.x","abv"', {
                    headerFields: ['a'],
                    delimiter: { eol: '",' }
                });
                assert.deepStrictEqual(json, [{ a: '"' }, { a: 'count.x' }]);
            });

            it('should not read a wrap inside the eol delimiter as a closing wrap', () => {
                const json = csv2json('";"', {
                    headerFields: ['a'],
                    delimiter: { eol: ';"' }
                });
                assert.deepStrictEqual(json, [{ a: '"' }]);
            });

            // Test case for #316
            it('should read a wrapped field that begins with an eol delimiter that contains the wrap', () => {
                // The pair of wraps after the eol is an escaped wrap, so the field closes on the last
                //   wrap and holds the eol characters: '"' + ';"' + '""' + '"' is the value ';"'.
                const json = csv2json('";"""', {
                    headerFields: ['a'],
                    delimiter: { eol: ';"' }
                });
                assert.deepStrictEqual(json, [{ a: ';"' }]);
            });

            it('should round trip a value that begins with an eol delimiter that contains the wrap', () => {
                const records = [{ a: ';"' }],
                    csv = json2csv(records, {
                        prependHeader: false,
                        delimiter: { eol: ';"' }
                    });
                assert.deepStrictEqual(csv2json(csv, {
                    headerFields: ['a'],
                    delimiter: { eol: ';"' }
                }), records);
            });

            // Test case for #316
            it('should not treat a wrap in the middle of a field as a malformed record', () => {
                const json = csv2json('a,b,c\n"\nabc",x"y,z');
                assert.deepStrictEqual(json, [{ a: '\nabc', b: 'x"y', c: 'z' }]);
            });
            // Test case for #316
            it('should keep a record that ends with an escaped pair when the record already holds a field', () => {
                // json2csv never ends its output with an eol, so a record can end this way. The quoted
                //   field and the unquoted one are both kept; a line with no field in it is not.
                assert.deepStrictEqual(csv2json('a\n"ab""'), [{ a: 'ab"' }]);
                assert.deepStrictEqual(csv2json('a\nx""'), [{ a: 'x"' }]);
                assert.deepStrictEqual(csv2json('a,b\nx""'), [{ a: 'x"', b: undefined }]);
                assert.deepStrictEqual(csv2json('a""'), []);
            });

            it('should keep every field of a record whose last field ends with an escaped pair', () => {
                const json = csv2json('"\n",a""', { headerFields: ['a', 'b'] });
                assert.deepStrictEqual(json, [{ a: '\n', b: 'a"' }]);
            });

            it('should round trip a two column record whose fields end with a wrap', () => {
                const records = [{ a: 'a"', b: ';"' }],
                    csv = json2csv(records, {
                        prependHeader: false,
                        delimiter: { eol: ';"' }
                    });
                assert.deepStrictEqual(csv2json(csv, {
                    headerFields: ['a', 'b'],
                    delimiter: { eol: ';"' }
                }), records);
            });
            // Test case for #316
            it('should read a record that ends with a pair of wraps once, not twice', () => {
                // The record is one wrapped field whose content begins with the eol and ends with the
                //   wrap, so the pair at the end is an escaped wrap and not a second record.
                assert.deepStrictEqual(csv2json('a,b\n"\n"""', { headerFields: ['a', 'b'] }), [
                    { a: 'a', b: 'b' },
                    { a: '\n"', b: undefined }
                ]);
                assert.deepStrictEqual(csv2json('a,b\n"\n"""'), [{ a: '\n"', b: undefined }]);
            });

            // Test case for #316
            it('should split a field at the delimiter that follows a wrap in the middle of the field', () => {
                // A wrap in the middle of an unquoted field is a literal character, so the delimiter
                //   after it splits the field rather than folding the rest of the line into one value.
                assert.deepStrictEqual(csv2json('a,b,c\n"\nabc",x"y",zz'), [
                    { a: '\nabc', b: 'x"y"', c: 'zz' }
                ]);
                assert.deepStrictEqual(csv2json('a,b\n5",x'), [{ a: '5"', b: 'x' }]);
                assert.deepStrictEqual(csv2json('a\n5",x'), [{ a: '5"' }]);
                assert.deepStrictEqual(csv2json('a,b\nx"y,z'), [{ a: 'x"y', b: 'z' }]);
            });

            it('should keep splitting at a delimiter that closes a quoted field', () => {
                // The closing wrap still hands the value over, so these do not take the literal reading.
                assert.deepStrictEqual(csv2json('a,b\n"x,y",z'), [{ a: 'x,y', b: 'z' }]);
                assert.deepStrictEqual(csv2json('a,b\n"x""y",z'), [{ a: 'x"y', b: 'z' }]);
                assert.deepStrictEqual(csv2json('a,b\n"\nx",y'), [{ a: '\nx', b: 'y' }]);
            });

            it('should not swallow the records that follow a wrap that never closes a field', () => {
                // A quoted field later in the file does not close this one, so the stray wrap is a literal.
                assert.deepEqual(csv2json('a\n"\nx\n"y,z'), [{ a: '"' }, { a: 'x' }, { a: '"y,z' }]);
                assert.deepEqual(csv2json('a\n"\nx\ny\n"z,w'), [{ a: '"' }, { a: 'x' }, { a: 'y' }, { a: '"z,w' }]);
            });

            it('should preserve quoted values ending with a comma before a CRLF delimiter', () => {
                const json = csv2json('a,b\r\n1,"x,"\r\n2,y', {
                    delimiter: { eol: '\r\n' }
                });
                assert.deepEqual(json, [{ a: 1, b: 'x,' }, { a: 2, b: 'y' }]);
            });

            // Test case for #153
            it('should wrap first column with crlf line break', () => {
                const json = csv2json(csvTestData.firstColumnWrapCRLF, {
                    delimiter: { eol: '\r\n' }
                });
                assert.deepEqual(json, jsonTestData.firstColumnWrapCRLF);
            });

            it('should handle an opening wrap delimiter in the first field after an eol delimiter', () => {
                const json = csv2json('a,b\r\n",x",y', {
                    delimiter: { eol: '\r\n' }
                });
                assert.deepEqual(json, [{ a: ',x', b: 'y' }]);
            });

            it('should handle an opening wrap delimiter after an eol following a trailing empty field', () => {
                const json = csv2json('a,b\r\n1,\r\n"x",y', {
                    delimiter: { eol: '\r\n' }
                });
                assert.deepEqual(json, [{ a: 1, b: '' }, { a: 'x', b: 'y' }]);
            });

            it('should ignore blank lines in the middle of a CSV and blank-only inputs', () => {
                assert.deepStrictEqual(csv2json('a,b,c\n1,2,3\n\n4,5,6\n'), [
                    { a: 1, b: 2, c: 3 },
                    { a: 4, b: 5, c: 6 }
                ]);
                assert.deepStrictEqual(csv2json('a,b\n1,2\n\n\n3,4\n'), [
                    { a: 1, b: 2 },
                    { a: 3, b: 4 }
                ]);
                assert.deepStrictEqual(csv2json('a,b\r\n1,2\r\n\r\n3,4\r\n', {
                    delimiter: { eol: '\r\n' }
                }), [
                    { a: 1, b: 2 },
                    { a: 3, b: 4 }
                ]);
                assert.deepStrictEqual(csv2json('a,b;,1,2;,;,3,4;,', {
                    delimiter: { eol: ';,' }
                }), [
                    { a: 1, b: 2 },
                    { a: 3, b: 4 }
                ]);
                assert.deepStrictEqual(csv2json('1,2\n\n3,4\n', {
                    headerFields: ['a', 'b']
                }), [
                    { a: 1, b: 2 },
                    { a: 3, b: 4 }
                ]);
                assert.deepStrictEqual(csv2json('\n\n'), []);
                // Valid boundary controls: blank line inside a wrapped field, explicit empty fields, empty wrapped field.
                assert.deepStrictEqual(csv2json('a,b\n"line1\n\nline2",2\n'), [
                    { a: 'line1\n\nline2', b: 2 }
                ]);
                assert.deepStrictEqual(csv2json('a,b\n,\n1,2\n'), [
                    { a: '', b: '' },
                    { a: 1, b: 2 }
                ]);
                assert.deepStrictEqual(csv2json('a\n""\n1\n'), [
                    { a: '' },
                    { a: 1 }
                ]);
                // Single-column CSVs encode empty values as bare blank lines, so keep them.
                assert.deepStrictEqual(csv2json('a\nx\n\ny'), [
                    { a: 'x' },
                    { a: '' },
                    { a: 'y' }
                ]);
                assert.deepStrictEqual(csv2json('a\n\nx'), [
                    { a: '' },
                    { a: 'x' }
                ]);
                assert.deepStrictEqual(csv2json('x\n\ny', { headerFields: ['a'] }), [
                    { a: 'x' },
                    { a: '' },
                    { a: 'y' }
                ]);
                assert.deepStrictEqual(csv2json('x,y\n\nz,w', { headerFields: ['a'] }), [
                    { a: 'x' },
                    { a: 'z' }
                ]);
                assert.deepStrictEqual(csv2json('\n\na,b\n1,2'), [
                    { a: 1, b: 2 }
                ]);
            });

            it('should strip the excel byte order mark character, if specified, and convert to json', () => {
                const json = csv2json(csvTestData.excelBOM, {
                    excelBOM: true
                });
                assert.deepEqual(json, jsonTestData.assortedValues);
            });

            it('should trim header fields and still convert to json', () => {
                const json = csv2json(csvTestData.trimHeader, {
                    trimHeaderFields: true
                });
                assert.deepEqual(json, jsonTestData.trimmedHeader);
            });

            it('should keep the whitespace around an escaped dot when trimming header fields', () => {
                const json = csv2json(' No\\. of items , address . St\\. Name \n3,Main', {
                    trimHeaderFields: true
                });
                assert.deepEqual(json, [{ 'No. of items': 3, address: { 'St. Name': 'Main' } }]);
            });

            it('should only treat a dot after an odd number of backslashes as escaped when trimming header fields', () => {
                const convert = (header: string, trimHeaderFields: boolean) => csv2json(`${header}\n1`, { trimHeaderFields });

                for (const backslashes of ['\\', '\\\\\\']) {
                    assert.deepEqual(convert(` a ${backslashes}. b `, true), convert(`a ${backslashes}. b`, false));
                }
                for (const backslashes of ['', '\\\\', '\\\\\\\\']) {
                    assert.deepEqual(convert(` a${backslashes}. b `, true), convert(`a${backslashes}.b`, false));
                }
            });

            it('should trim the whitespace next to a backslash when trimming header fields', () => {
                const convert = (header: string, trimHeaderFields: boolean) => csv2json(`${header}\n1`, { trimHeaderFields });

                for (const [header, trimmed] of [
                    ['a\\ ', 'a\\'],
                    ['a\\ \t ', 'a\\'],
                    [' \\a ', '\\a'],
                    [' \\ ', '\\'],
                    ['a . b\\ ', 'a.b\\'],
                    ['a\\\\ . \\b', 'a\\\\.\\b']
                ]) {
                    assert.deepEqual(convert(header, true), convert(trimmed, false));
                }
            });

            it('should trim field values and still convert to json', () => {
                const json = csv2json(csvTestData.trimFields, {
                    trimFieldValues: true
                });
                assert.deepEqual(json, jsonTestData.trimmedFields);
            });

            it('should trim the strings in an array that also holds other types of values', () => {
                const data = [
                    { a: [1, 2] },
                    { a: [true, null, '  x  '] },
                    { a: [{ b: 1 }, '  y'] },
                    { a: [['z  ', 3], []] }
                ];
                assert.deepStrictEqual(csv2json(json2csv(data), { trimFieldValues: true }), [
                    { a: [1, 2] },
                    { a: [true, null, 'x'] },
                    { a: [{ b: 1 }, 'y'] },
                    { a: [['z', 3], []] }
                ]);
            });

            it('should trim the strings in an array returned by a custom value parser', () => {
                const json = csv2json('a\n1; x ;2', {
                    trimFieldValues: true,
                    parseValue: (value) => value.split(';').map((item) => Number(item) || item)
                });
                assert.deepStrictEqual(json, [{ a: [1, 'x', 2] }]);
            });

            it('should not share an array that a custom value parser returns more than once', () => {
                const buffer: string[] = [];
                const json = csv2json('a\nx\ny', {
                    expandNestedPaths: false,
                    parseValue: (value) => {
                        buffer[0] = value;
                        return buffer;
                    }
                });
                assert.deepStrictEqual(json, [{ a: ['x'] }, { a: ['y'] }]);
            });

            it('should select the exact decoded header when quoted names differ by one quote', () => {
                const csv = '"a""b","a""""b"\nx,y';
                assert.deepEqual(csv2json(csv, { keys: ['a"b'] }), [{ 'a"b': 'x' }]);
                assert.deepEqual(csv2json(csv, { keys: ['a""b'] }), [{ 'a""b': 'y' }]);
            });

            it('should use the provided keys and still convert to json', () => {
                const json = csv2json(csvTestData.assortedValues, {
                    keys: ['arrayOfStrings', 'object.subField']
                });
                assert.deepEqual(json, jsonTestData.specifiedKeys);
            });

            it('should use a custom value parser function when provided', () => {
                const updatedJson = jsonTestData.trimmedFields.map((doc: any) => {
                    doc.arrayOfStrings = 'Parsed Value';
                    doc.object.subField = 'Parsed Value';
                    doc.number = 'Parsed Value';
                    doc.isBoolean = 'Parsed Value';
                    doc.optionalField = 'Parsed Value';
                    return doc;
                });

                const json = csv2json(csvTestData.trimmedFields, {
                    parseValue: () => 'Parsed Value'
                });
                assert.deepEqual(json, updatedJson);
            });

            it('should be able to parse CSV with no header line provided', () => {
                const headerlessCsv = csvTestData.unwindWithSpecifiedKeys.split(options.delimiter.eol)
                    .splice(1)
                    .join(options.delimiter.eol);

                const json = csv2json(headerlessCsv, {
                    headerFields: ['data.category', 'data.options.name']
                });
                assert.deepEqual(json, jsonTestData.unwindWithSpecifiedKeys);
            });

            it('should be able to parse CSV with no header line provided and different header fields', () => {
                const headerlessCsv = csvTestData.unwindWithSpecifiedKeys.split(options.delimiter.eol)
                        .splice(1)
                        .join(options.delimiter.eol),
                    expectedJson = jsonTestData.unwindWithSpecifiedKeys.map((doc: any) => {
                        doc.category = doc.data.category;
                        doc.product = doc.data.options.name;
                        delete doc.data;
                        return doc;
                    });

                const json = csv2json(headerlessCsv, {
                    headerFields: ['category', 'product']
                });
                assert.deepEqual(json, expectedJson);
            });

            it('should be able to parse CSV with no header line provided and only some of the fields', () => {
                const headerlessCsv = csvTestData.unwindWithSpecifiedKeys.split(options.delimiter.eol)
                        .splice(1)
                        .join(options.delimiter.eol),
                    expectedJson = jsonTestData.unwindWithSpecifiedKeys.map((doc: any) => {
                        doc.category = doc.data.category;
                        delete doc.data;
                        return doc;
                    });

                const json = csv2json(headerlessCsv, {
                    headerFields: ['category']
                });
                assert.deepEqual(json, expectedJson);
            });

            it('should only convert the provided keys when header fields are provided', () => {
                const json = csv2json('1,Ann,Main St\n2,Bob,Elm St', {
                    headerFields: ['id', 'name', 'address.street'],
                    keys: ['address.street', 'id']
                });
                assert.deepEqual(json, [
                    { id: 1, address: { street: 'Main St' } },
                    { id: 2, address: { street: 'Elm St' } }
                ]);
            });

            it('should process the closing wrap after an embedded CRLF before a field delimiter or EOF', () => {
                const json = csv2json('a,b,c\r\n"x","\r\n",z\r\n"y","","\r\n"', {
                    delimiter: { eol: '\r\n' }
                });
                assert.deepEqual(json, [{ a: 'x', b: '\r\n', c: 'z' }, { a: 'y', b: '', c: '\r\n' }]);
            });

            // Test case for issue #240
            it('should handle newline characters properly when inside of a field delimiter', () => {
                const json = csv2json(csvTestData.newlineWithWrapDelimiters);
                assert.deepEqual(json, jsonTestData.newlineWithWrapDelimiters);
            });
        });
    });

    describe('csv2json Promise Chain Usage', () => {
        describe('Default Options', () => {
            beforeEach(() => {
                options = utils.deepCopy(defaultOptions);
                jsonTestData = utils.deepCopy(testJsonFiles);
                csvTestData = utils.deepCopy(testCsvFiles);
            });

            /**
             * Since the functionality has been thoroughly tested in the main csv2json() block,
             * we just need to verify that the promisified version of the function is working
             * as expected here - specifically that data is returned properly and errors are
             * sent to the catch block.
             */

            it('should still work with an empty array', () => {
                const json = csv2json(csvTestData.noData);

                assert.deepEqual(json, jsonTestData.noData);
            });

            it('should still convert an array of json documents', () => {
                const json = csv2json(csvTestData.array);

                assert.deepEqual(json, jsonTestData.array);
            });

            describe('Error Handling', () => {
                it('should still throw an error when not passed data and it should hit the catch block', () => {
                    try {
                        csv2json(null as any);
                    } catch (error) {
                        assert.equal((error as Error).message, `${constants.errors.csv2json.cannotCallOn} null.`);

                        return;
                    }

                    throw testFailureError;
                });

                it('should still throw an error the data is of the wrong type and it should hit the catch block', () => {
                    try {
                        csv2json(new Date() as any);
                    } catch (error) {
                        assert.equal((error as Error).message, constants.errors.csv2json.dataCheckFailure);

                        return;
                    }

                    throw testFailureError;
                });
            });
        });
    });
}
