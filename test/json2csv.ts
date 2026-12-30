/* eslint-disable @typescript-eslint/no-explicit-any */
'use strict';

import assert from 'assert';
import { csv2json, json2csv } from '../src/converter';
import * as constants from '../src/constants';
import * as utils from '../src/utils';
import testJsonFiles from './config/testJsonFilesList';
import testCsvFiles from './config/testCsvFilesList';

const defaultOptions = constants.defaultJson2CsvOptions,
    testFailureError = new Error('Should not have succeeded');

export function runTests() {
    let options = utils.deepCopy(defaultOptions),
        jsonTestData: typeof testJsonFiles,
        csvTestData: typeof testCsvFiles;

    describe('json2csv Usage', () => {
        describe('Default Options', () => {
            beforeEach(() => {
                options = utils.deepCopy(defaultOptions);
                jsonTestData = utils.deepCopy(testJsonFiles);
                csvTestData = utils.deepCopy(testCsvFiles);
            });

            it('should convert an empty array to an empty csv', () => {
                const csv = json2csv(jsonTestData.noData);
                assert.equal(csv, csvTestData.noData);
            });

            it('should convert a single document to csv', () => {
                const csv = json2csv(jsonTestData.singleDocument);
                assert.equal(csv, csvTestData.singleDocument);
            });

            it('should convert objects with arrays to csv correctly', () => {
                const csv = json2csv(jsonTestData.array);
                assert.equal(csv, csvTestData.array);
            });

            it('should quote timestamp-containing text without changing its contents', () => {
                assert.strictEqual(json2csv(jsonTestData.quotedTimestampText), csvTestData.quotedTimestampText);
            });

            it('should convert objects with dates to csv correctly', () => {
                const csv = json2csv([jsonTestData.date]);
                assert.equal(csv, csvTestData.date);
            });

            it('should convert objects with null to csv correctly', () => {
                const csv = json2csv(jsonTestData.null);
                assert.equal(csv, csvTestData.null);
            });

            it('should convert objects with undefined to csv correctly', () => {
                // Force the value to be set to undefined
                jsonTestData.undefined.colorPreference = undefined;

                const csv = json2csv([jsonTestData.undefined]);
                assert.equal(csv, csvTestData.undefined);
            });

            it('should convert nested json documents to csv', () => {
                const csv = json2csv(jsonTestData.nested);
                assert.equal(csv, csvTestData.nested);
            });

            it('should convert nested json documents with missing fields to csv', () => {
                const csv = json2csv(jsonTestData.nestedMissingField);
                assert.equal(csv, csvTestData.nestedMissingField);
            });

            it('should convert a document with fields containing commas to csv', () => {
                const csv = json2csv(jsonTestData.comma);
                assert.equal(csv, csvTestData.comma);
            });

            it('should convert a document with fields containing quotes to csv', () => {
                const csv = json2csv(jsonTestData.quotes);
                assert.equal(csv, csvTestData.quotes);
            });

            it('should convert a document with header containing quotes to csv', () => {
                const csv = json2csv(jsonTestData.quotesHeader);
                assert.equal(csv, csvTestData.quotesHeader);
            });

            it('should convert a document with fields containing quotes and commas to csv', () => {
                const csv = json2csv(jsonTestData.quotesAndCommas);
                assert.equal(csv, csvTestData.quotesAndCommas);
            });

            it('should convert a document with fields containing an assortment of values to csv', () => {
                const csv = json2csv(jsonTestData.assortedValues);
                assert.equal(csv, csvTestData.assortedValues);
            });

            it('should convert a document with fields containing eol characters to csv', () => {
                const csv = json2csv(jsonTestData.eol);
                assert.equal(csv, csvTestData.eol);
            });

            it('should properly convert the cases involving an empty field value in the csv', () => {
                const csv = json2csv(jsonTestData.csvEmptyLastValue);
                assert.equal(csv, csvTestData.csvEmptyLastValue);
            });

            it('should properly handle headers with the same name as native Map methods', () => {
                const csv = json2csv(jsonTestData.nativeMapMethod);
                assert.equal(csv, csvTestData.nativeMapMethod);
            });

            // Test case for #184
            it('should properly handle keys with nested dots in them', () => {
                const csv = json2csv(jsonTestData.nestedDotKeys);
                assert.equal(csv, csvTestData.nestedDotKeys);
            });

            // Test case for #184
            it('should properly handle keys with nested dots in them even when they appear in array fields', () => {
                const csv = json2csv(jsonTestData.nestedDotKeysWithArray);
                assert.equal(csv, csvTestData.nestedDotKeysWithArray);
            });

            // Test case for #230
            it('should properly handle falsy values in documents', () => {
                const csv = json2csv(jsonTestData.falsyValues);
                assert.equal(csv, csvTestData.falsyValues);
            });
        });

        describe('Error Handling', () => {
            it('should throw an error when the provided data is of the wrong type', () => {
                try {
                    json2csv(undefined as any);
                    throw testFailureError;
                } catch (error) {
                    assert.equal(error instanceof Error ? error.message : '', `${constants.errors.json2csv.cannotCallOn} undefined.`);
                }
            });

            it('should throw an error about not having been passed data - null', () => {
                try {
                    json2csv(null as any);
                    throw testFailureError;
                } catch (error) {
                    assert.equal(error instanceof Error ? error.message : '', `${constants.errors.json2csv.cannotCallOn} null.`);
                }
            });

            it('should throw an error about not having been passed data - undefined', () => {
                try {
                    json2csv(undefined as any);
                    throw testFailureError;
                } catch (error) {
                    assert.equal(error instanceof Error ? error.message : '', `${constants.errors.json2csv.cannotCallOn} undefined.`);
                }
            });

            it('should throw an error if the documents do not have the same schema', () => {
                try {
                    json2csv(jsonTestData.nestedMissingField, {
                        checkSchemaDifferences: true
                    });
                    throw testFailureError;
                } catch (error) {
                    assert.equal(error instanceof Error ? error.message : '', constants.errors.json2csv.notSameSchema);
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

            it('should use the provided field delimiter and still convert to json', () => {
                const testFieldDelimiter = '/',
                    replacementRegex = new RegExp(options.delimiter.field, 'g'),
                    testCsv = csvTestData.nested.replace(replacementRegex, testFieldDelimiter);

                const csv = json2csv(jsonTestData.nested, {
                    delimiter: { field: testFieldDelimiter }
                });
                assert.equal(csv, testCsv);
            });

            it('should use the provided wrap delimiter and still convert to json', () => {
                const testWrapDelimiter = '\'',
                    replacementRegex = new RegExp(options.delimiter.wrap, 'g'),
                    testCsv = csvTestData.comma.replace(replacementRegex, testWrapDelimiter);

                const csv = json2csv(jsonTestData.comma, {
                    delimiter: { wrap: testWrapDelimiter }
                });
                assert.equal(csv, testCsv);
            });

            it('should use the provided end of line delimiter and still convert to json', () => {
                const testEolDelimiter = '\r\n',
                    replacementRegex = new RegExp(options.delimiter.eol, 'g'),
                    testCsv = csvTestData.comma.replace(replacementRegex, testEolDelimiter);

                const csv = json2csv(jsonTestData.comma, {
                    delimiter: { eol: testEolDelimiter }
                });
                assert.equal(csv, testCsv);
            });

            it('should wrap a field value that contains the end of line delimiter', () => {
                const records = [{ name: 'Ann', note: 'x|y' }, { name: 'Bob', note: 'ok' }],
                    delimiter = { eol: '|' };

                const csv = json2csv(records, { delimiter });
                assert.equal(csv, 'name,note|Ann,"x|y"|Bob,ok');
                assert.deepEqual(csv2json(csv, { delimiter }), records);
            });

            it('should wrap a header that contains the end of line delimiter', () => {
                const records = [{ 'a|b': 1, c: 2 }],
                    delimiter = { eol: '|' };

                const csv = json2csv(records, { delimiter });
                assert.equal(csv, '"a|b",c|1,2');
                assert.deepEqual(csv2json(csv, { delimiter }), records);
            });

            it('should use the fieldTitleMap title for a key that contains the end of line delimiter', () => {
                const delimiter = { eol: '|' };

                assert.equal(json2csv([{ 'a|b': 1 }], { delimiter, fieldTitleMap: { 'a|b': 'Account' } }), 'Account|1');
                assert.equal(json2csv([{ 'a|b': 1 }], { delimiter, fieldTitleMap: { 'a|b': 'c|d' } }), '"c|d"|1');
            });

            it('should use the keys title for a key that contains the end of line delimiter', () => {
                const csv = json2csv([{ 'a|b': 1 }], {
                    delimiter: { eol: '|' },
                    keys: [{ field: 'a|b', title: 'Account' }]
                });
                assert.equal(csv, 'Account|1');
            });

            it('should trim a header that contains the end of line delimiter before wrapping it', () => {
                const csv = json2csv([{ ' a|b ': 1 }], {
                    delimiter: { eol: '|' },
                    trimHeaderFields: true
                });
                assert.equal(csv, '"a|b"|1');
            });

            it('should not wrap a trimmed header that does not contain the end of line delimiter', () => {
                const csv = json2csv([{ ' true ': 1 }], { trimHeaderFields: true, wrapBooleans: true });
                assert.equal(csv, 'true\n1');
            });

            it('should wrap a header once when it contains the end of line, field, and wrap delimiters', () => {
                const records = [{ 'a|b,"c"': 1 }],
                    delimiter = { eol: '|' };

                const csv = json2csv(records, { delimiter });
                assert.equal(csv, '"a|b,""c"""|1');
                assert.deepEqual(csv2json(csv, { delimiter }), records);
            });

            it('should wrap a field value that ends with part of an end of line delimiter that overlaps itself', () => {
                const records = [{ k: 'm', v: 'xa' }, { k: 'n', v: 'z' }],
                    delimiter = { eol: 'aa' };

                const csv = json2csv(records, { delimiter });
                assert.equal(csv, 'k,vaam,"xa"aan,z');
                assert.deepEqual(csv2json(csv, { delimiter }), records);
            });

            it('should only wrap a field value that contains the whole end of line delimiter when it is multiple characters', () => {
                const records = [{ a: 'x<>y', b: '1 < 2' }, { a: 'z', b: '3 > 2' }],
                    delimiter = { eol: '<>' };

                const csv = json2csv(records, { delimiter });
                assert.equal(csv, 'a,b<>"x<>y",1 < 2<>z,3 > 2');
                assert.deepEqual(csv2json(csv, { delimiter }), records);
            });

            it('should wrap a field value once when it contains the end of line, field, and wrap delimiters', () => {
                const records = [{ a: 'x|y,"z"', b: 'ok' }],
                    delimiter = { eol: '|' };

                const csv = json2csv(records, { delimiter });
                assert.equal(csv, 'a,b|"x|y,""z""",ok');
                assert.deepEqual(csv2json(csv, { delimiter }), records);
            });

            it('should not wrap a field value that contains "|" when it is not the end of line delimiter', () => {
                assert.equal(json2csv([{ a: 'x|y' }]), 'a\nx|y');
            });

            it('should wrap fields when a custom eol delimiter is formed across a field boundary', () => {
                const wideEmpty = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`c${i}`, '']));
                const wideExpected = [
                    Array.from({ length: 50 }, (_, i) => `c${i}`).join(','),
                    ['', ...Array(49).fill('""')].join(','),
                ].join(',,');
                const quotedThenEol = Object.fromEntries([
                    ...Array.from({ length: 50 }, (_, i) => [`q${i}`, 'x,']),
                    ['last', 'a\nb'],
                ]);
                const quotedThenEolExpected = [
                    [...Array.from({ length: 50 }, (_, i) => `q${i}`), 'last'].join(','),
                    [...Array(50).fill('"x,"'), '"a\nb"'].join(','),
                ].join('\n');
                const cases = [
                    {
                        records: [{ a: 'xa', b: 'b' }],
                        delimiter: { eol: 'a,b' },
                        expected: '"a",ba,b"xa",b',
                    },
                    {
                        records: [{ a: 'x', b: 'b' }],
                        delimiter: { eol: ',b' },
                        expected: 'a,"b",bx,"b"',
                    },
                    {
                        records: [{ a: 'xa', b: 'b' }, { a: 'y', b: 'z' }],
                        delimiter: { eol: 'a,b' },
                        expected: '"a",ba,b"xa",ba,by,z',
                    },
                    {
                        records: [{ a: 'xa', b: 'b' }],
                        delimiter: { eol: 'a,' },
                        expected: '"a",ba,"xa",b',
                    },
                    {
                        records: [{ a: 'a', b: 'b', c: 'c' }],
                        delimiter: { eol: 'a,b,c' },
                        expected: '"a",b,ca,b,c"a",b,c',
                    },
                    {
                        records: [{ a: 'x', b: '', c: 'y' }],
                        delimiter: { eol: ',,' },
                        expected: 'a,b,c,,x,"",y',
                    },
                    {
                        records: [{ a: 'x', b: '' }],
                        delimiter: { eol: ',,' },
                        expected: 'a,b,,x,""',
                    },
                    {
                        records: [wideEmpty],
                        delimiter: { eol: ',,' },
                        expected: wideExpected,
                    },
                    {
                        records: [quotedThenEol],
                        delimiter: {},
                        expected: quotedThenEolExpected,
                    },
                ];

                for (const { records, delimiter, expected } of cases) {
                    const csv = json2csv(records, { delimiter });
                    assert.equal(csv, expected);
                    assert.deepEqual(csv2json(csv, { delimiter }), records);
                }
            });

            it('should include an excel byte order mark character at the beginning of the csv', () => {
                const csv = json2csv(jsonTestData.assortedValues, {
                    excelBOM: true
                });
                assert.equal(csv, csvTestData.excelBOM);
            });

            it('should not prepend a header if it the options indicate not to add one to the csv', () => {
                const csv = json2csv(jsonTestData.assortedValues, {
                    prependHeader: false
                });
                assert.equal(csv, csvTestData.noHeader);
            });

            it('should use the default for options that are explicitly undefined', () => {
                const csv = json2csv([{ a: { b: 1 }, 'c.d': 2 }], {
                    prependHeader: undefined,
                    escapeHeaderNestedDots: undefined,
                    expandNestedObjects: undefined
                });
                assert.equal(csv, json2csv([{ a: { b: 1 }, 'c.d': 2 }]));
                assert.equal(csv, 'a.b,c\\.d\n1,2');
            });

            it('should sort the header in the csv', () => {
                const csv = json2csv(jsonTestData.assortedValues, {
                    sortHeader: true
                });
                assert.equal(csv, csvTestData.sortedHeader);
            });

            it('should sort the header with a custom function in the csv', () => {
                const csv = json2csv(jsonTestData.assortedValues, {
                    sortHeader: (a, b) => b.localeCompare(a)
                });
                assert.equal(csv, csvTestData.sortedHeaderCustom);
            });

            it('should trim the header fields when specified', () => {
                const csv = json2csv(jsonTestData.trimHeader, {
                    trimHeaderFields: true
                });
                assert.equal(csv, csvTestData.trimmedHeader);
            });

            it('should use the title of a key with surrounding whitespace when trimming the header fields', () => {
                const csv = json2csv([{ ' name ': 'Alice', ' age ': 30 }], {
                    keys: [{ field: ' name ', title: 'Full Name' }, ' age '],
                    trimHeaderFields: true
                });
                assert.equal(csv, 'Full Name,age\nAlice,30');
            });

            it('should not use the title of a key for another key that is the same when trimmed', () => {
                const csv = json2csv([{ ' name ': 'Alice', name: 'Bob' }], {
                    keys: [{ field: ' name ', title: 'Padded' }, 'name'],
                    trimHeaderFields: true
                });
                assert.equal(csv, 'Padded,name\nAlice,Bob');
            });

            it('should keep the whitespace around a dot in a key when trimming the header fields', () => {
                const csv = json2csv([{ ' No. of items ': 3, ' address ': { ' St. Name ': 'Main' } }], {
                    trimHeaderFields: true
                });
                assert.equal(csv, 'No\\. of items,address.St\\. Name\n3,Main');
            });

            it('should only treat a dot after an odd number of backslashes as escaped when trimming the header fields', () => {
                const convert = (key: string) => json2csv([], { keys: [key], trimHeaderFields: true });

                for (const backslashes of ['\\', '\\\\\\']) {
                    assert.equal(convert(` a ${backslashes}. b `), `a ${backslashes}. b\n`);
                }
                for (const backslashes of ['', '\\\\', '\\\\\\\\']) {
                    assert.equal(convert(` a${backslashes}. b `), `a${backslashes}.b\n`);
                }
            });

            it('should trim the whitespace next to a backslash when trimming the header fields', () => {
                const csv = json2csv([{ 'a\\ ': 1, 'b\\ \t ': 2, ' \\c ': 3, ' \\ ': 4 }], { trimHeaderFields: true });
                assert.equal(csv, 'a\\,b\\,\\c,\\\n1,2,3,4');

                const nested = json2csv([], { keys: ['a . b\\ ', 'a\\\\ . \\c'], trimHeaderFields: true });
                assert.equal(nested, 'a.b\\,a\\\\.\\c\n');
            });

            it('should keep the whitespace around a dot in a key that needs wrapping when trimming the header fields', () => {
                const csv = json2csv([{ 'No. of items, total': 3, address: { ' St. Name, City': 'Main' } }], { trimHeaderFields: true });
                assert.equal(csv, '"No\\. of items, total","address.St\\. Name, City"\n3,Main');
            });

            it('should trim the field values when specified', () => {
                const csv = json2csv(jsonTestData.trimFields, {
                    trimFieldValues: true
                });
                assert.equal(csv, csvTestData.trimmedFields);
            });

            it('should check schema differences when specified - no data', () => {
                const csv = json2csv(jsonTestData.noData, {
                    checkSchemaDifferences: true
                });
                assert.equal(csv, csvTestData.noData);
            });

            it('should check schema differences when specified - same schema', () => {
                const csv = json2csv(jsonTestData.quotesAndCommas, {
                    checkSchemaDifferences: true
                });
                assert.equal(csv, csvTestData.quotesAndCommas);
            });

            it('should use the specified keys, if provided', () => {
                const csv = json2csv(jsonTestData.assortedValues, {
                    keys: ['arrayOfStrings', 'object.subField']
                });
                assert.equal(csv, csvTestData.specifiedKeys);
            });

            it('should only contain a header when given an empty array and the keys option is provided', () => {
                const csv = json2csv(jsonTestData.noData, {
                    keys: ['arrayOfStrings', 'object.subField']
                });
                assert.equal(csv, csvTestData.specifiedKeysNoData);
            });

            it('should use the specified empty field value, if provided', () => {
                jsonTestData.emptyFieldValues[0].number = undefined;

                const csv = json2csv(jsonTestData.emptyFieldValues, {
                    emptyFieldValue: ''
                });

                // Replace double quotation marks around the empty field which are used
                //   to verify that csv2json properly handles that case
                const expectedCsv = csvTestData.emptyFieldValues
                    .replace(',"",', ',,')
                    .replace(/\n"",/g, '\n,');

                assert.equal(csv, expectedCsv);
            });

            it('should expand array objects when specified - without objects', () => {
                const csv = json2csv(jsonTestData.array, {
                    expandArrayObjects: true
                });
                const expectedCsv = csvTestData.array
                    .replace('"[""json-2-csv""]"', 'json-2-csv')
                    .replace('[]', '');
                assert.equal(csv, expectedCsv);
            });

            it('should use a falsy empty field value for empty arrays when expanding array objects', () => {
                const data = [{ a: ['x'] }, { a: [] }, { a: [null] }];

                assert.equal(json2csv(data, { expandArrayObjects: true, emptyFieldValue: 0 }), 'a\nx\n0\n0');
                assert.equal(json2csv(data, { expandArrayObjects: true, emptyFieldValue: false }), 'a\nx\nfalse\nfalse');
                assert.equal(json2csv(data, { expandArrayObjects: true }), 'a\nx\n\n""');
            });

            it('should expand array objects when specified - with an object containing an empty array', () => {
                // Change the features array to be empty
                jsonTestData.arrayObjects[1].features = [];
                const csv = json2csv(jsonTestData.arrayObjects, {
                    expandArrayObjects: true
                });
                assert.equal(csv, csvTestData.arrayObjects.replace('testing', ''));
            });

            it('should expand array objects when specified - with objects containing an array of objects', () => {
                const csv = json2csv(jsonTestData.arrayMixedObjNonObj, {
                    expandArrayObjects: true
                });
                assert.equal(csv, csvTestData.arrayMixedObjNonObj);
            });

            it('should expand array objects when specified - with objects containing an array of objects', () => {
                const csv = json2csv(jsonTestData.arrayObjects, {
                    expandArrayObjects: true
                });
                assert.equal(csv, csvTestData.arrayObjects);
            });

            it('should handle unwinding empty array values when specified', () => {
                const csv = json2csv(jsonTestData.unwindEmptyArray, {
                    unwindArrays: true
                });
                assert.equal(csv, csvTestData.unwindEmptyArray);
            });

            it('should unwind array values when specified', () => {
                const csv = json2csv(jsonTestData.unwind, {
                    unwindArrays: true
                });
                assert.equal(csv, csvTestData.unwind);
            });

            it('should unwind nested array values when the earlier array has a length of 1', () => {
                const csv = json2csv(jsonTestData.arraySingleArray, {
                    unwindArrays: true
                });
                assert.equal(csv, csvTestData.arraySingleArray);
            });

            it('should unwind array values when specified - with keys specified', () => {
                const csv = json2csv(jsonTestData.unwind, {
                    unwindArrays: true,
                    keys: ['data.category', 'data.options.name']
                });
                assert.equal(csv, csvTestData.unwindWithSpecifiedKeys);
            });

            it('should use the locale format when specified', () => {
                const csv = json2csv(jsonTestData.localeFormat, {
                    useLocaleFormat: true,
                    unwindArrays: true
                });
                assert.equal(csv, csvTestData.localeFormat);
            });

            it('should convert objects with dates to iso8601 format correctly', () => {
                // Convert to a date since the `dob` value is imported as a string by default for some reason
                jsonTestData.date.dob = new Date('1990-01-01T05:00:00.000Z');

                const csv = json2csv([jsonTestData.date], { useDateIso8601Format: true });
                assert.equal(csv, csvTestData.date);
            });

            it('should not throw on an invalid date when converting dates to iso8601 format', () => {
                const csv = json2csv([
                    { id: 1, due: new Date('2026-01-01T00:00:00.000Z') },
                    { id: 2, due: new Date('invalid') }
                ], { useDateIso8601Format: true });
                assert.equal(csv, 'id,due\n1,2026-01-01T00:00:00.000Z\n2,Invalid Date');
            });

            it('should allow keys to be specified without titles', () => {
                const csv = json2csv(jsonTestData.unwind, {
                    unwindArrays: true,
                    keys: [
                        { field: 'data.category' },
                        'data.options.name'
                    ]
                });
                assert.equal(csv, csvTestData.unwindWithSpecifiedKeys);
            });

            it('should allow titles to be specified for certain keys, but not others when not unwinding arrays', () => {
                const csv = json2csv(jsonTestData.unwind, {
                    unwindArrays: false,
                    keys: [
                        { field: 'data.category', title: 'Category' },
                        'data.options.name'
                    ]
                });
                assert.equal(csv, csvTestData.withSpecifiedKeys.replace('data.category,data.options.name', 'Category,data.options.name'));
            });

            it('should allow titles to be specified for certain keys, but not others', () => {
                const csv = json2csv(jsonTestData.unwind, {
                    unwindArrays: true,
                    keys: [
                        { field: 'data.category', title: 'Category' },
                        'data.options.name'
                    ]
                });
                assert.equal(csv, csvTestData.unwindWithSpecifiedKeys.replace('data.category,data.options.name', 'Category,data.options.name'));
            });

            it('should allow titles to be specified', () => {

                const csv = json2csv(jsonTestData.unwind, {
                    unwindArrays: false,
                    keys: [
                        { field: 'data.category', title: 'Category' },
                        { field: 'data.options.name', title: 'Option Name' }
                    ]
                });
                assert.equal(csv, csvTestData.withSpecifiedKeys.replace('data.category,data.options.name', 'Category,Option Name'));
            });

            it('should allow titles to be specified when not unwinding arrays', () => {
                const csv = json2csv(jsonTestData.unwind, {
                    unwindArrays: true,
                    keys: [
                        { field: 'data.category', title: 'Category' },
                        { field: 'data.options.name', title: 'Option Name' }
                    ]
                });
                assert.equal(csv, csvTestData.unwindWithSpecifiedKeys.replace('data.category,data.options.name', 'Category,Option Name'));
            });

            it('should wrap a title that contains the field delimiter', () => {
                const csv = json2csv([{ price: 100, qty: 2 }], {
                    keys: [
                        { field: 'price', title: 'Price, USD' },
                        { field: 'qty', title: 'Qty' }
                    ]
                });
                assert.equal(csv, '"Price, USD",Qty\n100,2');
            });

            it('should use the title of a field that has to be wrapped', () => {
                const records = [{ 'price, USD': 100, 'say "hi"': 2, 'multi\nline': 3 }];

                assert.equal(json2csv(records, {
                    fieldTitleMap: { 'price, USD': 'Price', 'say "hi"': 'Greeting, short', 'multi\nline': 'Line' }
                }), 'Price,"Greeting, short",Line\n100,2,3');
                assert.equal(json2csv(records, {
                    keys: [{ field: 'price, USD', title: 'Price' }, 'say "hi"']
                }), 'Price,"say ""hi"""\n100,2');
            });

            it('should use the title of a trimmed field that has to be wrapped', () => {
                const csv = json2csv([{ ' a,b ': 1 }], {
                    fieldTitleMap: { 'a,b': 'Title' },
                    trimHeaderFields: true
                });
                assert.equal(csv, 'Title\n1');
            });

            it('should use the fieldTitleMap title of a keys object without a title', () => {
                const csv = json2csv([{ price: 100, qty: 2 }], {
                    keys: [{ field: 'price' }, 'qty'],
                    fieldTitleMap: { price: 'Price', qty: 'Qty' }
                });
                assert.equal(csv, 'Price,Qty\n100,2');
            });

            it('should unescape dots in a keys object without a title when escapeHeaderNestedDots is false', () => {
                const csv = json2csv([{ 'a.b': 1, 'c.d, e': 2 }], {
                    keys: [{ field: 'a\\.b' }, { field: 'c\\.d, e' }],
                    escapeHeaderNestedDots: false
                });
                assert.equal(csv, 'a.b,"c.d, e"\n1,2');
            });

            it('should wrap a header that contains the field delimiter once its dots are unescaped', () => {
                for (const key of ['a\\.\\.b', { field: 'a\\.\\.b' }]) {
                    const csv = json2csv([{ 'a..b': 1 }], {
                        keys: [key, 'c'],
                        delimiter: { field: '..' },
                        escapeHeaderNestedDots: false
                    });
                    assert.equal(csv.split('\n')[0], '"a..b"..c');
                }
            });

            it('should escape a header that contains the wrap delimiter once its dots are unescaped', () => {
                const csv = json2csv([{ 'a..b': 1 }], {
                    keys: ['a\\.\\.b', 'c'],
                    delimiter: { wrap: '..' },
                    escapeHeaderNestedDots: false
                });
                assert.equal(csv.split('\n')[0], '..a....b..,c');
            });

            it('should not add the titles of keys to the provided fieldTitleMap', () => {
                const fieldTitleMap = { cost: 'Cost' };
                const titled = json2csv([{ price: 1, cost: 2 }], {
                    keys: [{ field: 'price', title: 'Price' }, 'cost'],
                    fieldTitleMap
                });
                const untitled = json2csv([{ price: 1, cost: 2 }], {
                    keys: [{ field: 'price' }, 'cost'],
                    fieldTitleMap
                });
                assert.equal(titled, 'Price,Cost\n1,2');
                assert.equal(untitled, 'price,Cost\n1,2');
                assert.deepEqual(fieldTitleMap, { cost: 'Cost' });
            });

            it('should exclude specified keys from the output', () => {
                // Change the features array to be empty
                const updatedCsvPerOptions = csvTestData.arrayObjects.replace('features.cons,', '')
                    .replace('"[""cost"",""time""]",', '')
                    .replace(',,,', ',,');

                const csv = json2csv(jsonTestData.arrayObjects, {
                    expandArrayObjects: true,
                    keys: ['name', 'features.name', 'features.pros', 'features.cons', 'downloads'],
                    excludeKeys: ['features.cons']
                });
                assert.equal(csv, updatedCsvPerOptions);
            });

            it('should exclude specified keys from the output when unwinding arrays', () => {
                const updatedCsv = csvTestData.unwind.replace(',data.options.name', '')
                    .replace(/,MacBook (Pro|Air) \d+/g, '')
                    .replace(/,(Super|Turbo)charger/g, '')
                    // De-duplicate the lines since the field isn't unwound due to being excluded
                    .replace('5cf7ca3616c91100018844af,Computers\n', '')
                    .replace('5cf7ca3616c91100018844bf,Cars\n', '');

                const csv = json2csv(jsonTestData.unwind, {
                    unwindArrays: true,
                    excludeKeys: ['data.options.name', 'data.options']
                });
                assert.equal(csv, updatedCsv);
            });

            it('should exclude specified deeply nested key from the output when unwinding arrays', () => {
                const updatedCsv = csvTestData.unwind.replace(',data.options.name', '')
                    .replace(/,MacBook (Pro|Air) \d+/g, '')
                    .replace(/,(Super|Turbo)charger/g, '');

                const csv = json2csv(jsonTestData.unwind, {
                    unwindArrays: true,
                    excludeKeys: ['data.options.name']
                });
                assert.equal(csv, updatedCsv);
            });

            // Test case for #244
            it('should exclude a matched key prefix from the output when unwinding arrays', () => {
                const updatedCsv = csvTestData.unwind.replace(',data.options.name', '')
                    .replace(/,MacBook (Pro|Air) \d+/g, '')
                    .replace(/,(Super|Turbo)charger/g, '')
                    .replace('5cf7ca3616c91100018844af,Computers\n', '')
                    // Remove duplicate lines
                    .replace('5cf7ca3616c91100018844bf,Cars\n', '');

                const csv = json2csv(jsonTestData.unwind, {
                    unwindArrays: true,
                    expandArrayObjects: true,
                    excludeKeys: ['data.options']
                });

                assert.equal(csv, updatedCsv);
            });

            // Test case for #244
            it('should exclude a matched key prefix from the output when unwinding arrays', () => {
                const updatedCsv = csvTestData.unwind.replace(',data.category,data.options.name', '')
                    .replace(/,Computers,MacBook (Pro|Air) \d+/g, '')
                    .replace(/,Cars,(Super|Turbo)charger/g, '')
                    .replace('5cf7ca3616c91100018844af\n', '')
                    // Remove duplicate lines
                    .replace('5cf7ca3616c91100018844bf\n', '');

                const csv = json2csv(jsonTestData.unwind, {
                    unwindArrays: true,
                    excludeKeys: ['data']
                });

                assert.equal(csv, updatedCsv);
            });

            // Test case for #244
            it('should exclude a matched key prefix, but not if it is not at the start of the key path', () => {
                const csv = json2csv(jsonTestData.excludeKeyPattern, {
                    expandArrayObjects: true,
                    excludeKeys: ['arr']
                });

                assert.equal(csv, csvTestData.excludeKeyPattern);
            });

            it('should not exclude keys that only start with the same characters as an excluded string key', () => {
                const csv = json2csv([{ id: 1, identifier: 'abc', name: 'foo' }], {
                    excludeKeys: ['id']
                });

                assert.equal(csv, 'identifier,name\nabc,foo');
            });

            it('should exclude keys nested under an excluded string key, but not under a longer key', () => {
                const rows = [{ arr: [{ a: 1 }], arrival: [{ a: 2 }] }];

                ['arr', 'arr.', 'arr.a'].forEach((excludedKey) => {
                    const csv = json2csv(rows, { expandArrayObjects: true, excludeKeys: [excludedKey] });
                    assert.equal(csv, 'arrival.a\n2', `excludeKeys: ['${excludedKey}']`);
                });
            });

            it('should exclude keys with nested dots in them under an excluded string key', () => {
                const csv = json2csv([{ 'baz.a': 1, bazaar: 2 }], { excludeKeys: ['baz'] });

                assert.equal(csv, 'bazaar\n2');
            });

            it('should exclude keys with nested dots in them under an excluded string key when expanding array objects', () => {
                const csv = json2csv([{ arr: [{ 'baz.a': 1, bazaar: 2 }] }], {
                    expandArrayObjects: true,
                    excludeKeys: ['arr.baz']
                });

                assert.equal(csv, 'arr.bazaar\n2');
            });

            it('should match every alternative of an excluded string key up to the end of a path segment', () => {
                const csv = json2csv([{ a: 1, ab: 2, abc: 3, 'ab.c': 4 }], { excludeKeys: ['a|ab'] });

                assert.equal(csv, 'abc\n3');
            });

            it('should match an excluded string key with escaped special characters up to the end of a path segment', () => {
                const csv = json2csv([{ 'a+b (c)': 1, 'a+b (c)d': 2 }], { excludeKeys: ['a\\+b \\(c\\)'] });

                assert.equal(csv, 'a+b (c)d\n2');
            });

            // Requiring a boundary after these would make the RegExp backtrack exponentially on the longer keys
            it('should exclude keys that start with a match of a string key with a group or quantifier', () => {
                const patterns: [string, string][] = [
                    ['ar+', 'arrival'],
                    ['a?b', 'abc'],
                    ['a{2}', 'aab'],
                    ['(a|ab)', 'abc'],
                    ['(a+)+', `${'a'.repeat(24)}x`],
                    ['(?:\\w+\\.?)+', 'customer_shipping_address-line'],
                    ['(a|a)'.repeat(20), `${'a'.repeat(20)}x`]
                ];

                patterns.forEach(([excludedKey, key]) => {
                    const csv = json2csv([{ [key]: 1, '-': 2 }], { excludeKeys: [excludedKey] });
                    assert.equal(csv, '-\n2', `excludeKeys: ['${excludedKey}']`);
                });
            });

            it('should not backtrack exponentially on a long key that nearly matches an excluded string key with nested quantifiers', () => {
                const key = `${'a'.repeat(26)}x`,
                    start = Date.now(),
                    csv = json2csv([{ [key]: 1, name: 'foo' }], { excludeKeys: ['(a+)+'] });

                assert.equal(csv, 'name\nfoo');
                assert.ok(Date.now() - start < 1000, 'conversion should complete within a second');
            });

            it('should match every alternative of an excluded string key with a quantifier only at the start of a key', () => {
                const csv = json2csv([{ identifier: 1, name: 2, surname: 3 }], { excludeKeys: ['id|name+'] });

                assert.equal(csv, 'surname\n3');
            });

            it('should treat special characters in an excluded string key as literal characters in literal mode', () => {
                const row = { 'a+b (c)': 1, 'aab c': 2, '[x]*': 3, x: 4, '^a|b$': 5, b: 6 },
                    csv = json2csv([row], {
                        excludeKeys: ['a+b (c)', '[x]*', '^a|b$'],
                        excludeKeysMode: 'literal'
                    });

                assert.equal(csv, 'aab c,x,b\n2,4,6');
            });

            it('should exclude a key path and the paths nested under it in literal mode', () => {
                const rows = [{ secret: { token: 1, tokens: 2, 'a-b': 3 }, secrets: 4, user: { secret: 5 } }];

                assert.equal(json2csv(rows, { excludeKeys: ['secret'], excludeKeysMode: 'literal' }),
                    'secrets,user.secret\n4,5');
                assert.equal(json2csv(rows, { excludeKeys: ['secret.token'], excludeKeysMode: 'literal' }),
                    'secret.tokens,secret.a-b,secrets,user.secret\n2,3,4,5');
            });

            it('should treat dots in key names like nested key separators in literal mode', () => {
                const rows = [{ a: { b: 1, c: 2 }, 'a.b': 3, ab: 4 }];

                ['a.b', 'a\\.b'].forEach((excludedKey) => {
                    assert.equal(json2csv(rows, { excludeKeys: [excludedKey], excludeKeysMode: 'literal' }), 'a.c,ab\n2,4');
                    assert.equal(json2csv([{ 'a.b': 3, ab: 4 }], {
                        keys: ['a.b', 'ab'],
                        excludeKeys: [excludedKey],
                        excludeKeysMode: 'literal'
                    }), 'ab\n4');
                });
                assert.equal(json2csv(rows, { excludeKeys: ['a'], excludeKeysMode: 'literal' }), 'ab\n4');
            });

            it('should not confuse keys that end in a backslash in literal mode', () => {
                const rows = [{ a: 1, 'a\\': 2, 'a.b': 3, keep: 4 }];

                assert.equal(json2csv(rows, { excludeKeys: ['a\\'], excludeKeysMode: 'literal' }), 'a,keep\n1,4');
                assert.equal(json2csv(rows, { excludeKeys: ['a'], excludeKeysMode: 'literal' }), 'a\\,keep\n2,4');
            });

            it('should exclude descendants of a key ending in one backslash in literal mode', () => {
                assert.equal(json2csv(jsonTestData.excludeKeyTrailingBackslash, {
                    excludeKeys: ['a\\'], excludeKeysMode: 'literal'
                }), csvTestData.excludeKeyTrailingBackslash);
                assert.equal(json2csv([{ 'a\\': { b: 1 }, keep: 2 }], {
                    excludeKeys: ['a'], excludeKeysMode: 'literal'
                }), 'keep\n2');
            });

            it('should use the backslash count at the descendant boundary in literal mode', () => {
                const rows = [{ 'a\\\\': { b: 1 }, 'a\\\\.b': 2, 'a\\': 3, 'a.b': 4, keep: 5 }];

                assert.equal(json2csv(rows, {
                    excludeKeys: ['a\\\\'], excludeKeysMode: 'literal'
                }), 'a\\,a\\.b,keep\n3,4,5');
                assert.equal(json2csv(rows, {
                    excludeKeys: ['a\\'], excludeKeysMode: 'literal'
                }), 'keep\n5');
                assert.equal(json2csv([{ 'a\\\\': 1, keep: 2 }], {
                    excludeKeys: ['a\\'], excludeKeysMode: 'literal'
                }), 'a\\\\,keep\n1,2');
            });

            it('should exclude descendants of a nested key ending in a backslash in literal mode', () => {
                const rows = [{ x: { 'a\\': { b: 1 }, a: { b: 2 } }, keep: 3 }];

                assert.equal(json2csv(rows, {
                    excludeKeys: ['x.a\\'], excludeKeysMode: 'literal'
                }), 'x.a.b,keep\n2,3');
            });

            it('should exclude descendants of backslash-ending keys through expanded arrays in literal mode', () => {
                const rows = [{ items: [{ 'a\\': { b: 1 }, tags: [{ 'a\\\\': { b: 2 } }] }], keep: 3 }];

                assert.equal(json2csv(rows, {
                    expandArrayObjects: true, excludeKeys: ['items.a\\', 'items.tags.a\\\\'], excludeKeysMode: 'literal'
                }), 'keep\n3');
            });

            it('should exclude descendants of backslash-ending keys revealed by unwinding in literal mode', () => {
                const rows = [{ items: [
                    { tags: [{ 'd\\\\': { b: 1 }, 'a\\': { b: 2 }, 'a.b': 3, id: 'x' }] },
                    { tags: [{ 'd\\\\': { b: 4 }, 'a\\': { b: 5 }, 'a.b': 6, id: 'y' }] }
                ], keep: 5 }];

                for (const expandArrayObjects of [false, true]) {
                    assert.equal(json2csv(rows, {
                        expandArrayObjects, unwindArrays: true,
                        excludeKeys: ['items.tags.a\\', 'items.tags.d\\\\'], excludeKeysMode: 'literal'
                    }), 'items.tags.id,keep\nx,5\ny,5');
                }
            });

            it('should exclude descendants of backslash-ending array keys when using indexes in literal mode', () => {
                const rows = [{ x: { 'a\\\\': [{ b: 1 }, { b: 2 }], keep: 3 } }];

                for (const expandArrayObjects of [false, true]) {
                    for (const unwindArrays of [false, true]) {
                        assert.equal(json2csv(rows, {
                            expandArrayObjects, unwindArrays, arrayIndexesAsKeys: true,
                            excludeKeys: ['x.a\\\\'], excludeKeysMode: 'literal'
                        }), 'x.keep\n3');
                    }
                }
            });

            it('should exclude keys of objects nested in expanded array objects in literal mode', () => {
                const rows = [{ items: [{ user: { id: 1, name: 'x' }, tags: [{ id: 2 }] }], total: 3 }];

                assert.equal(json2csv(rows, {
                    expandArrayObjects: true,
                    excludeKeys: ['items.user', 'items.tags.id'],
                    excludeKeysMode: 'literal'
                }), 'total\n3');
            });

            it('should exclude keys of expanded and unwound arrays in literal mode', () => {
                const rows = [{ items: [{ id: 1, name: 'x' }, { id: 2, name: 'y' }], itemsCount: 2 }];

                assert.equal(json2csv(rows, { expandArrayObjects: true, excludeKeys: ['items.id'], excludeKeysMode: 'literal' }),
                    'items.name,itemsCount\n"[""x"",""y""]",2');
                assert.equal(json2csv(rows, { unwindArrays: true, excludeKeys: ['items.id'], excludeKeysMode: 'literal' }),
                    'items.name,itemsCount\nx,2\ny,2');
                assert.equal(json2csv(rows, { unwindArrays: true, excludeKeys: ['items'], excludeKeysMode: 'literal' }),
                    'itemsCount\n2');
                assert.equal(json2csv(rows, { arrayIndexesAsKeys: true, excludeKeys: ['items.0'], excludeKeysMode: 'literal' }),
                    'items.1.id,items.1.name,itemsCount\n2,y,2');
            });

            it('should only exclude the empty key, not keys that start with a dot, for an empty key in literal mode', () => {
                assert.equal(json2csv([{ '.x': 2, keep: 3 }], { excludeKeys: [''], excludeKeysMode: 'literal' }),
                    '\\.x,keep\n2,3');
                assert.equal(json2csv([{ '': 1, '.x': 2, keep: 3 }], { excludeKeys: [''], excludeKeysMode: 'literal' }),
                    '\\.x,keep\n2,3');
                assert.equal(json2csv([{ '.x': 2, keep: 3 }], {
                    keys: ['.x', 'keep'], excludeKeys: [''], excludeKeysMode: 'literal'
                }), '.x,keep\n2,3');
            });

            it('should still exclude provided paths nested under an empty key in literal mode', () => {
                const csv = json2csv([{ '': { x: 1 }, keep: 2 }], { keys: ['.x', 'keep'], excludeKeys: [''], excludeKeysMode: 'literal' });

                assert.equal(csv, 'keep\n2');
            });

            it('should exclude empty-key descendants when explicit dotted keys span mixed record shapes', () => {
                const csv = json2csv([
                    { '.x': 1, keep: 2 },
                    { '': { x: 3 }, keep: 4 }
                ], { keys: ['.x', 'keep'], excludeKeys: [''], excludeKeysMode: 'literal' });

                assert.equal(csv, 'keep\n2\n4');
            });

            it('should exclude inherited empty-key descendants from explicit dotted keys', () => {
                const inheritedEmptyKey = Object.assign(Object.create({ '': { x: 'excluded' } }), { keep: 4 }),
                    csv = json2csv([{ '.x': 1, keep: 2 }, inheritedEmptyKey], {
                        keys: ['.x', 'keep'], excludeKeys: [''], excludeKeysMode: 'literal'
                    });

                assert.equal(csv, 'keep\n2\n4');
            });

            it('should skip nullish records when checking explicit dotted keys for empty-key exclusions', () => {
                const rows = [{ '.x': 1, keep: 2 }, null, undefined] as unknown as object[],
                    csv = json2csv(rows, { keys: ['.x', 'keep'], excludeKeys: [''], excludeKeysMode: 'literal' });

                assert.equal(csv, '.x,keep\n1,2\nnull,null\nnull,null');
            });

            it('should exclude literal keys from the provided keys', () => {
                const csv = json2csv([{ 'a+': 1, aa: 2, b: 3 }], {
                    keys: ['a+', 'aa'],
                    excludeKeys: ['a+'],
                    excludeKeysMode: 'literal'
                });

                assert.equal(csv, 'aa\n2');
            });

            it('should not evaluate an excluded string key as a RegExp in literal mode', () => {
                // As a RegExp, '(' would throw an error for being unterminated
                const csv = json2csv([{ '(': 1, name: 'foo' }], { excludeKeys: ['('], excludeKeysMode: 'literal' });

                assert.equal(csv, 'name\nfoo');
            });

            it('should throw an error when a RegExp is provided in literal mode', () => {
                assert.throws(() => json2csv([{ id: 1, name: 'foo' }], { excludeKeys: [/^id/], excludeKeysMode: 'literal' }),
                    { message: constants.errors.json2csv.excludeKeysNotLiteral });
            });

            it('should use an excluded string key as a RegExp in regex mode', () => {
                const csv = json2csv([{ aab: 1, name: 'foo' }], { excludeKeys: ['a+b'], excludeKeysMode: 'regex' });

                assert.equal(csv, 'name\nfoo');
            });

            it('should still exclude keys by partial name with a RegExp', () => {
                const csv = json2csv([{ id: 1, identifier: 'abc', name: 'foo' }], {
                    excludeKeys: [/^id/]
                });

                assert.equal(csv, 'name\nfoo');
            });

            // Test case for #245
            it('should not escape nested dots in keys with nested dots in them if turned on via the option', () => {
                const csv = json2csv(jsonTestData.nestedDotKeys, { escapeHeaderNestedDots: true }); // Default option value
                assert.equal(csv, csvTestData.nestedDotKeys);
            });

            // Test case for #245
            it('should not escape nested dots in keys with nested dots in them if turned off via the option', () => {
                const csv = json2csv(jsonTestData.nestedDotKeys, { escapeHeaderNestedDots: false });
                assert.equal(csv, csvTestData.nestedDotKeys.replace(/\\\./g, '.'));
            });

            it('should match the final nested fields after unwinding arrays', () => {
                const rows = [{
                    id: 1,
                    baz: [{ a: 'a', array: 'c' }, { a: 'd', array: 'f' }],
                    bazXa: 'unrelated',
                }];
                const csv = json2csv(rows, {
                    keys: [{ field: 'id', title: 'ID' }, { field: 'baz.a', wildcardMatch: true }],
                    unwindArrays: true,
                });
                assert.equal(csv, 'ID,baz.a,baz.array\n1,a,c\n1,d,f');
            });

            it('should only expand the wildcard entry when the same field is also selected explicitly', () => {
                const rows = [{ root: [{ id: 1, idx: 2 }] }];
                const wildcard = { field: 'root.id', wildcardMatch: true };

                assert.equal(json2csv(rows, { keys: ['root.id', wildcard], unwindArrays: true }),
                    'root.id,root.id,root.idx\n1,1,2');
                assert.equal(json2csv(rows, { keys: [wildcard, 'root.id'], unwindArrays: true }),
                    'root.id,root.idx,root.id\n1,2,1');
            });

            it('should match a literal field prefix without unwinding arrays', () => {
                const csv = json2csv([{ baz: { a: 'a', array: 'c' }, bazXa: 'unrelated' }], {
                    keys: [{ field: 'baz.a', wildcardMatch: true }],
                });
                assert.equal(csv, 'baz.a,baz.array\na,c');
            });

            // Test case for #247
            it('should not escape nested dots in keys with nested dots in them if turned off via the option', () => {
                const csv = json2csv(jsonTestData.wildcardMatch, {
                    keys: ['foo', 'bar', 'baz.a', 'baz.array'],
                });
                assert.equal(csv, csvTestData.wildcardMatch);
            });

            // Test case for #247
            it('should not escape nested dots in keys with nested dots in them if turned off via the option', () => {
                const csv = json2csv(jsonTestData.wildcardMatch, {
                    keys: ['foo', 'bar', { field: 'baz.a', wildcardMatch: true }],
                });
                assert.equal(csv, csvTestData.wildcardMatch);
            });

            // Test case for #247
            it('should not escape nested dots in keys with nested dots in them if turned off via the option', () => {
                const updatedCsv = csvTestData.wildcardMatch.replace('baz.a,baz.array', 'baz.a,baz.b,baz.array')
                    .replace('a,c', 'a,b,c');

                const csv = json2csv(jsonTestData.wildcardMatch, {
                    keys: ['foo', 'bar', { field: 'baz', wildcardMatch: true }],
                });
                assert.equal(csv, updatedCsv);
            });

            // Test case for #247
            it('should not escape nested dots in keys with nested dots in them if turned off via the option', () => {
                const updatedCsv = csvTestData.wildcardMatch.replace('foo,bar,baz.a,baz.array', 'foo,baz.a,baz.array,bar')
                    .replace('foo,bar,a,c', 'foo,a,c,bar');

                const csv = json2csv(jsonTestData.wildcardMatch, {
                    keys: ['foo', { field: 'baz.a', wildcardMatch: true }, 'bar'],
                });
                assert.equal(csv, updatedCsv);
            });

            // Test case for #252
            it('should exclude a single key that matches a provided excludeKeys RegExp', () => {
                const updatedCsv = csvTestData.wildcardMatch.replace(',baz.array', ',baz.b').replace(',c', ',b');

                const csv = json2csv(jsonTestData.wildcardMatch, {
                    excludeKeys: [/array/],
                });
                assert.equal(csv, updatedCsv);
            });

            // Test case for #252
            it('should exclude multiple keys that match a provided excludeKeys RegExp', () => {
                const updatedCsv = csvTestData.wildcardMatch.replace(',baz.a,baz.array', '').replace(',a,c', '');

                const csv = json2csv(jsonTestData.wildcardMatch, {
                    excludeKeys: [/baz/],
                });
                assert.equal(csv, updatedCsv);
            });

            // Test case for #207
            it('should include the array indexes in CSV key headers if specified via the option', () => {
                const csv = json2csv(jsonTestData.arrayIndexesAsKeys, {
                    arrayIndexesAsKeys: true,
                });
                assert.equal(csv, csvTestData.arrayIndexesAsKeys);
            });

            it('should use a custom value parser function when provided', () => {
                const updatedCsv = csvTestData.trimmedFields.split('\n');
                const textRow = 'Parsed Value,Parsed Value,Parsed Value,Parsed Value,Parsed Value';
                updatedCsv[1] = textRow;
                updatedCsv[2] = textRow;
                const expectedCsv = updatedCsv.join('\n');

                const csv = json2csv(jsonTestData.trimmedFields, {
                    parseValue: () => 'Parsed Value'
                });
                assert.equal(csv, expectedCsv);
            });

            it('should pass the default value parser to custom value parser function when provided', () => {
                const csv = json2csv(jsonTestData.trimmedFields, {
                    parseValue: (fieldValue, defaultParser) => defaultParser(fieldValue)
                });
                assert.equal(csv, csvTestData.trimmedFields);
            });

            it('should wrap boolean values in wrap delimiters, if specified', () => {
                const csv = json2csv(jsonTestData.emptyFieldValues, {
                    emptyFieldValue: '',
                    wrapBooleans: true
                });

                // Replace raw boolean values with quoted versions
                const expectedCsv = csvTestData.emptyFieldValues
                    .replace(',"",', ',,')
                    .replace(/\n"",/g, '\n,')
                    .replace(/false/g, '"false"')
                    .replace(/true/g, '"true"');

                assert.equal(csv, expectedCsv);
            });

            // Test cases for https://github.com/mrodrig/json-2-csv/issues/281
            // and https://github.com/mrodrig/json-2-csv/issues/276
            it('should wrap all field values and headers in wrap delimiters when wrapAllFields is specified', () => {
                const csv = json2csv([
                    { 'name_one': 'Lorem', 'name_two': 'Ipsum', 'name_three': 'Hello', 'name_four': 'World', 'empty_field': '' }
                ], {
                    wrapAllFields: true,
                    delimiter: { field: ';', wrap: '"', eol: '\n' }
                });

                assert.equal(csv, '"name_one";"name_two";"name_three";"name_four";"empty_field"\n' +
                    '"Lorem";"Ipsum";"Hello";"World";""');
            });

            it('should still escape embedded wrap delimiters when wrapAllFields is specified', () => {
                const csv = json2csv([{ quote: 'He said "hi"', plain: 'no special chars' }], {
                    wrapAllFields: true
                });

                assert.equal(csv, '"quote","plain"\n"He said ""hi""","no special chars"');
            });

            it('should round-trip wrapped output back to the original json when wrapAllFields is specified', () => {
                const records = [{ a: 'x,y', b: 'has "quotes"', c: 'multi\nline', d: 'plain' }];
                const csv = json2csv(records, { wrapAllFields: true });
                assert.deepEqual(csv2json(csv), records);
            });

            it('should wrap an empty value that is alone on the last row so that the record is not lost', () => {
                const cases: Array<[{ a: string }[], string]> = [
                    [[{ a: '' }], 'a\n""'],
                    [[{ a: 'x' }, { a: '' }], 'a\nx\n""'],
                    [[{ a: '' }, { a: '' }], 'a\n\n""'],
                    [[{ a: '' }, { a: 'x' }], 'a\n\nx']
                ];
                for (const [records, expectedCsv] of cases) {
                    const csv = json2csv(records);
                    assert.equal(csv, expectedCsv);
                    assert.deepEqual(csv2json(csv), records);
                }

                const records = [{ a: 'x' }, { a: '' }];
                const delimiter = { wrap: '\'', eol: '\r\n' };
                const csv = json2csv(records, { delimiter });
                assert.equal(csv, 'a\r\nx\r\n\'\'');
                assert.deepEqual(csv2json(csv, { delimiter }), records);
            });

            it('should wrap an empty value that is alone on the first row when there is no header', () => {
                const cases: Array<[{ a: string }[], string]> = [
                    [[{ a: '' }, { a: 'x' }], '""\nx'],
                    [[{ a: '' }, { a: '' }], '""\n""'],
                    [[{ a: '' }, { a: '' }, { a: 'x' }], '""\n\nx']
                ];
                for (const [records, expectedCsv] of cases) {
                    const csv = json2csv(records, { prependHeader: false });
                    assert.equal(csv, expectedCsv);
                    assert.deepEqual(csv2json(csv, { headerFields: ['a'] }), records);
                }

                // An EOL that starts with the field delimiter would split the wrapped value into two fields
                const delimiter = { eol: ',\n' };
                const csv = json2csv([{ a: '' }, { a: 'x' }, { a: '' }, { a: 'y' }], { delimiter, prependHeader: false });
                assert.equal(csv, ',\nx,\n,\ny');
                assert.deepEqual(csv2json(csv, { delimiter, headerFields: ['a'] }), [{ a: 'x' }, { a: '' }, { a: 'y' }]);
            });

            it('should not wrap a lone empty value when the EOL contains the wrap delimiter', () => {
                // The wrapped value would run into the EOL before it, which changes the value of the previous record
                const delimiter = { eol: '"\n' };
                const csv = json2csv([{ a: ',' }, { a: '' }], { delimiter });
                assert.equal(csv, 'a"\n",""\n');
                assert.deepEqual(csv2json(csv, { delimiter }), [{ a: ',' }]);

                // The wrapped value would be the same as the EOL
                assert.equal(json2csv([{ a: 'x' }, { a: '' }], { delimiter: { eol: '""' } }), 'a""x""');
            });

            it('should keep lone empty values with every combination of custom delimiters, with and without a header', () => {
                const recordSets = [
                    [{ a: '' }],
                    [{ a: 'x' }, { a: '' }],
                    [{ a: '' }, { a: 'x' }],
                    [{ a: '' }, { a: '' }, { a: '' }],
                    [{ a: 'x' }, { a: '' }, { a: '' }, { a: 'y' }, { a: '' }, { a: '' }],
                    // Values that are wrapped or escaped right before the empty one
                    ...[',', ';', '\t', '|', '"', '\'', 'a"b', 'a\'b', '\n', '\r\n'].map((a) => [{ a }, { a: '' }])
                ];

                for (const field of [',', ';', '\t', '|']) {
                    for (const wrap of ['"', '\'', '`']) {
                        for (const eol of ['\n', '\r\n', '\r', '~~']) {
                            for (const prependHeader of [true, false]) {
                                for (const wrapAllFields of [true, false]) {
                                    const delimiter = { field, wrap, eol };
                                    const readOptions = prependHeader ? { delimiter } : { delimiter, headerFields: ['a'] };

                                    for (const records of recordSets) {
                                        const csv = json2csv(records, { delimiter, prependHeader, wrapAllFields });
                                        const message = JSON.stringify({ delimiter, prependHeader, wrapAllFields, records, csv });

                                        assert.ok(records[records.length - 1].a !== '' || csv.endsWith(wrap + wrap), message);
                                        assert.deepEqual(csv2json(csv, readOptions), records, message);
                                    }
                                }
                            }
                        }
                    }
                }
            });

            it('should only wrap a lone empty value when the optional wrapping is disabled', () => {
                const options = { wrapAllFields: false, wrapBooleans: false };
                assert.equal(json2csv([{ a: true }, { a: 'x' }, { a: '' }], options), 'a\ntrue\nx\n""');
                assert.equal(json2csv([{ a: 'x' }, { a: 'y' }], options), 'a\nx\ny');

                // An empty wrap delimiter falls back to the default one
                assert.equal(json2csv([{ a: 'x' }, { a: '' }], { ...options, delimiter: { wrap: '' } }), 'a\nx\n""');
            });

            it('should not wrap empty values when there is more than one column', () => {
                const records = [{ a: '', b: '' }, { a: 'x', b: '' }, { a: '', b: '' }];

                const csv = json2csv(records);
                assert.equal(csv, 'a,b\n,\nx,\n,');
                assert.deepEqual(csv2json(csv), records);

                const csvWithoutHeader = json2csv(records, { prependHeader: false });
                assert.equal(csvWithoutHeader, ',\nx,\n,');
                assert.deepEqual(csv2json(csvWithoutHeader, { headerFields: ['a', 'b'] }), records);
            });

            it('should wrap a lone empty value on the last row only when emptyFieldValue leaves it empty', () => {
                for (const empty of [undefined, null, '']) {
                    const records = [{ a: 'x' }, { a: empty }];

                    const csv = json2csv(records, { emptyFieldValue: '' });
                    assert.equal(csv, 'a\nx\n""');
                    assert.deepEqual(csv2json(csv), [{ a: 'x' }, { a: '' }]);

                    assert.equal(json2csv(records, { emptyFieldValue: 'N/A' }), 'a\nx\nN/A');
                    assert.equal(json2csv(records, { emptyFieldValue: 0 }), 'a\nx\n0');
                }
            });

            it('should wrap the resolved title rather than the raw key when wrapAllFields and keys with titles are specified', () => {
                const csv = json2csv([{ price: 5, qty: 2 }], {
                    keys: [{ field: 'price', title: 'Price, USD' }, 'qty'],
                    wrapAllFields: true
                });

                assert.equal(csv, '"Price, USD","qty"\n"5","2"');
            });

            it('should wrap the resolved title from fieldTitleMap when wrapAllFields is specified', () => {
                const csv = json2csv([{ price: 5 }], {
                    fieldTitleMap: { price: 'Price, USD' },
                    wrapAllFields: true
                });

                assert.equal(csv, '"Price, USD"\n"5"');
            });

            // Regression tests for review feedback on PR #299: titles must be looked up by
            //   their raw key and header fields must be wrapped after they are trimmed.
            it('should not resolve a fieldTitleMap entry against the wrapped form of a key when wrapAllFields is specified', () => {
                const csv = json2csv([{ foo: 1 }], {
                    keys: ['foo'],
                    fieldTitleMap: { '"foo"': 'Bar' },
                    wrapAllFields: true
                });

                assert.equal(csv, '"foo"\n"1"');
            });

            it('should trim header fields before wrapping them when wrapAllFields is specified', () => {
                const csv = json2csv([{ ' name ': 1 }], {
                    keys: [' name '],
                    wrapAllFields: true,
                    trimHeaderFields: true
                });

                assert.equal(csv, '"name"\n"1"');
            });

            // Upstream-parity contract: with wrapAllFields off, custom title resolution
            //   must behave exactly as it does without the option at all, and with it on,
            //   the output must be that same header with wrap delimiters added.
            it('should not resolve a fieldTitleMap entry keyed by the untrimmed form of a header when trimHeaderFields is specified', () => {
                const csv = json2csv([{ 'a,b ': 1 }], {
                    keys: ['a,b '],
                    fieldTitleMap: { 'a,b ': 'Title' },
                    trimHeaderFields: true
                });

                assert.equal(csv, '"a,b "\n1');
            });

            it('should resolve a fieldTitleMap entry keyed by the trimmed form of a header when trimHeaderFields is specified', () => {
                const csv = json2csv([{ ' name ': 1 }], {
                    fieldTitleMap: { name: 'Full name' },
                    trimHeaderFields: true
                });

                assert.equal(csv, 'Full name\n1');
            });

            it('should resolve a fieldTitleMap entry keyed by the trimmed form of a header when trimHeaderFields and wrapAllFields are specified', () => {
                const csv = json2csv([{ ' name ': 1 }], {
                    fieldTitleMap: { name: 'Full name' },
                    trimHeaderFields: true,
                    wrapAllFields: true
                });

                assert.equal(csv, '"Full name"\n"1"');
            });

            it('should trim a key with an implicit keys title when trimHeaderFields is specified', () => {
                const csv = json2csv([{ ' name ': 1 }], {
                    keys: [{ field: ' name ' }],
                    trimHeaderFields: true
                });

                assert.equal(csv, 'name\n1');
            });

            it('should trim a key with an implicit keys title when trimHeaderFields and wrapAllFields are specified', () => {
                const csv = json2csv([{ ' name ': 1 }], {
                    keys: [{ field: ' name ' }],
                    trimHeaderFields: true,
                    wrapAllFields: true
                });

                assert.equal(csv, '"name"\n"1"');
            });

            // Regression tests for review feedback on PR #299: with wrapAllFields deferring
            //   header wrapping, an omitted title must not register the key as its own
            //   custom title, otherwise dot unescaping is skipped for keys-as-objects.
            it('should unescape dots in an untitled keys object entry the same way as for a string key when wrapAllFields and escapeHeaderNestedDots false are specified', () => {
                const key = 'a\\.b, c';
                const csv = json2csv([{ [key]: 1 }], {
                    keys: [{ field: key }],
                    wrapAllFields: true,
                    escapeHeaderNestedDots: false
                });

                assert.equal(csv, '"a.b, c"\n"1"');
            });

            it('should still wrap an explicit title when wrapAllFields and escapeHeaderNestedDots false are specified', () => {
                const key = 'a\\.b, c';
                const csv = json2csv([{ [key]: 1 }], {
                    keys: [{ field: key, title: 'Total, EUR' }],
                    wrapAllFields: true,
                    escapeHeaderNestedDots: false
                });

                assert.equal(csv, '"Total, EUR"\n"1"');
            });

            // Regression tests for maintainer feedback on PR #299
            //   (https://github.com/mrodrig/json-2-csv/pull/299#issuecomment-7720568412):
            //   the configured wrap delimiter must be treated as a literal when checking for
            //   and doubling embedded wrap delimiters, not as regex pattern syntax.
            it('should double a "$" wrap delimiter appearing in field values when wrapAllFields is specified', () => {
                const csv = json2csv([{ value: 'a$b' }], {
                    wrapAllFields: true,
                    delimiter: { wrap: '$' }
                });

                assert.equal(csv, '$value$\n$a$$b$');
            });

            it('should double a "." wrap delimiter appearing in field values when wrapAllFields is specified', () => {
                const csv = json2csv([{ value: 'a.b' }], {
                    wrapAllFields: true,
                    delimiter: { wrap: '.' }
                });

                assert.equal(csv, '.value.\n.a..b.');
            });

            it('should not throw when the wrap delimiter is a regex metacharacter that cannot be compiled unescaped when wrapAllFields is specified', () => {
                const csv = json2csv([{ value: 'a+b' }], {
                    wrapAllFields: true,
                    delimiter: { wrap: '+' }
                });

                assert.equal(csv, '+value+\n+a++b+');
            });

            it('should double "$" wrap delimiters in field values even when wrapAllFields is not specified', () => {
                const csv = json2csv([{ value: 'a$b' }], {
                    delimiter: { wrap: '$' }
                });

                assert.equal(csv, 'value\n$a$$b$');
            });

            it('should not interpret "$" sequences in the wrap delimiter as replacement patterns when wrapAllFields is specified', () => {
                const csv = json2csv([{ value: 'x$&y' }], {
                    wrapAllFields: true,
                    delimiter: { wrap: '$&' }
                });

                assert.equal(csv, '$&value$&\n$&x$&$&y$&');
            });

            // Regression tests for review feedback on PR #299: custom titles must not be
            //   split by the key-path trimming that trimHeaderFields applies to raw keys.
            it('should not trim a custom title from fieldTitleMap dot by dot when trimHeaderFields is specified', () => {
                const csv = json2csv([{ price: 5 }], {
                    fieldTitleMap: { price: 'U.S. Dollars' },
                    trimHeaderFields: true
                });

                assert.equal(csv, 'U.S. Dollars\n5');
            });

            it('should not trim a custom title from keys dot by dot when trimHeaderFields is specified', () => {
                const csv = json2csv([{ price: 5, qty: 2 }], {
                    keys: [{ field: 'price', title: 'U.S. Dollars' }, 'qty'],
                    trimHeaderFields: true
                });

                assert.equal(csv, 'U.S. Dollars,qty\n5,2');
            });

            // Test cases for https://github.com/mrodrig/json-2-csv/issues/209
            it('should left trim equals (=) if preventCsvInjection is specified', () => {
                const csv = json2csv([{ name: '=Bob' }], {
                    preventCsvInjection: true
                });

                const expectedCsv = 'name\nBob';

                assert.equal(csv, expectedCsv);
            });

            it('should left trim plus (+) if preventCsvInjection is specified', () => {
                const csv = json2csv([{ name: '+Bob' }], {
                    preventCsvInjection: true
                });

                const expectedCsv = 'name\nBob';

                assert.equal(csv, expectedCsv);
            });

            it('should left trim minus (-) if preventCsvInjection is specified', () => {
                const csv = json2csv([{ name: '-Bob' }], {
                    preventCsvInjection: true
                });

                const expectedCsv = 'name\nBob';

                assert.equal(csv, expectedCsv);
            });

            it('should left trim at (@) if preventCsvInjection is specified', () => {
                const csv = json2csv([{ name: '@Bob' }], {
                    preventCsvInjection: true
                });

                const expectedCsv = 'name\nBob';

                assert.equal(csv, expectedCsv);
            });

            it('should left trim tab (0x09) if preventCsvInjection is specified', () => {
                const csv = json2csv([{ name: String.fromCharCode(9) + 'Bob' }], {
                    preventCsvInjection: true
                });

                const expectedCsv = 'name\nBob';

                assert.equal(csv, expectedCsv);
            });

            it('should left trim carriage return (0x0D) if preventCsvInjection is specified', () => {
                const csv = json2csv([{ name: String.fromCharCode(13) + 'Bob' }], {
                    preventCsvInjection: true
                });

                const expectedCsv = 'name\nBob';

                assert.equal(csv, expectedCsv);
            });

            it('should left trim a combination of csv injection characters if preventCsvInjection is specified', () => {
                const csv = json2csv([{ name: String.fromCharCode(9) + String.fromCharCode(13) + '=+-@Bob' }], {
                    preventCsvInjection: true
                });

                const expectedCsv = 'name\nBob';

                assert.equal(csv, expectedCsv);
            });

            it('should left trim csv injection characters after leading whitespace if preventCsvInjection is specified', () => {
                const csv = json2csv([{ name: '   =SUM(B1:B2)' }], {
                    preventCsvInjection: true
                });

                const expectedCsv = 'name\nSUM(B1:B2)';

                assert.equal(csv, expectedCsv);
            });

            it('should not left trim leading spaces without csv injection characters if preventCsvInjection is specified', () => {
                const csv = json2csv([{ name: '   Bob' }], {
                    preventCsvInjection: true
                });

                const expectedCsv = 'name\n   Bob';

                assert.equal(csv, expectedCsv);
            });

            it('should not alter numbers by removing minus (-) even if preventCsvInjection is specified', () => {
                const csv = json2csv([{ temperature: -10 }], {
                    preventCsvInjection: true
                });

                const expectedCsv = 'temperature\n-10';

                assert.equal(csv, expectedCsv);
            });

            it('should preserve numeric signs after removing leading control characters', () => {
                assert.equal(json2csv([{ value: '\t-10' }], { preventCsvInjection: true }), 'value\n-10');
                assert.equal(json2csv([{ value: '\r-10' }], { preventCsvInjection: true }), 'value\n-10');
                assert.equal(json2csv([{ value: '\t=SUM(A1:A2)' }], { preventCsvInjection: true }), 'value\nSUM(A1:A2)');
            });

            it('should sanitize nested array values when preventCsvInjection is specified', () => {
                const csv = json2csv([{ values: ['=SUM(A1:A2)', '+text', -10, ['@alert', 'safe']] }], {
                    preventCsvInjection: true
                });

                assert.equal(csv, 'values\n"[""SUM(A1:A2)"",""text"",-10,[""alert"",""safe""]]"');
            });

            it('should not left trim a combination of csv injection characters if preventCsvInjection is not specified', () => {
                const originalValue = String.fromCharCode(9) + String.fromCharCode(13) + '=+-@Bob';
                const csv = json2csv([{ name: originalValue }], {});

                const expectedCsv = `name\n"${originalValue}"`;

                assert.equal(csv, expectedCsv);
            });

            const headerInjectionCases = [
                { input: '=HYPERLINK(A1)', expected: 'HYPERLINK(A1)' },
                { input: '+SUM(A1:A2)', expected: 'SUM(A1:A2)' },
                { input: '@SUM(A1:A2)', expected: 'SUM(A1:A2)' },
                { input: '-1+2', expected: '1+2' },
                { input: '\t=SUM(A1:A2)', expected: 'SUM(A1:A2)' },
                { input: '\r+SUM(A1:A2)', expected: 'SUM(A1:A2)' },
                { input: '\t123', expected: '123' },
                { input: '   =SUM(A1:A2)', expected: 'SUM(A1:A2)' },
                { input: '= =SUM(A1:A2)', expected: 'SUM(A1:A2)' },
                { input: '= hello', expected: ' hello' },
                { input: 'Normal Header', expected: 'Normal Header' },
                { input: 'Product Name', expected: 'Product Name' },
                { input: '-10', expected: '-10' }
            ];
            const headerSources = [
                {
                    name: 'field names',
                    convert: (title: string) => json2csv([{ [title]: 'value' }], { preventCsvInjection: true })
                },
                {
                    name: 'fieldTitleMap titles',
                    convert: (title: string) => json2csv([{ header: 'value' }], {
                        preventCsvInjection: true,
                        fieldTitleMap: { header: title }
                    })
                },
                {
                    name: 'keys[].title titles',
                    convert: (title: string) => json2csv([{ header: 'value' }], {
                        preventCsvInjection: true,
                        keys: [{ field: 'header', title }]
                    })
                }
            ];

            headerSources.forEach(({ name, convert }) => {
                it(`should prevent CSV injection in ${name} when preventCsvInjection is specified`, () => {
                    headerInjectionCases.forEach(({ input, expected }) => {
                        assert.equal(convert(input), `${expected}\nvalue`);
                    });
                });
            });

            it('should resolve custom titles before sanitizing colliding field names', () => {
                const csv = json2csv([{ '=name': 'first', name: 'second' }], {
                    preventCsvInjection: true,
                    fieldTitleMap: { name: 'Other column' },
                    trimHeaderFields: true
                });

                assert.equal(csv, 'name,Other column\nfirst,second');
            });

            it('should resolve keys titles before sanitizing colliding field names', () => {
                const csv = json2csv([{ '=name': 'first', name: 'second' }], {
                    preventCsvInjection: true,
                    keys: ['=name', { field: 'name', title: 'Other column' }],
                    trimHeaderFields: true
                });

                assert.equal(csv, 'name,Other column\nfirst,second');
            });

            it('should keep columns distinct when sanitization creates duplicate field names', () => {
                const csv = json2csv([{ '=name': 'first', name: 'second' }], {
                    preventCsvInjection: true
                });

                assert.equal(csv, 'name,name_2\nfirst,second');
                assert.deepEqual(csv2json(csv), [{ name: 'first', 'name_2': 'second' }]);
            });

            it('should generate a nonempty header when sanitization removes the whole field name', () => {
                const csv = json2csv([{ '=': 'value' }], { preventCsvInjection: true });

                assert.equal(csv, 'column_1\nvalue');
                assert.deepEqual(csv2json(csv), [{ 'column_1': 'value' }]);
            });

            it('should keep custom-title columns distinct after sanitization', () => {
                const fieldTitleMapCsv = json2csv([{ first: 'one', second: 'two' }], {
                    preventCsvInjection: true,
                    fieldTitleMap: { first: '=name', second: 'name' }
                });
                const keysTitleCsv = json2csv([{ first: 'one', second: 'two' }], {
                    preventCsvInjection: true,
                    keys: [{ field: 'first', title: '=name' }, { field: 'second', title: 'name' }]
                });

                assert.equal(fieldTitleMapCsv, 'name,name_2\none,two');
                assert.equal(keysTitleCsv, 'name,name_2\none,two');
                assert.deepEqual(csv2json(fieldTitleMapCsv), [{ name: 'one', 'name_2': 'two' }]);
                assert.deepEqual(csv2json(keysTitleCsv), [{ name: 'one', 'name_2': 'two' }]);
            });

            it('should preserve identical custom titles that do not need sanitization', () => {
                const csv = json2csv([{ first: 'one', second: 'two' }], {
                    preventCsvInjection: true,
                    fieldTitleMap: { first: 'Name', second: 'Name' }
                });

                assert.equal(csv, 'Name,Name\none,two');
            });

            it('should sanitize generated suffixes and continue checking for collisions', () => {
                const csv = json2csv([{ first: 'one', second: 'two', third: 'three' }], {
                    preventCsvInjection: true,
                    keys: [
                        { field: 'first', title: '-10' },
                        { field: 'second', title: '-10' },
                        { field: 'third', title: '10_2' }
                    ]
                });

                assert.equal(csv, '-10,10_3,10_2\none,two,three');
            });

            it('should retain the next suffix for repeated sanitized header names', () => {
                const csv = json2csv([{ first: 'one', second: 'two', third: 'three' }], {
                    preventCsvInjection: true,
                    keys: [
                        { field: 'first', title: '=Name' },
                        { field: 'second', title: '=Name' },
                        { field: 'third', title: '=Name' }
                    ]
                });

                assert.equal(csv, 'Name,Name_2,Name_3\none,two,three');
            });

            it('should generate nonempty headers for custom titles sanitized to empty', () => {
                const fieldTitleMapCsv = json2csv([{ field: 'value' }], {
                    preventCsvInjection: true,
                    fieldTitleMap: { field: '=' }
                });
                const keysTitleCsv = json2csv([{ field: 'value' }], {
                    preventCsvInjection: true,
                    keys: [{ field: 'field', title: '=' }]
                });

                assert.equal(fieldTitleMapCsv, 'column_1\nvalue');
                assert.equal(keysTitleCsv, 'column_1\nvalue');
            });

            it('should sanitize headers before escaping custom wrap delimiters', () => {
                const csv = json2csv([{ '+a,b': 'first', c: 'second' }], {
                    preventCsvInjection: true,
                    delimiter: { wrap: '+' }
                });

                assert.equal(csv, '+a,b+,c\nfirst,second');
            });

            it('should wrap generated headers containing CR or LF without injection prevention', () => {
                assert.equal(json2csv([{ 'a\rb': 'value' }]), '"a\rb"\nvalue');
                assert.equal(json2csv([{ 'a\nb': 'value' }], {
                    delimiter: { eol: '\r\n' }
                }), '"a\nb"\r\nvalue');
            });

            it('should wrap custom titles containing CR or LF without injection prevention', () => {
                assert.equal(json2csv([{ header: 'value' }], {
                    fieldTitleMap: { header: 'a\rb' }
                }), '"a\rb"\nvalue');
                assert.equal(json2csv([{ header: 'value' }], {
                    keys: [{ field: 'header', title: 'a\nb' }],
                    delimiter: { eol: '\r\n' }
                }), '"a\nb"\r\nvalue');
            });

            it('should trim wrapped nested header components while preserving outer whitespace', () => {
                const record = [{ ' a ': { ' b,c ': 1 } }];

                assert.equal(json2csv(record, {
                    trimHeaderFields: true,
                    escapeHeaderNestedDots: true
                }), '" a.b,c "\n1');
                assert.equal(json2csv(record, {
                    trimHeaderFields: true,
                    escapeHeaderNestedDots: false
                }), '" a.b,c "\n1');
            });

            it('should wrap boolean headers produced by CSV injection sanitization', () => {
                assert.equal(json2csv([{ '=true': 1, '=false': 2 }], {
                    preventCsvInjection: true,
                    wrapBooleans: true
                }), '"true","false"\n1,2');
                assert.equal(json2csv([{ header: 1 }], {
                    preventCsvInjection: true,
                    wrapBooleans: true,
                    fieldTitleMap: { header: '=true' }
                }), '"true"\n1');
                assert.equal(json2csv([{ header: 1 }], {
                    preventCsvInjection: true,
                    wrapBooleans: true,
                    keys: [{ field: 'header', title: '=false' }]
                }), '"false"\n1');
            });

            // Test case for #184
            it('should handle keys with nested dots when expanding and unwinding arrays', () => {
                const csv = json2csv(jsonTestData.nestedDotKeysWithArrayExpandedUnwound, {
                    expandArrayObjects: true,
                    unwindArrays: true
                });

                // Replace raw boolean values with quoted versions
                const expectedCsv = csvTestData.nestedDotKeysWithArrayExpandedUnwound;

                assert.equal(csv, expectedCsv);
            });

            it('should respect the expandNestedObjects option being set to false', () => {
                const csv = json2csv(jsonTestData.nested, {
                    expandNestedObjects: false,
                });

                assert.equal(csv, csvTestData.nestedNotUnwoundObjects);
            });

            it('should unwind all found arrays', () => {
                const options = {
                    expandArrayObjects: true,
                    unwindArrays: true,
                    emptyFieldValue: '---'
                };

                let expectedCSV = 'Countries.Cities.Streets.Name,Countries.Cities.Streets.Number,Countries.Cities.field\n' +
                    'Road 1,1,---\n' +
                    'Road 2,2,---\n' +
                    '---,---,value';
                let csv = json2csv(jsonTestData.deepNestedArrays.was_already_working, options);
                assert.equal(csv, expectedCSV);

                expectedCSV = 'Countries.Cities.Streets.Name,Countries.Cities.Streets.Number\n' +
                    'Road 1,1\n' +
                    'Road 2,2';
                csv = json2csv(jsonTestData.deepNestedArrays.was_not_working_1, options);
                assert.equal(csv, expectedCSV);

                expectedCSV = 'Continents.Countries.Cities.Streets.Name,Continents.Countries.Cities.Streets.Number,Continents.Countries.Cities.field\n' +
                    'Road 1,1,---\n' +
                    'Road 2,2,---\n' +
                    '---,---,value';
                csv = json2csv(jsonTestData.deepNestedArrays.was_not_working_2, options);
                assert.equal(csv, expectedCSV);

                expectedCSV = 'SolarSystems.Planets.Hemispheres.Continents.Countries.Cities.Streets.Name,SolarSystems.Planets.Hemispheres.Continents.Countries.Cities.Streets.Number\n' +
                    'Road 1,1\n' +
                    'Road 2,2';
                csv = json2csv(jsonTestData.deepNestedArrays.seven_levels_deep, options);
                assert.equal(csv, expectedCSV);
            });

            it('should keep the values of the other fields when unwinding arrays', () => {
                const date = new Date(0),
                    data = [{ date, big: BigInt(1), number: NaN, missing: undefined, list: [1, 2] }],
                    header = 'date,big,number,missing,list\n';

                assert.equal(json2csv(data, { unwindArrays: true }),
                    `${header}${date},1,NaN,undefined,1\n${date},1,NaN,undefined,2`);
                assert.equal(json2csv(data, {
                    unwindArrays: true,
                    parseValue: (value, defaultParser) => value instanceof Date ? 'date' : defaultParser(value)
                }), `${header}date,1,NaN,undefined,1\ndate,1,NaN,undefined,2`);
            });

            it('should use the toJSON representation of objects when unwinding arrays', () => {
                const id = { hex: '0102', toJSON: () => '0102' };

                assert.equal(json2csv([{ id, list: [1, 2] }], { unwindArrays: true }), 'id,list\n0102,1\n0102,2');
            });

            it('should use the values of boxed primitives when unwinding arrays', () => {
                const data = [{ number: new Number(7), boolean: new Boolean(false), string: new String('abc'), list: [1, 2] }];

                assert.equal(json2csv(data, { unwindArrays: true }),
                    'number,boolean,string,list\n7,false,abc,1\n7,false,abc,2');
            });

            it('should provide the key of a value to its toJSON method when unwinding arrays', () => {
                const value = { toJSON: (key: string) => `<${key}>` },
                    root = { toJSON: (key: string) => ({ root: `<${key}>`, list: [1, 2] }), list: [1, 2] };

                assert.equal(json2csv([{ id: value, a: { b: value }, list: [1, 2] }], { unwindArrays: true }),
                    'id,a.b,list\n<id>,<b>,1\n<id>,<b>,2');
                // The items get the keys they have in their array when the list before it is unwound
                assert.equal(json2csv([{ list: [1], items: [value, { c: value }] }], { unwindArrays: true }),
                    'list,items,items.c\n1,<0>,undefined\n1,"{""c"":""<c>""}",<c>');
                assert.equal(json2csv([root], { unwindArrays: true }), 'root,list\n<>,1\n<>,2');
            });

            it('should leave out values without a JSON representation when unwinding arrays', () => {
                for (const result of [undefined, () => 1, Symbol('a')]) {
                    const value = { toJSON: () => result };

                    assert.equal(json2csv([{ id: value, a: { b: value, c: 3 }, list: [1, 2] }], { unwindArrays: true }),
                        'a.c,list\n3,1\n3,2');
                    assert.equal(json2csv([{ list: [1], items: [value, 2] }], { unwindArrays: true }),
                        'list,items\n1,null\n1,2');
                }
                assert.equal(json2csv([{ fn: () => 1, symbol: Symbol('a'), list: [1, 2] }], { unwindArrays: true }),
                    'list\n1\n2');
            });

            it('should use a custom toJSON method of a date when unwinding arrays', () => {
                class CustomDate extends Date {
                    toJSON() {
                        return 'SUBCLASS';
                    }
                }
                const date = new Date(0);
                date.toJSON = () => 'CUSTOM_DATE';

                assert.equal(json2csv([{ date, subclass: new CustomDate(0), list: [1, 2] }], { unwindArrays: true }),
                    'date,subclass,list\nCUSTOM_DATE,SUBCLASS,1\nCUSTOM_DATE,SUBCLASS,2');
            });

            it('should use a replaced toJSON method of all dates when unwinding arrays', () => {
                const nativeToJson = Date.prototype.toJSON;
                Date.prototype.toJSON = () => 'CUSTOM_DATE';

                try {
                    assert.equal(json2csv([{ date: new Date(0), list: [1, 2] }], { unwindArrays: true }),
                        'date,list\nCUSTOM_DATE,1\nCUSTOM_DATE,2');
                } finally {
                    Date.prototype.toJSON = nativeToJson;
                }
            });

            it('should use the toJSON method of a function when unwinding arrays', () => {
                const id = Object.assign(() => 0, { toJSON: (key: string) => key.toUpperCase() });

                assert.equal(json2csv([{ id, list: [1, 2] }], { unwindArrays: true }), 'id,list\nID,1\nID,2');
            });

            it('should convert boxed primitives with custom methods like JSON when unwinding arrays', () => {
                const number = Object.assign(new Number(7), { valueOf: () => 8 }),
                    boolean = Object.assign(new Boolean(false), { valueOf: () => true }),
                    string = Object.assign(new String('abc'), { toString: () => 'z' });

                assert.equal(json2csv([{ number, boolean, string, list: [1, 2] }], { unwindArrays: true }),
                    'number,boolean,string,list\n8,false,z,1\n8,false,z,2');
            });

            it('should convert a boxed primitive with another prototype like JSON when unwinding arrays', () => {
                const value = Object.setPrototypeOf(new Boolean(false), Object.prototype);

                assert.equal(json2csv([{ value, list: [] }], { unwindArrays: true }), 'value,list\nfalse,');
            });

            it('should not reject a Proxy with a trap that throws for Symbol.toStringTag when unwinding arrays', () => {
                const value = new Proxy({ a: 1 }, {
                    get(target, key, receiver) {
                        if (key === Symbol.toStringTag) throw new Error('trap');
                        return Reflect.get(target, key, receiver);
                    },
                    has: () => false
                });

                assert.equal(json2csv([{ value, list: [] }], { unwindArrays: true }), 'value.a,list\n1,');
            });

            it('should convert a JSON.rawJSON value like JSON when unwinding arrays', function () {
                const { rawJSON } = JSON as { rawJSON?: (text: string) => unknown };
                if (!rawJSON) this.skip();
                const value = { toJSON: () => rawJSON('123') };

                assert.equal(json2csv([{ value, text: rawJSON('"abc"'), list: [] }], { unwindArrays: true }),
                    'value,text,list\n123,abc,');
            });

            it('should throw for a boxed number that converts to a BigInt when unwinding arrays', () => {
                const value = Object.assign(new Number(7), { [Symbol.toPrimitive]: () => BigInt(8) });

                assert.throws(() => json2csv([{ value, list: [] }], { unwindArrays: true }), TypeError);
            });

            it('should read the toJSON method of a value once when unwinding arrays', () => {
                let reads = 0;
                const when = Object.defineProperty(new Date(0), 'toJSON', {
                    get: () => reads++ ? Date.prototype.toJSON : () => 'CUSTOM'
                });

                assert.equal(json2csv([{ when, list: [] }], { unwindArrays: true }), 'when,list\nCUSTOM,');
            });

            it('should use a toJSON method that has an own call property when unwinding arrays', () => {
                const toJSON = Object.assign((key: string) => key.toUpperCase(), { call: 'metadata' });

                assert.equal(json2csv([{ id: { toJSON }, list: [] }], { unwindArrays: true }), 'id,list\nID,');
            });

            it('should unwind arrays that have an own map property', () => {
                const values = Object.assign([10, 20], { map: 'label' });

                assert.equal(json2csv([{ values }], { unwindArrays: true }), 'values\n10\n20');
            });

            it('should read a property after the toJSON method of the one before it when unwinding arrays', () => {
                const state = { x: 1 },
                    record = {
                        a: { toJSON: () => state.x = 2 },
                        get b() {
                            return state.x;
                        },
                        list: []
                    };

                assert.equal(json2csv([record], { unwindArrays: true }), 'a,b,list\n2,2,');
            });

            it('should keep strings that start with a null character when unwinding arrays', () => {
                assert.equal(json2csv([{ big: BigInt(5), text: '\0' + '0', list: [1] }], { unwindArrays: true }),
                    'big,text,list\n5,\0' + '0,1');
            });

            it('should keep boxed strings that start with a null character when unwinding arrays', () => {
                const text = new String('\0' + '0');

                assert.equal(json2csv([{ number: NaN, text, list: [1] }], { unwindArrays: true }),
                    'number,text,list\nNaN,\0' + '0,1');
            });

            it('should keep the values of the other fields when unwinding nested and multiple arrays', () => {
                const date = new Date(0),
                    data = [{ date, a: [{ b: [1, 2], big: BigInt(3) }], c: [{ date }, { date: undefined }] }];

                assert.equal(json2csv(data, { unwindArrays: true, useDateIso8601Format: true }), [
                    'date,a.b,a.big,c.date',
                    `${date.toISOString()},1,3,${date.toISOString()}`,
                    `${date.toISOString()},2,3,${date.toISOString()}`,
                    `${date.toISOString()},1,3,undefined`,
                    `${date.toISOString()},2,3,undefined`
                ].join('\n'));
                assert.equal(data[0].date, date);
                assert.deepEqual(data[0].a, [{ b: [1, 2], big: BigInt(3) }]);
            });

            it('should sort the provided keys when unwinding arrays', () => {
                const data = [{ b: [{ c: 1 }, { c: 2 }], a: 3 }],
                    options = { keys: ['b.c', 'a'], unwindArrays: true };

                assert.equal(json2csv(data, { ...options, sortHeader: true }), 'a,b.c\n3,1\n3,2');
                assert.equal(json2csv(data, { ...options, sortHeader: (a: string, b: string) => a.localeCompare(b) }),
                    'a,b.c\n3,1\n3,2');
                assert.equal(json2csv(data, options), 'b.c,a\n1,3\n2,3');
            });

            it('should unwind an array field that is an object in another document', () => {
                const single = { id: 1, item: { sku: 'A', qty: 1 } },
                    multiple = { id: 2, item: [{ sku: 'B', qty: 2 }, { sku: 'C', qty: 3 }] };

                assert.equal(json2csv([single, multiple], { unwindArrays: true }),
                    'id,item.sku,item.qty\n1,A,1\n2,B,2\n2,C,3');
                assert.equal(json2csv([multiple, single], { unwindArrays: true }),
                    'id,item.sku,item.qty\n2,B,2\n2,C,3\n1,A,1');
            });

            it('should unwind an array of primitives that is an object in another document', () => {
                const csv = json2csv([{ a: { b: 1 } }, { a: [2, 3] }], { unwindArrays: true, emptyFieldValue: '' });

                assert.equal(csv, 'a.b,a\n1,"{""b"":1}"\n,2\n,3');
            });

            it('should keep an array under a key that can not be set when unwinding arrays', () => {
                assert.equal(json2csv([{ constructor: ['Ferrari'], points: [25, 18] }], { unwindArrays: true }),
                    'constructor,points\n"[""Ferrari""]",25\n"[""Ferrari""]",18');
                assert.equal(json2csv([{ car: { prototype: [1] }, laps: [{ time: 80 }, { time: 79 }] }], { unwindArrays: true }),
                    'car.prototype,laps.time\n[1],80\n[1],79');
                assert.equal(json2csv([{ '': [1], a: [2, 3] }], { unwindArrays: true }), ',a\n[1],2\n[1],3');
            });

            it('should not unwind the nested fields of an excluded array', () => {
                const csv = json2csv([{ a: { b: 1 } }, { a: [{ b: 2 }, { b: 3 }] }], {
                    unwindArrays: true,
                    excludeKeys: [/^a$/]
                });

                assert.equal(csv, 'a.b\n1\n"[2,3]"');
            });

            it('should rename the header fields according to options', () => {
                const csv = json2csv(jsonTestData.assortedValues, {
                    fieldTitleMap: {
                        'optionalField': 'renamedOptionalField',
                        'object.subField': 'renamedSubField',
                    },
                });

                assert.equal(csv, csvTestData.renamedHeaderField);
            });
        });
    });

    describe('json2csv Promise Chain Usage', () => {
        describe('Default Options', () => {
            beforeEach(() => {
                options = utils.deepCopy(defaultOptions);
                jsonTestData = utils.deepCopy(testJsonFiles);
                csvTestData = utils.deepCopy(testCsvFiles);
            });

            /**
             * Since the functionality has been thoroughly tested in the main json2csv() block,
             * we just need to verify that the promisified version of the function is working
             * as expected here - specifically that data is returned properly and errors are
             * sent to the catch block.
             */

            it('should still work with an empty array', () => {
                const csv = json2csv(jsonTestData.noData);

                assert.equal(csv, csvTestData.noData);
            });

            it('should still work with an array of documents', () => {
                const csv = json2csv(jsonTestData.array);

                assert.equal(csv, csvTestData.array);
            });
        });

        describe('Error Handling', () => {
            it('should throw an error about not having been passed data', () => {
                try {
                    json2csv(undefined as any);
                } catch (error) {
                    assert.equal((error as Error).message, `${constants.errors.json2csv.cannotCallOn} undefined.`);

                    return;
                }

                throw testFailureError;
            });

            it('should throw an error about not having been passed data - null', () => {
                try {
                    json2csv(null as any);
                } catch (error) {
                    assert.equal((error as Error).message, `${constants.errors.json2csv.cannotCallOn} null.`);

                    return;
                }

                throw testFailureError;
            });
        });
    });
}

module.exports = { runTests };
