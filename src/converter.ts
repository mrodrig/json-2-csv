'use strict';

import type { Json2CsvOptions, Csv2JsonOptions } from './types';
import { errors } from './constants';
import { Json2Csv } from './json2csv';
import { Csv2Json } from './csv2json';
import { buildJ2COptions, buildC2JOptions, validate, isObject, isString } from './utils';

export type { Json2CsvOptions, Csv2JsonOptions } from './types';

export function json2csv(data: object[], options?: Json2CsvOptions): string {
    const builtOptions = buildJ2COptions(options ?? {});

    // Validate the parameters before calling the converter's convert function
    validate(data, isObject, errors.json2csv);

    return Json2Csv(builtOptions).convert(data);
}

export function csv2json(data: string, options?: Csv2JsonOptions): object[] {
    const builtOptions = buildC2JOptions(options ?? {});

    // Validate the parameters before calling the converter's convert function
    validate(data, isString, errors.csv2json);
    for (const key of ['skip', 'limit'] as const) {
        const value = builtOptions[key];
        if (value !== undefined && !(Number.isInteger(value) && value >= 0)) {
            throw new Error(`The ${key} ${errors.csv2json.invalidCount}`);
        }
    }

    return Csv2Json(builtOptions).convert(data);
}
