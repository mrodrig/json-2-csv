'use strict';

import { Readable } from 'stream';
import { StringDecoder } from 'string_decoder';
import type { Json2CsvOptions, Csv2JsonOptions } from './types';
import { errors, excelBOM } from './constants';
import { Json2Csv } from './json2csv';
import { Csv2Json } from './csv2json';
import {
    buildJ2COptions,
    buildC2JOptions,
    validate,
    isObject,
    isString,
    computeSchemaDifferences,
} from './utils';

export type { Json2CsvOptions, Csv2JsonOptions } from './types';

export function json2csv(data: object[], options?: Json2CsvOptions): string {
    const builtOptions = buildJ2COptions(options ?? {});

    // Validate the parameters before calling the converter's convert function
    validate(data, isObject, errors.json2csv);

    return Json2Csv(builtOptions).convert(data);
}

export function json2csvStream(data: AsyncIterable<object>, options?: Json2CsvOptions): Readable {
    if (!data || typeof data[Symbol.asyncIterator] !== 'function') {
        throw new Error(`${errors.json2csv.cannotCallOn} ${data}.`);
    }

    const builtOptions = buildJ2COptions(options ?? {}),
        converter = Json2Csv(builtOptions);

    async function* convertRecords() {
        let headerFields: string[] | undefined,
            expectedSchema: string[] | undefined,
            expectedUnwoundSchema: string[] | undefined,
            firstRecord = true;

        for await (const record of data) {
            if (!record || !isObject(record)) {
                throw new Error(errors.json2csv.dataCheckFailure);
            }

            if (firstRecord) {
                headerFields = builtOptions.unwindArrays
                    ? converter.getUnwoundHeaderFields([record])
                    : converter.getHeaderFields([record]);
                expectedSchema = converter.getSchema([record]);
                if (builtOptions.checkSchemaDifferences && builtOptions.unwindArrays) {
                    expectedUnwoundSchema = converter.getUnwoundHeaderFields([record], false);
                }
            } else if (builtOptions.checkSchemaDifferences) {
                const schema = converter.getSchema([record]);

                if (expectedSchema && computeSchemaDifferences(expectedSchema, schema).length > 0) {
                    throw new Error(errors.json2csv.notSameSchema);
                }

                if (builtOptions.unwindArrays) {
                    const unwoundSchema = converter.getUnwoundHeaderFields([record], false);

                    if (expectedUnwoundSchema &&
                        computeSchemaDifferences(expectedUnwoundSchema, unwoundSchema).length > 0) {
                        throw new Error(errors.json2csv.notSameSchema);
                    }
                }
            }

            const csv = converter.convert([record], headerFields, firstRecord);
            yield firstRecord ? csv : builtOptions.delimiter.eol + csv;
            firstRecord = false;
        }

        if (firstRecord && builtOptions.excelBOM) {
            yield excelBOM;
        }
    }

    return Readable.from(convertRecords(), { objectMode: false });
}

export function csv2jsonStream(
    data: AsyncIterable<string | Uint8Array>,
    options?: Csv2JsonOptions
): Readable {
    if (!data || typeof data[Symbol.asyncIterator] !== 'function') {
        throw new Error(`${errors.csv2json.cannotCallOn} ${data}.`);
    }

    const builtOptions = buildC2JOptions(options ?? {}),
        converter = Csv2Json(builtOptions);

    if (!builtOptions.delimiter.field) {
        throw new Error('CSV field delimiter must not be empty.');
    }

    async function* convertRecords() {
        const { field, wrap, eol } = builtOptions.delimiter;
        let decoder = new StringDecoder('utf8'),
            buffer = '',
            recordStart = 0,
            scanIndex = 0,
            insideWrapDelimiter = false,
            fieldStart = true,
            bomChecked = !builtOptions.excelBOM,
            headerFields = builtOptions.headerFields
                ? converter.getHeaderFields('')
                : undefined;

        function stripInitialBOM(text: string): string {
            if (bomChecked || !text.length) return text;

            bomChecked = true;
            return text.startsWith(excelBOM) ? text.slice(excelBOM.length) : text;
        }

        function* parseAvailableRecords(): Generator<object> {
            while (scanIndex < buffer.length) {
                const remainingLength = buffer.length - scanIndex;

                if (!insideWrapDelimiter) {
                    if (buffer.startsWith(eol, scanIndex)) {
                        const record = buffer.slice(recordStart, scanIndex);
                        scanIndex += eol.length;
                        recordStart = scanIndex;
                        fieldStart = true;

                        if (!headerFields) {
                            headerFields = converter.getHeaderFields(record + eol);
                        } else {
                            yield* converter.convertRecord(record + eol, headerFields);
                        }
                        continue;
                    }

                    if (remainingLength < eol.length && eol.startsWith(buffer.slice(scanIndex))) {
                        break;
                    }
                }

                if (buffer.startsWith(wrap, scanIndex)) {
                    if (insideWrapDelimiter) {
                        const nextIndex = scanIndex + wrap.length,
                            nextRemaining = buffer.slice(nextIndex);

                        if (nextIndex === buffer.length ||
                            nextIndex + wrap.length > buffer.length && wrap.startsWith(nextRemaining)) {
                            break;
                        }

                        if (buffer.startsWith(wrap, nextIndex)) {
                            scanIndex = nextIndex + wrap.length;
                            continue;
                        }
                        insideWrapDelimiter = false;
                    } else if (fieldStart) {
                        insideWrapDelimiter = true;
                    }

                    scanIndex += wrap.length;
                    fieldStart = false;
                    continue;
                }

                if (remainingLength < wrap.length && wrap.startsWith(buffer.slice(scanIndex))) {
                    break;
                }

                if (!insideWrapDelimiter) {
                    if (buffer.startsWith(field, scanIndex)) {
                        scanIndex += field.length;
                        fieldStart = true;
                        continue;
                    }

                    if (remainingLength < field.length && field.startsWith(buffer.slice(scanIndex))) {
                        break;
                    }
                }

                scanIndex++;
                fieldStart = false;
            }

            buffer = buffer.slice(recordStart);
            scanIndex -= recordStart;
            recordStart = 0;
        }

        for await (const chunk of data) {
            let decodedChunk: string;

            if (typeof chunk === 'string') {
                decodedChunk = decoder.end() + chunk;
                decoder = new StringDecoder('utf8');
            } else if (chunk instanceof Uint8Array) {
                decodedChunk = decoder.write(Buffer.from(chunk));
            } else {
                throw new Error('CSV stream chunks must be strings or byte arrays.');
            }

            buffer += stripInitialBOM(decodedChunk);
            yield* parseAvailableRecords();
        }

        buffer += stripInitialBOM(decoder.end());

        if (buffer.length > 0) {
            if (!headerFields) {
                headerFields = converter.getHeaderFields(buffer + eol);
            } else {
                yield* converter.convertRecord(buffer, headerFields);
            }
        }
    }

    return Readable.from(convertRecords(), { objectMode: true });
}

export function csv2json(data: string, options?: Csv2JsonOptions): object[] {
    const builtOptions = buildC2JOptions(options ?? {});

    // Validate the parameters before calling the converter's convert function
    validate(data, isString, errors.csv2json);

    return Csv2Json(builtOptions).convert(data);
}
