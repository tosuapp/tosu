import { context } from '@tosu/common';

import type { ICounter } from './counters.types';

const EXTERNAL_COUNTERS_URL = 'https://tosu.app/api.json';
const EXTERNAL_COUNTERS_TIMEOUT_MS = 10 * 1000;
const EXTERNAL_COUNTERS_CACHE_TTL_MS = 5 * 60 * 1000;
const EXTERNAL_COUNTERS_REFRESH_COOLDOWN_MS = 10 * 1000;

let cachedExternalCounters: { data: ICounter[]; fetchedAt: number } | null =
    null;

export type DownloadUrlVerification =
    | { ok: true; url: string }
    | { ok: false; statusCode: 403 | 502; error: string };

function normalizeHttpsUrl(rawUrl: string): string | null {
    const parsed = URL.parse(rawUrl);
    if (!parsed || parsed.protocol !== 'https:') {
        return null;
    }
    return parsed.href;
}

function matchOfficialDownloadUrl(
    list: ICounter[],
    requestedHref: string
): string | null {
    for (const item of list) {
        if (!item.downloadLink) continue;
        const officialHref = normalizeHttpsUrl(item.downloadLink);
        if (officialHref && officialHref === requestedHref) {
            return officialHref;
        }
    }
    return null;
}

export async function fetchExternalCounters(
    forceRefresh = false
): Promise<ICounter[]> {
    const now = Date.now();
    if (
        !forceRefresh &&
        cachedExternalCounters &&
        now - cachedExternalCounters.fetchedAt < EXTERNAL_COUNTERS_CACHE_TTL_MS
    ) {
        return cachedExternalCounters.data;
    }

    const request = await fetch(EXTERNAL_COUNTERS_URL, {
        headers: {
            'User-Agent': `tosu/${context.currentVersion} (https://tosu.app; i@kotrik.ru)`
        },
        signal: AbortSignal.timeout(EXTERNAL_COUNTERS_TIMEOUT_MS)
    });
    if (!request.ok) {
        throw new Error(
            `Failed to fetch external counters (${request.status})`
        );
    }

    const json = (await request.json()) as ICounter[];
    if (!Array.isArray(json)) {
        throw new Error('Invalid external counters payload');
    }

    cachedExternalCounters = { data: json, fetchedAt: now };
    return json;
}

export async function findOfficialCounterDownloadUrl(
    rawUrl: string
): Promise<string | null> {
    const requestedHref = normalizeHttpsUrl(rawUrl);
    if (!requestedHref) return null;

    const list = await fetchExternalCounters(false);
    const match = matchOfficialDownloadUrl(list, requestedHref);
    if (match) return match;

    if (
        cachedExternalCounters &&
        Date.now() - cachedExternalCounters.fetchedAt >
            EXTERNAL_COUNTERS_REFRESH_COOLDOWN_MS
    ) {
        const fresh = await fetchExternalCounters(true);
        return matchOfficialDownloadUrl(fresh, requestedHref);
    }

    return null;
}

export async function verifyOfficialCounterDownloadUrl(
    rawUrl: string
): Promise<DownloadUrlVerification> {
    try {
        const verifiedUrl = await findOfficialCounterDownloadUrl(rawUrl);
        if (!verifiedUrl) {
            return {
                ok: false,
                statusCode: 403,
                error: 'Download URL is not in the official counters list'
            };
        }
        return { ok: true, url: verifiedUrl };
    } catch {
        return {
            ok: false,
            statusCode: 502,
            error: 'Failed to verify counter download URL'
        };
    }
}
