'use strict';

import { evaluatePath } from 'doc-path';
import type { Json2CsvOptions, Csv2JsonOptions } from './types';
import { errors } from './constants';
import { Json2Csv } from './json2csv';
import { Csv2Json } from './csv2json';
import { buildJ2COptions, buildC2JOptions, validate, isObject, isString } from './utils';

export type { Json2CsvOptions, Csv2JsonOptions } from './types';

function isDocument(value: unknown): value is object {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function json2csv(data: object[] | object, options?: Json2CsvOptions): string {
    const builtOptions = buildJ2COptions(options ?? {});

    // Validate the parameters before calling the converter's convert function
    validate(data, isObject, errors.json2csv);

    if (builtOptions.select !== undefined) {
        if (Array.isArray(data) || !isDocument(data)) {
            throw new Error(errors.json2csv.selectDataFailure);
        }

        const selectedData = evaluatePath(data, builtOptions.select);

        if (Array.isArray(selectedData)) {
            if (!selectedData.every(isDocument)) {
                throw new Error(errors.json2csv.selectDataFailure);
            }
            data = selectedData;
        } else if (isDocument(selectedData)) {
            data = [selectedData];
        } else {
            throw new Error(errors.json2csv.selectDataFailure);
        }
    }

    return Json2Csv(builtOptions).convert(data);
}

export function csv2json(data: string, options?: Csv2JsonOptions): object[] {
    const builtOptions = buildC2JOptions(options ?? {});

    // Validate the parameters before calling the converter's convert function
    validate(data, isString, errors.csv2json);

    return Csv2Json(builtOptions).convert(data);
}
