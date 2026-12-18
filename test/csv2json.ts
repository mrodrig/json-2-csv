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

            it('should preserve a record whose first quoted field begins with the configured eol delimiter', () => {
                const input = [{ a: ';"x', b: 'y' }],
                    options = { delimiter: { eol: ';"' } },
                    csv = json2csv(input, options);

                assert.deepEqual(csv2json(csv, options), input);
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

            it('should trim field values and still convert to json', () => {
                const json = csv2json(csvTestData.trimFields, {
                    trimFieldValues: true
                });
                assert.deepEqual(json, jsonTestData.trimmedFields);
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
