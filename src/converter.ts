'use strict';

import { Readable } from 'stream';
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
            firstRecord = true;

        for await (const record of data) {
            if (!record || !isObject(record)) {
                throw new Error(errors.json2csv.dataCheckFailure);
            }

            if (firstRecord) {
                headerFields = converter.getHeaderFields([record]);
                expectedSchema = converter.getSchema([record]);
            } else if (builtOptions.checkSchemaDifferences) {
                const schema = converter.getSchema([record]);

                if (expectedSchema && computeSchemaDifferences(expectedSchema, schema).length > 0) {
                    throw new Error(errors.json2csv.notSameSchema);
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

export function csv2json(data: string, options?: Csv2JsonOptions): object[] {
    const builtOptions = buildC2JOptions(options ?? {});

    // Validate the parameters before calling the converter's convert function
    validate(data, isString, errors.csv2json);

    return Csv2Json(builtOptions).convert(data);
}
