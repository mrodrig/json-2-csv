'use strict';

import { setPath } from 'doc-path';
import { excelBOM } from './constants';
import type { Csv2JsonParams, FullCsv2JsonOptions, HeaderField } from './types';
import * as utils from './utils';

export const Csv2Json = function (options: FullCsv2JsonOptions) {
    const escapedWrapDelimiterRegex = new RegExp(utils.escapeRegExp(options.delimiter.wrap + options.delimiter.wrap), 'g'),
        unescapedWrapDelimiter = () => options.delimiter.wrap,
        excelBOMRegex = new RegExp('^' + excelBOM),
        valueParserFn = options.parseValue && typeof options.parseValue === 'function' ? options.parseValue : JSON.parse,
        customValueParser = Boolean(options.parseValue) && typeof options.parseValue === 'function';

    /**
     * Trims the header key, if specified by the user via the provided options
     */
    function processHeaderKey(headerKey: string) {
        // Names given in the headerFields option are not csv, so they have no wrap delimiters to remove
        if (!options.headerFields && removeWrapDelimitersFromValue(headerKey) !== headerKey) {
            headerKey = decodeWrappedField(headerKey);
        }
        if (options.trimHeaderFields) {
            // In literal mode, dots are part of the key rather than path separators,
            //   so trimming each component would merge distinct headers into one key
            if (options.expandNestedPaths === false) {
                return headerKey.trim();
            }
            return utils.trimKeyPath(headerKey);
        }
        return headerKey;
    }

    /**
     * Generate the JSON heading from the CSV
     */
    function retrieveHeading(lines: string[][]): Csv2JsonParams {
        let headerFields: HeaderField[] = [];

        if (options.headerFields) {
            headerFields = options.headerFields.map((headerField, index): HeaderField => ({
                value: processHeaderKey(headerField),
                index
            }));
        } else {
            // Generate and return the heading keys
            const headerRow = lines[0];
            if (!headerRow) {
                return { lines, headerFields: [], recordLines: [] };
            }
            headerFields = headerRow.map((headerKey, index) => ({
                value: processHeaderKey(headerKey),
                index
            }));
        }

        // If the user provided keys, filter the header fields to just the user provided keys so we also have the key index
        if (options.keys) {
            const keys = options.keys; // TypeScript type checking work around to get it to recognize the option is not undefined
            headerFields = headerFields.filter((headerKey) => keys.includes(headerKey.value));
        }

        return {
            lines,
            headerFields,
            recordLines: [] as string[][],
        };
    }

    /**
     * Removes the Excel BOM value, if specified by the options object
     */
    function stripExcelBOM(csv: string) {
        if (options.excelBOM) {
            return csv.replace(excelBOMRegex, '');
        }
        return csv;
    }

    /**
     * Helper function that splits a line so that we can handle wrapped fields
     */
    function splitLines(csv: string) {
        // Parse out the line...
        const lines = [],
            lastCharacterIndex = csv.length - 1,
            eolDelimiterLength = options.delimiter.eol.length,
            fieldDelimiterLength = options.delimiter.field.length,
            canSplitFields = utils.canSplitFields(options.delimiter),
            stateVariables = {
                insideWrapDelimiter: false,
                parsingValue: true,
                justParsedDoubleQuote: false,
                startIndex: 0,
                eolEnd: -1
            };

        let splitLine = [],
            character,
            charBefore,
            charAfter,
            nextNChar,
            index = 0;

        /**
         * Returns the position of the first wrap delimiter at or after `from` that is not part of an
         *   escaped pair, or -1 when there is none.
         *
         * The wrap it finds may belong to a later record: the width check is what rejects that
         *   reading. It stops at the end of the csv when no wrap follows.
         */
        let headerWidth = options.headerFields ? options.headerFields.length : -1,
            physicalWidth = -1;

        // Whether the last recordWidthAfter call stopped at the end of the csv rather than at an eol.
        //   It is read only directly after a recordWidthAfter call in the same block, and the header
        //   path returns before that read, so it cannot hold a stale answer.
        let recordEndsAtEof = false;

        /**
         * Returns true when a field delimiter, which may have more than one character, starts at `position`.
         */
        function isFieldDelimiterAt(position: number): boolean {
            return canSplitFields && csv.startsWith(options.delimiter.field, position);
        }

        function firstUnescapedWrapFrom(from: number): number {
            let position = Math.max(from, 0);

            while (position < csv.length) {
                if (csv[position] !== options.delimiter.wrap) {
                    position += 1;
                    continue;
                }
                if (csv[position + 1] === options.delimiter.wrap) {
                    position += 2;
                    continue;
                }
                return position;
            }

            return -1;
        }

        /**
         * Returns true when the wrap at `position` closes a field, that is when it is followed by the
         *   field delimiter, the eol delimiter, or the end of the csv.
         */
        function closesField(position: number): boolean {
            return position === lastCharacterIndex ||
                isFieldDelimiterAt(position + 1) ||
                utils.getNCharacters(csv, position + 1, eolDelimiterLength) === options.delimiter.eol;
        }

        /**
         * Returns true when the eol delimiter that opens this field is followed by a wrap that closes
         *   the field. The eol characters are field content, so the search starts after them. A wrap
         *   that does not close a field means the opening wrap was a literal character, not a quoted
         *   field: a field's content never holds an unescaped wrap, and reading one as content is how
         *   a stray quote used to swallow the records that follow it.
         */
        function hasClosingWrapDelimiter(from: number): boolean {
            const eolEnd = from + eolDelimiterLength;
            let position = firstUnescapedWrapFrom(from);

            // The search starts with the eol characters because an eol that contains the wrap can put
            //   a wrap straight after the opening one, and the pair it forms with the next character is
            //   field content rather than a closing wrap (see #316). A wrap inside the eol cannot close
            //   a field whose content starts with it, so the search continues past it.
            while (position !== -1 && position < eolEnd) {
                position = firstUnescapedWrapFrom(position + 1);
            }

            if (position === -1 || !closesField(position)) {
                return false;
            }

            // On the header line there is no width yet to check against, and no earlier record the
            //   reading could merge into, so the reading is allowed when the closing wrap ends the
            //   field: the delimiter or the eol follows it.
            // On the header line there is no width yet to check the record against, and no earlier
            //   record to merge into, so the closing wrap only has to end the field. The rest of the
            //   record has to be well formed as well: a quoted value with text after its closing wrap
            //   leaves a stray wrap behind, and reading that as the header loses the records that
            //   follow it. If it still comes back with no records, convert reads the file again with
            //   this reading refused.
            if (headerWidth < 0) {
                if (refuseHeaderReading) {
                    return false;
                }

                return (isFieldDelimiterAt(position + 1) ||
                    utils.getNCharacters(csv, position + 1, eolDelimiterLength) === options.delimiter.eol) &&
                    recordWidthAfter(position) !== -1;
            }

            // A single column file has a width of one, so a stray quote at the start of a record and a
            //   value that begins with the eol delimiter are the same bytes, and the field count cannot
            //   tell them apart. The merge stands there: no rule separates them, and refusing the
            //   reading would break the round trip the branch exists for.
            // A record may carry more fields than the header, which the parser already drops, so the
            //   quoted reading only needs to reach the header's width, not match it exactly. A record
            //   that cannot reach it is missing fields, and the opening wrap is a literal character.
            const width = recordWidthAfter(position);

            // A record that ends with the file has no eol to count fields up to, and the record parsing
            //   pads a short row, so such a record only has to be well formed (see #316).
            if (recordEndsAtEof) {
                return true;
            }

            return headerWidth > 0 && width >= headerWidth;
        }

        /**
         * Returns the number of fields the record has when the field that closes at `closingPosition`
         *   is its first one, or -1 when the rest of that record is not well formed.
         *
         * A well formed remainder is what tells a quoted field apart from a stray wrap: if the fields
         *   after the closing wrap hold an unescaped wrap, or a quoted field never closes, then no
         *   record was ever encoded that way, and the wrap that opened this field was a literal
         *   character. The count stops at the first eol outside a wrap, so it never reads past the
         *   record.
         */
        function recordWidthAfter(closingPosition: number): number {
            let width = 1,
                atFieldStart = true,
                position = closingPosition + 1;

            recordEndsAtEof = false;

            while (position < csv.length) {
                const character = csv[position];

                if (utils.getNCharacters(csv, position, eolDelimiterLength) === options.delimiter.eol) {
                    break;
                }
                if (isFieldDelimiterAt(position)) {
                    width += 1;
                    atFieldStart = true;
                    position += fieldDelimiterLength;
                    continue;
                }
                if (atFieldStart && character === options.delimiter.wrap) {
                    // A quoted field runs to the next wrap that is not part of an escaped pair.
                    position += 1;
                    let closed = false;

                    while (position < csv.length) {
                        if (csv[position] !== options.delimiter.wrap) {
                            position += 1;
                            continue;
                        }
                        if (csv[position + 1] === options.delimiter.wrap) {
                            position += 2;
                            continue;
                        }
                        position += 1;
                        closed = true;
                        break;
                    }

                    if (!closed) {
                        return -1;
                    }
                    // A quoted field is followed by the field delimiter or the eol, never by more text.
                    if (position < csv.length &&
                        !isFieldDelimiterAt(position) &&
                        utils.getNCharacters(csv, position, eolDelimiterLength) !== options.delimiter.eol) {
                        return -1;
                    }
                    atFieldStart = false;
                    continue;
                }
                if (character === options.delimiter.wrap) {
                    // A wrap in the middle of an unquoted field is a literal character, the same as it
                    //   is when the record is parsed, so it does not make the record malformed (see
                    //   #316). Without a header width to check the reading against, the header line
                    //   keeps the stricter rule.
                    if (headerWidth < 0) {
                        return -1;
                    }
                    position += 1;
                    continue;
                }
                atFieldStart = false;
                position += 1;
            }

            recordEndsAtEof = position >= csv.length;

            return width;
        }

        // Loop through each character in the line to identify where to split the values
        while (index < csv.length) {
            // Current character
            character = csv[index];
            // Previous character
            charBefore = index ? csv[index - 1] : '';
            // Next character
            charAfter = index < lastCharacterIndex ? csv[index + 1] : '';
            // Next n characters, including the current character, where n = length(EOL delimiter)
            // This allows for the checking of an EOL delimiter when if it is more than a single character (eg. '\r\n')
            nextNChar = utils.getNCharacters(csv, index, eolDelimiterLength);
            // A field delimiter inside a wrapped value is content, even when the wrap is never closed and the
            //   delimiter ends the csv
            const isFieldDelimiter = !stateVariables.insideWrapDelimiter && isFieldDelimiterAt(index),
                // Number of characters the loop moves past, all of a field delimiter or a single character
                tokenLength = isFieldDelimiter ? fieldDelimiterLength : 1,
                isLastToken = index + tokenLength === csv.length,
                // The characters before this one only count as a field delimiter when none of them belong
                //   to the delimiter that was read before the current value (eg. "||" + "|")
                followsFieldDelimiter = index >= fieldDelimiterLength &&
                    (index === stateVariables.startIndex || index - fieldDelimiterLength >= stateVariables.startIndex) &&
                    isFieldDelimiterAt(index - fieldDelimiterLength);
            // A physical newline still separates the header when the configured EOL starts with a wrap
            //   and the next record begins with that EOL.
            const isHeaderLineBreak = headerWidth < 0 &&
                !stateVariables.insideWrapDelimiter &&
                character === '\n' &&
                options.delimiter.eol.startsWith(options.delimiter.wrap) &&
                utils.getNCharacters(csv, index + 1, eolDelimiterLength) === options.delimiter.eol;
            const isOpeningWrapWithEol = index === stateVariables.startIndex &&
                // Later fields have a dedicated opening-wrap path below, so only the first field
                //   needs the record-width lookup that distinguishes a quoted EOL prefix from a record break.
                splitLine.length === 0 &&
                character === options.delimiter.wrap &&
                charBefore !== options.delimiter.wrap &&
                !stateVariables.insideWrapDelimiter &&
                utils.getNCharacters(csv, index + 1, eolDelimiterLength) === options.delimiter.eol &&
                hasClosingWrapDelimiter(index + 1);

            if (nextNChar === options.delimiter.eol && !stateVariables.insideWrapDelimiter &&
                !isOpeningWrapWithEol &&
                splitLine.length === 0 && stateVariables.startIndex === index &&
                physicalWidth !== 1) {
                // Skip empty lines (zero characters between EOL delimiters) anywhere in the CSV.
                stateVariables.startIndex = index + eolDelimiterLength;
                stateVariables.parsingValue = true;
                stateVariables.insideWrapDelimiter = false;
                index += eolDelimiterLength;
                stateVariables.justParsedDoubleQuote = false;
                continue;
            }

            if ((nextNChar === options.delimiter.eol && !stateVariables.insideWrapDelimiter ||
                isLastToken) && followsFieldDelimiter) {
                // If we reached an EOL delimiter or the end of the csv and the previous character is a field delimiter...

                // If the start index is the current index (and since the previous character is a comma),
                //   then the value being parsed is an empty value accordingly, add an empty string
                if (nextNChar === options.delimiter.eol && stateVariables.startIndex === index) {
                    splitLine.push('');
                } else if (isFieldDelimiter) {
                    // If we reached the end of the CSV, there's no new line, and the current character is a comma
                    // then add an empty string for the current value
                    splitLine.push('');
                } else {
                    // Otherwise, there's a valid value, and the start index isn't the current index, grab the whole value
                    splitLine.push(csv.substring(stateVariables.startIndex));
                }

                // Since the last character is a comma, there's still an additional implied field value trailing the comma.
                //   Since this value is empty, we push an extra empty value
                splitLine.push('');

                // Finally, push the split line values into the lines array and clear the split line
                // The entry pushed for the implied field is not a column, so a line that ends with the
                //   field delimiter has one column fewer than the split line holds.
                if (headerWidth < 0) {
                    headerWidth = splitLine.length - 1;
                }
                if (physicalWidth < 0) {
                    physicalWidth = splitLine.length - 1;
                }
                lines.push(splitLine);
                splitLine = [];
                stateVariables.startIndex = index + eolDelimiterLength;
                stateVariables.parsingValue = true;
                stateVariables.insideWrapDelimiter = false;

                // Skip the remaining characters of a multi-character EOL delimiter.
                // The loop increment below advances past the first character; without
                // this adjustment, a character that is also a field delimiter can be
                // parsed again as part of the next record.
                if (nextNChar === options.delimiter.eol) {
                    index += eolDelimiterLength - tokenLength;
                }
            } else if (isLastToken && isFieldDelimiter) {
                // If we reach the end of the CSV and the current character is a field delimiter

                // A wrapped value was already added when its closing delimiter was parsed.
                if (stateVariables.startIndex <= index) {
                    splitLine.push(csv.substring(stateVariables.startIndex, index));
                }

                // Then add an empty string to the line since the last character being a field delimiter indicates an empty field
                splitLine.push('');
                lines.push(splitLine);
            } else if ((index === lastCharacterIndex && stateVariables.startIndex <= index) ||
                (nextNChar === options.delimiter.eol || isHeaderLineBreak) &&
                !isOpeningWrapWithEol &&
                // A match immediately after the opening wrap is field content, not a record break.
                (!stateVariables.insideWrapDelimiter ||
                    stateVariables.insideWrapDelimiter && charBefore === options.delimiter.wrap &&
                    index >= stateVariables.eolEnd && index !== stateVariables.startIndex + 1 &&
                    !stateVariables.justParsedDoubleQuote)) {
                // Otherwise if we reached the end of the line or csv (and current character is not a field delimiter)

                const toIndex = index !== lastCharacterIndex ||
                    nextNChar === options.delimiter.eol || isHeaderLineBreak ?
                    index - (isHeaderLineBreak && charBefore === '\r' ? 1 : 0) : undefined;

                // Retrieve the remaining value and add it to the split line list of values
                splitLine.push(csv.substring(stateVariables.startIndex, toIndex));

                // Finally, push the split line values into the lines array and clear the split line
                if (headerWidth < 0) {
                    headerWidth = splitLine.length;
                }
                if (physicalWidth < 0) {
                    physicalWidth = splitLine.length;
                }
                lines.push(splitLine);
                splitLine = [];
                stateVariables.startIndex = index + (isHeaderLineBreak ? 1 : eolDelimiterLength);
                stateVariables.parsingValue = true;
                stateVariables.insideWrapDelimiter = false;

                // Skip the remaining characters of a multi-character EOL delimiter.
                // The loop increment below advances past the first character; without
                // this adjustment, a character that is also a field delimiter can be
                // parsed again as part of the next record.
                if (nextNChar === options.delimiter.eol) {
                    index += eolDelimiterLength - tokenLength;
                }
            } else if (character === options.delimiter.wrap && followsFieldDelimiter &&
                !stateVariables.insideWrapDelimiter && !stateVariables.parsingValue) {
                // If we reached a wrap delimiter after a comma and we aren't inside a wrap delimiter

                stateVariables.startIndex = index;
                stateVariables.insideWrapDelimiter = true;
                stateVariables.parsingValue = true;

                // If the next character(s) are an EOL delimiter, then skip them so we don't parse what we've seen as another value
                if (utils.getNCharacters(csv, index + 1, eolDelimiterLength) === options.delimiter.eol) {
                    index += eolDelimiterLength; // The loop increment moves past the last EOL character.
                }
            } else if (isOpeningWrapWithEol) {
                // A wrapped field that starts a record may itself begin with the EOL delimiter (ie. "\n*).
                //   The EOL is field content, not the end of the record, as long as a closing wrap follows.
                //   Without a closing wrap the wrap character is a literal value and is left to the
                //   handling below. The check on the preceding character keeps an escaped wrap pair
                //   intact, so its second wrap is not read as an opening one.

                stateVariables.insideWrapDelimiter = true;
                stateVariables.parsingValue = true;
                // The eol characters are this field's content, so a wrap inside them cannot close it.
                stateVariables.eolEnd = options.delimiter.eol ===
                    options.delimiter.wrap + options.delimiter.wrap ?
                    index + countLeadingWrapDelimiters(csv.substring(index)) :
                    index + 1 + eolDelimiterLength;
            } else if (followsFieldDelimiter && character === options.delimiter.wrap &&
                !stateVariables.insideWrapDelimiter &&
                utils.getNCharacters(csv, index + 1, eolDelimiterLength) === options.delimiter.eol) {
                // We reached the start of a wrapped new field that begins with an EOL delimiter

                // Retrieve the remaining value and add it to the split line list of values
                splitLine.push(csv.substring(stateVariables.startIndex, index - fieldDelimiterLength));

                stateVariables.startIndex = index;
                stateVariables.parsingValue = true;
                stateVariables.insideWrapDelimiter = true;
                stateVariables.justParsedDoubleQuote = true;
                index += 1;
            } else if ((charBefore !== options.delimiter.wrap || stateVariables.justParsedDoubleQuote && charBefore === options.delimiter.wrap) &&
                character === options.delimiter.wrap && index >= stateVariables.eolEnd &&
                (!stateVariables.insideWrapDelimiter || charAfter !== options.delimiter.wrap) &&
                utils.getNCharacters(csv, index + 1, eolDelimiterLength) === options.delimiter.eol) {
                // If we reach a wrap which is not preceded by a wrap delim and the next character is an EOL delim (ie. *"\n)

                stateVariables.insideWrapDelimiter = false;
                stateVariables.parsingValue = false;
                stateVariables.eolEnd = -1;
                // Next iteration will substring, add the value to the line, and push the line onto the array of lines
            } else if (character === options.delimiter.wrap && index === stateVariables.startIndex) {
                // An opening wrap may itself be followed by a field delimiter.

                stateVariables.insideWrapDelimiter = true;
                stateVariables.parsingValue = true;
            } else if (character === options.delimiter.wrap && isFieldDelimiterAt(index + 1) && stateVariables.insideWrapDelimiter &&
                index >= stateVariables.eolEnd) {
                // If we reached a wrap delimiter with a field delimiter after it (ie. *",)

                splitLine.push(csv.substring(stateVariables.startIndex, index + 1));
                stateVariables.startIndex = index + 1 + fieldDelimiterLength; // next value starts after the field delimiter
                stateVariables.insideWrapDelimiter = false;
                stateVariables.parsingValue = false;
                stateVariables.eolEnd = -1;
            } else if (character === options.delimiter.wrap && followsFieldDelimiter &&
                !stateVariables.insideWrapDelimiter && stateVariables.parsingValue) {
                // If we reached a wrap delimiter with a field delimiter after it (ie. ,"*)

                splitLine.push(csv.substring(stateVariables.startIndex, index - fieldDelimiterLength));
                stateVariables.insideWrapDelimiter = true;
                stateVariables.parsingValue = true;
                stateVariables.startIndex = index;
            } else if (character === options.delimiter.wrap && charAfter === options.delimiter.wrap && index !== stateVariables.startIndex) {
                // If we run into an escaped quote (ie. "") skip past the second quote
                // A pair that ends the csv is skipped by one instead of two when a record is in
                //   progress: a wrap is open, a field is already on the line, or characters are already
                //   in the current field. Stepping past the last character would leave the loop with
                //   nothing to push the line it holds, and json2csv never ends its output with an eol,
                //   so a record can end exactly this way (see #316). Otherwise the skip of two stands,
                //   and the line the pair leaves behind keeps the reading it has today.
                index += index + 1 === lastCharacterIndex &&
                    (stateVariables.insideWrapDelimiter || splitLine.length > 0 ||
                        index > stateVariables.startIndex) ? 1 : 2;
                // The flag describes the character that follows the skipped pair, and the loop tail that
                //   would clear it does not run on this path.
                stateVariables.justParsedDoubleQuote = true;
                continue;
            } else if (isFieldDelimiter && charBefore === options.delimiter.wrap &&
                options.delimiter.eol.endsWith(options.delimiter.wrap) &&
                csv.substring(index - eolDelimiterLength, index) === options.delimiter.eol &&
                csv[index + fieldDelimiterLength] !== options.delimiter.wrap && !stateVariables.insideWrapDelimiter && stateVariables.parsingValue) {
                splitLine.push('');
                stateVariables.startIndex = index + fieldDelimiterLength;
            } else if (isFieldDelimiter && charBefore !== options.delimiter.wrap &&
                csv[index + fieldDelimiterLength] !== options.delimiter.wrap && !stateVariables.insideWrapDelimiter &&
                stateVariables.parsingValue) {
                // If we reached a field delimiter and are not inside the wrap delimiters (ie. *,*)

                splitLine.push(csv.substring(stateVariables.startIndex, index));
                stateVariables.startIndex = index + fieldDelimiterLength;
            } else if (isFieldDelimiter && charBefore === options.delimiter.wrap &&
                csv[index + fieldDelimiterLength] !== options.delimiter.wrap && !stateVariables.insideWrapDelimiter &&
                stateVariables.parsingValue) {
                // A wrap in the middle of an unquoted field is a literal character, so a field delimiter
                //   after it still splits the field (see #316).
                splitLine.push(csv.substring(stateVariables.startIndex, index));
                stateVariables.startIndex = index + fieldDelimiterLength;
            } else if (isFieldDelimiter && charBefore === options.delimiter.wrap &&
                csv[index + fieldDelimiterLength] !== options.delimiter.wrap && !stateVariables.parsingValue) {
                // If we reached a field delimiter, the previous character was a wrap delimiter, and the
                //   next character is not a wrap delimiter (ie. ",*)

                stateVariables.insideWrapDelimiter = false;
                stateVariables.parsingValue = true;
                stateVariables.startIndex = index + fieldDelimiterLength;
            }
            // Otherwise move past the current character or field delimiter
            index += tokenLength;
            // Reset the double quote state variable
            stateVariables.justParsedDoubleQuote = false;
        }

        // Content the loop never turned into a line. It is either the rest of the line the splitter was
        //   in, which ends at the field boundary the file ends at, or it carries a line break, and then
        //   the line it stopped in was not the last one: a header reading that swallowed records leaves
        //   whole records behind.
        const leftover = csv.substring(stateVariables.startIndex);

        leftoverAfterSplit = leftover.length > 0 &&
            (leftover.indexOf(options.delimiter.eol) !== -1 ||
                !leftover.endsWith(options.delimiter.field));

        return lines;
    }

    /**
     * Retrieves the record lines from the split CSV lines and sets it on the params object
     */
    function retrieveRecordLines(params: Csv2JsonParams) {
        if (options.headerFields) { // This option is passed for instances where the CSV has no header line
            params.recordLines = params.lines;
        } else { // All lines except for the header line
            params.recordLines = params.lines.splice(1);
        }

        return params;
    }

    /**
     * Retrieves the value for the record from the line at the provided key.
     */
    function retrieveRecordValueFromLine(headerField: HeaderField, line: string[], wrapped: boolean[]) {
        // If there is a value at the key's index, use it; otherwise, null
        const value = line[headerField.index];

        // Perform any necessary value conversions on the record value
        return processRecordValue(value, wrapped[headerField.index]);
    }

    /**
     * Processes the record's value by parsing the data to ensure the CSV is
     * converted to the JSON that created it.
     */
    function processRecordValue(fieldValue: string, wasWrapped: boolean) {
        // If the value is an array representation, convert it
        const parseResult = parseValue(fieldValue, wasWrapped);
        const parsedJson = parseResult.value;
        // If parsedJson is anything aside from an error, then we want to use the parsed value
        // This allows us to interpret values like 'null' --> null, 'false' --> false
        if (!parseResult.error &&
            (customValueParser || (!utils.isInvalid(parsedJson) && !utils.isInexactInteger(fieldValue, parsedJson)))) {
            return parsedJson;
        } else if (fieldValue === 'undefined') {
            return undefined;
        }

        return fieldValue;
    }

    /**
     * Trims the record value, if specified by the user via the options object
     */
    function trimRecordValue(fieldValue: string) {
        if (options.trimFieldValues && fieldValue !== null) {
            return fieldValue.trim();
        }
        return fieldValue;
    }

    /**
     * Trims the strings in an array value and in the arrays nested in it, if specified by the
     *   user via the options object. Values of any other type are kept as they are. The array is
     *   always copied, since a custom value parser may return the same one again.
     */
    function trimArrayValues(values: unknown[]): unknown[] {
        if (!options.trimFieldValues) {
            return values.slice();
        }
        return values.map((value) => {
            if (Array.isArray(value)) {
                return trimArrayValues(value);
            }
            return typeof value === 'string' ? value.trim() : value;
        });
    }

    /**
     * Create a JSON document with the given keys (designated by the CSV header)
     *   and the values (from the given line)
     * @returns {Object} created json document
     */
    function createDocument(headerFields: HeaderField[], line: string[], wrapped: boolean[]) {
        // Reduce the keys into a JSON document representing the given line
        return headerFields.reduce((document, headerField) => {
            // If there is a value at the key's index in the line, set the value; otherwise null
            const value = retrieveRecordValueFromLine(headerField, line, wrapped);

            // When expandNestedPaths is disabled, use the header field as a literal key so that
            //   '.' characters within it are not treated as nested path separators
            //   (see https://github.com/mrodrig/json-2-csv/issues/282)
            if (options.expandNestedPaths === false) {
                if (!headerField.value) {
                    // Match the setPath behavior for empty key paths - skip the field entirely
                    return document;
                }

                // Use defineProperty rather than assignment so that header values such as
                //   '__proto__' become plain own keys instead of triggering prototype mutation
                Object.defineProperty(document, headerField.value, {
                    configurable: true,
                    enumerable: true,
                    value,
                    writable: true
                });
                return document;
            }

            if (!headerField.value) {
                // Match the setPath behavior for empty key paths - skip the field entirely
                return document;
            }

            try {
                // Otherwise add the key and value to the document
                return setPath(document, headerField.value, value);
            } catch (error) {
                if (error instanceof RangeError) {
                    throw error;
                }
                // Catch any errors where key paths are null or '' and continue
                return document;
            }
        }, {});
    }

    /**
     * Removes the outermost wrap delimiters from a value, if they are present
     * Otherwise, the non-wrapped value is returned as is
     */
    function removeWrapDelimitersFromValue(fieldValue: string) {
        const firstChar = fieldValue[0],
            lastIndex = fieldValue.length - 1,
            lastChar = fieldValue[lastIndex];
        // If the field starts and ends with distinct opening and closing wrap delimiters
        if (fieldValue.length >= 2 && firstChar === options.delimiter.wrap && lastChar === options.delimiter.wrap) {
            // Handle the case where the field is just a pair of wrap delimiters
            return fieldValue.length === 2 ? '' : fieldValue.substring(1, lastIndex);
        }
        return fieldValue;
    }

    /**
     * Counts wrap delimiters at the beginning of a field.
     */
    function countLeadingWrapDelimiters(fieldValue: string) {
        let count = 0,
            position = 0;

        while (fieldValue.substring(position, position + options.delimiter.wrap.length) === options.delimiter.wrap) {
            count += 1;
            position += options.delimiter.wrap.length;
        }

        return count;
    }

    /**
     * Decodes a wrapped field, including the marker added by json2csv when the EOL is
     *   exactly two wrap delimiters and the field begins with a wrap.
     */
    function decodeWrappedField(fieldValue: string) {
        const leadingWrapCount = countLeadingWrapDelimiters(fieldValue),
            unwrapped = removeWrapDelimitersFromValue(fieldValue),
            isWrapped = utils.isStringRepresentation(fieldValue, options);
        let encodedQuoteCount = 0;

        // json2csv adds an extra escaped pair to standard quote escaping. A field with text has
        //   an odd leading-wrap count; a quote-only field has an even one.
        if (isWrapped && options.delimiter.eol === options.delimiter.wrap + options.delimiter.wrap) {
            if (leadingWrapCount >= 5 && leadingWrapCount % 2 === 1) {
                encodedQuoteCount = (leadingWrapCount - 3) / 2;
            } else if (leadingWrapCount >= 6 && leadingWrapCount % 2 === 0) {
                encodedQuoteCount = (leadingWrapCount - 4) / 2;
            }
        }

        if (encodedQuoteCount > 0) {
            const restWithLeadingWrap = unwrapped.substring(encodedQuoteCount + 2),
                leadingWrap = restWithLeadingWrap.substring(0, encodedQuoteCount),
                rest = restWithLeadingWrap.substring(encodedQuoteCount);

            return leadingWrap + unescapeWrapDelimiterInField(rest);
        }

        const startsWithEol = options.delimiter.eol === options.delimiter.wrap + options.delimiter.wrap &&
            isWrapped &&
            fieldValue.substring(1, fieldValue.length - 1).startsWith(options.delimiter.eol);

        if (startsWithEol) {
            return options.delimiter.eol +
                unescapeWrapDelimiterInField(unwrapped.substring(options.delimiter.eol.length));
        }

        return unescapeWrapDelimiterInField(unwrapped);
    }

    /**
     * Unescapes wrap delimiters by replacing duplicates with a single (eg. "" -> ")
     * This is done in order to parse RFC 4180 compliant CSV back to JSON
     */
    function unescapeWrapDelimiterInField(fieldValue: string) {
        return fieldValue.replace(escapedWrapDelimiterRegex, unescapedWrapDelimiter);
    }

    /**
     * Main helper function to convert the CSV to the JSON document array
     */
    function transformRecordLines(params: Csv2JsonParams) {
        const { skip = 0, limit } = options,
            page = params.recordLines.slice(skip, limit === undefined ? undefined : skip + limit);

        // For each line, create the document
        return page.map((line: string[]) => {
            // Decoding removes the wraps, so remember which of the fields had them
            const wrapped = line.map((fieldValue) => utils.isStringRepresentation(fieldValue, options));

            line = line.map((fieldValue: string) => {
                // Perform the necessary operations on each line
                fieldValue = decodeWrappedField(fieldValue);
                fieldValue = trimRecordValue(fieldValue);

                return fieldValue;
            });

            return createDocument(params.headerFields, line, wrapped);
        });
    }

    /**
     * Attempts to parse the provided value. If it is not parsable, then an error is returned
     */
    function parseValue(value: string, wasWrapped: boolean) {
        try {
            const isWrapLiteral = Boolean(options.delimiter.wrap) && value === options.delimiter.wrap;
            // A value that was wrapped, or that begins with the eol delimiter and then a wrap, is a quoted
            //   string that keeps its surrounding whitespace, so it is returned as it is: reading it as json
            //   would drop both.
            const trimmed = value.trim(),
                isDoubleQuoted = trimmed.length >= 2 && trimmed[0] === '"' && trimmed[trimmed.length - 1] === '"',
                isQuoted = utils.isStringRepresentation(value, options) ||
                    (wasWrapped || Boolean(options.delimiter.eol) && value.startsWith(options.delimiter.eol)) &&
                    (utils.isStringRepresentation(trimmed, options) || isDoubleQuoted);
            // A caller who supplies a parser decides what a value is, so the guards below, which keep the
            //   built-in json detection from corrupting a quoted string, do not apply to it.
            if (!customValueParser && (isWrapLiteral || isQuoted) && !utils.isDateRepresentation(value)) {
                return { value, error: false };
            }

            const parsedJson = valueParserFn(value);

            // If the parsed value is an array, then we also need to trim record values, if specified
            if (Array.isArray(parsedJson)) {
                return { value: trimArrayValues(parsedJson), error: false };
            }

            return { value: parsedJson, error: false };
        } catch (err) {
            return { value: err, error: true };
        }
    }

    /**
     * Internally exported csv2json function
     */
    let refuseHeaderReading = false,
        leftoverAfterSplit = false;

    function convert(data: string) {
        // Split the CSV into lines using the specified EOL option
        const stripped = stripExcelBOM(data);
        const split = splitLines(stripped);
        const heading = retrieveHeading(split); // Retrieve the headings from the CSV, unless the user specified the keys
        const lines = retrieveRecordLines(heading); // Retrieve the record lines from the CSV

        const records = transformRecordLines(lines); // Retrieve the JSON document array

        // A file that comes back with no records may have lost them to the header reading. Reading it
        //   again with that reading refused parses the same bytes under the rule that a header line has
        //   no width to check against: the closing wrap only has to end its field. It is a second parse
        //   of this build, not a return to any earlier behaviour. A file whose header line ends with the
        //   field delimiter leaves nothing but that delimiter, and a file with a header and nothing after
        //   it leaves nothing at all, so neither reaches the second pass.
        // The check is on the lines before skip and limit, so an empty page does not trigger it.
        if (lines.recordLines.length === 0 && leftoverAfterSplit) {
            refuseHeaderReading = true;
            try {
                const fallbackSplit = splitLines(stripped),
                    fallbackHeading = retrieveHeading(fallbackSplit),
                    fallbackLines = retrieveRecordLines(fallbackHeading);

                return transformRecordLines(fallbackLines);
            } finally {
                refuseHeaderReading = false;
            }
        }

        return records;
    }

    return {
        convert,
    };
};
