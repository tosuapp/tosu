import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { argumentsParser } from './arguments.ts';
import { JsonSafeParse } from './json.ts';
import {
    formatMilliseconds,
    isAllowedValue,
    isRealBoolean,
    isRealNumber,
    setNestedValue,
    textMD5
} from './manipulation.ts';

describe('argumentsParser', () => {
    it('parses flags, numbers, booleans, and strings from a string', () => {
        assert.deepEqual(
            argumentsParser('--port=24050 --debug=true --host localhost'),
            {
                port: 24050,
                debug: true,
                host: 'localhost'
            }
        );
    });

    it('parses flags from argv array and ignores positional args', () => {
        assert.deepEqual(
            argumentsParser(['ignored', '--enabled=false', '-ratio=1.5']),
            {
                enabled: false,
                ratio: 1.5
            }
        );
    });
});

describe('JsonSafeParse', () => {
    it('parses valid JSON strings', () => {
        assert.deepEqual(
            JsonSafeParse({
                isFile: false,
                payload: '{"ok":true}',
                defaultValue: null
            }),
            { ok: true }
        );
    });

    it('returns defaultValue on invalid JSON or missing file', () => {
        assert.deepEqual(
            JsonSafeParse({
                isFile: false,
                payload: '{bad',
                defaultValue: { fallback: true }
            }),
            { fallback: true }
        );
        assert.equal(
            JsonSafeParse({
                isFile: true,
                payload: '__nonexistent_tosu_test_file__.json',
                defaultValue: null
            }),
            null
        );
    });
});

describe('manipulation utils', () => {
    it('formats milliseconds as HH:MM:SS.ms', () => {
        assert.equal(formatMilliseconds(0), '00:00:00.0');
        assert.equal(formatMilliseconds(3661234), '01:01:01.234');
    });

    it('computes MD5 hashes', () => {
        assert.equal(textMD5('abc'), '900150983cd24fb0d6963f7d28e17f72');
    });

    it('validates real numbers and booleans', () => {
        assert.equal(isRealNumber(42), true);
        assert.equal(isRealNumber('3.14'), true);
        assert.equal(isRealNumber(NaN), false);
        assert.equal(isRealNumber(Infinity), false);
        assert.equal(isRealNumber('   '), false);
        assert.equal(isRealBoolean(true), true);
        assert.equal(isRealBoolean(false), true);
        assert.equal(isRealBoolean('true'), false);
    });

    it('validates allowed config value types', () => {
        assert.equal(isAllowedValue('int', 10), true);
        assert.equal(isAllowedValue('int', 'nope'), false);
        assert.equal(isAllowedValue('bool', false), true);
        assert.equal(isAllowedValue('bool', 'false'), false);
        assert.equal(isAllowedValue('string', 'abc'), true);
        assert.equal(isAllowedValue('string', 123), false);
    });

    it('sets nested values and ignores unchanged or object targets', () => {
        const obj = { a: { b: 1 }, c: { d: 2 } };
        assert.equal(setNestedValue(obj, 'a.b', 2), true);
        assert.equal(obj.a.b, 2);
        assert.equal(setNestedValue(obj, 'a.b', 2), false);
        assert.equal(setNestedValue(obj, 'c', 5), false);
    });
});
