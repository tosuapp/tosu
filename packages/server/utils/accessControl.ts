import { config } from '@tosu/common';
import http from 'http';

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);
const UNSPECIFIED_BIND_HOSTS = new Set(['0.0.0.0', '::']);
const OPAQUE_ORIGINS = new Set(['null', 'file://']);
const SAFE_METHODS = new Set(['GET', 'HEAD']);
const ALLOWED_NO_ORIGIN_FETCH_SITES = new Set(['same-origin', 'none']);
const DEFAULT_BASE_ORIGIN = 'http://localhost';

const INGAME_COMMANDS_PATH = '/websocket/commands';
const PRIVILEGED_PATH_PREFIXES = ['/api/counters/'];
const PRIVILEGED_EXACT_PATHS = new Set([
    '/api/counters',
    '/api/settingssave',
    '/api/runupdates',
    INGAME_COMMANDS_PATH
]);

function normalizeHost(value: string): string {
    let host = value.toLowerCase().trim();
    if (host.startsWith('[') && host.endsWith(']')) {
        host = host.slice(1, -1);
    }
    if (host.startsWith('::ffff:')) {
        host = host.slice(7);
    }
    return host;
}

function getAllowedPatterns(): string[] {
    const patterns = config.allowedIPs
        .split(',')
        .map(normalizeHost)
        .filter(Boolean);

    const serverIP = normalizeHost(config.serverIP || '');
    if (serverIP && !UNSPECIFIED_BIND_HOSTS.has(serverIP)) {
        patterns.push(serverIP);
    }

    const allowsLoopback =
        patterns.includes('127.0.0.1') || patterns.includes('localhost');
    if (allowsLoopback && !patterns.includes('::1')) {
        patterns.push('::1');
    }

    return patterns;
}

function isValidIpv4Octet(part: string): boolean {
    return /^\d{1,3}$/.test(part) && Number(part) <= 255;
}

function matchesWildcardIpv4(pattern: string, hostname: string): boolean {
    const patternParts = pattern.split('.');
    const hostnameParts = hostname.split('.');

    if (patternParts.length !== 4 || hostnameParts.length !== 4) {
        return false;
    }

    return hostnameParts.every((part, index) => {
        if (!isValidIpv4Octet(part)) {
            return false;
        }
        return patternParts[index] === '*' || patternParts[index] === part;
    });
}

function isAllowedHost(rawHost: string | undefined): boolean {
    if (!rawHost) return false;

    const hostname = normalizeHost(rawHost);
    if (!hostname) return false;

    const allowedIPs = getAllowedPatterns();
    return allowedIPs.some((pattern) => {
        if (pattern.includes('*') && pattern.includes('.')) {
            return matchesWildcardIpv4(pattern, hostname);
        }
        return pattern === hostname;
    });
}

function parseHttpUrl(value: string): URL | null {
    const parsed = URL.parse(value);
    if (!parsed || !ALLOWED_PROTOCOLS.has(parsed.protocol)) {
        return null;
    }
    return parsed;
}

function isAllowedUrl(url: string | undefined): boolean {
    if (!url) return false;
    const parsed = parseHttpUrl(url);
    if (!parsed) return false;
    return isAllowedHost(parsed.hostname);
}

function parseHostHeader(host: string): URL | null {
    const trimmed = host.trim();
    if (!trimmed || /[\s/@\\#?]/.test(trimmed)) return null;

    const parsed = URL.parse(`http://${trimmed}`);
    if (!parsed) return null;

    if (
        parsed.username !== '' ||
        parsed.password !== '' ||
        parsed.pathname !== '/' ||
        parsed.search !== '' ||
        parsed.hash !== ''
    ) {
        return null;
    }

    return parsed;
}

function isSameHost(urlValue: string, hostUrl: URL | null): boolean {
    if (!hostUrl) return false;
    const parsed = parseHttpUrl(urlValue);
    if (!parsed) return false;
    return parsed.host.toLowerCase() === hostUrl.host.toLowerCase();
}

function getRequestPathname(
    rawUrl: string | undefined,
    hostUrl: URL | null
): string | null {
    const urlStr = rawUrl || '/';
    if (!urlStr.startsWith('/')) return null;

    const base = hostUrl?.origin ?? DEFAULT_BASE_ORIGIN;
    const parsed = URL.parse(`${base}${urlStr}`);
    if (!parsed) return null;

    return parsed.pathname;
}

function isPrivilegedPath(pathname: string): boolean {
    const lower = pathname.toLowerCase();
    if (PRIVILEGED_EXACT_PATHS.has(lower)) {
        return true;
    }
    return PRIVILEGED_PATH_PREFIXES.some((prefix) => lower.startsWith(prefix));
}

function getSecFetchSite(req: http.IncomingMessage): string | undefined {
    const header = req.headers['sec-fetch-site'];
    if (typeof header !== 'string') {
        return undefined;
    }
    return header.toLowerCase().trim();
}

function isIngameOverlayCommandsRequest(
    pathname: string,
    origin: string | undefined,
    referer: string | undefined,
    hostUrl: URL | null
): boolean {
    if (pathname.toLowerCase() !== INGAME_COMMANDS_PATH) {
        return false;
    }
    if (!referer || !isSameHost(referer, hostUrl)) {
        return false;
    }
    if (origin === undefined || OPAQUE_ORIGINS.has(origin)) {
        return true;
    }
    return isSameHost(origin, hostUrl);
}

function isPrivilegedRequestAllowed({
    pathname,
    isSafeMethod,
    origin,
    referer,
    secFetchSite,
    hostUrl
}: {
    pathname: string;
    isSafeMethod: boolean;
    origin: string | undefined;
    referer: string | undefined;
    secFetchSite: string | undefined;
    hostUrl: URL | null;
}): boolean {
    if (!hostUrl) {
        return false;
    }

    if (secFetchSite && secFetchSite !== 'same-origin') {
        if (
            !isIngameOverlayCommandsRequest(pathname, origin, referer, hostUrl)
        ) {
            return false;
        }
    }

    const hasConcreteOrigin =
        origin !== undefined && !OPAQUE_ORIGINS.has(origin);
    if (hasConcreteOrigin) {
        if (!isSameHost(origin, hostUrl)) {
            return false;
        }
        if (referer !== undefined && !isSameHost(referer, hostUrl)) {
            return false;
        }
        return true;
    }

    if (referer !== undefined) {
        return isSameHost(referer, hostUrl);
    }

    return secFetchSite === 'same-origin' && isSafeMethod;
}

export function isRequestAllowed(req: http.IncomingMessage): boolean {
    const remoteAddress = req.socket?.remoteAddress;
    if (remoteAddress && !isAllowedHost(remoteAddress)) {
        return false;
    }

    const hostHeader = req.headers.host;
    let hostUrl: URL | null = null;
    if (hostHeader !== undefined) {
        hostUrl = parseHostHeader(hostHeader);
        if (!hostUrl || !isAllowedHost(hostUrl.hostname)) {
            return false;
        }
    }

    const pathname = getRequestPathname(req.url, hostUrl);
    if (pathname === null) {
        return false;
    }

    const method = (req.method || 'GET').toUpperCase();
    const isSafeMethod = SAFE_METHODS.has(method);
    const isOptions = method === 'OPTIONS';
    const privileged =
        isPrivilegedPath(pathname) || (!isSafeMethod && !isOptions);

    const origin = req.headers.origin;
    const referer = req.headers.referer;
    const secFetchSite = getSecFetchSite(req);

    if (referer !== undefined && !isAllowedUrl(referer)) {
        return false;
    }

    const isOpaqueOrigin = origin !== undefined && OPAQUE_ORIGINS.has(origin);
    if (origin !== undefined) {
        if (isOpaqueOrigin) {
            // Preserve compat for shipped Electron ingame-overlay (file:// origin + localhost Referer)
            if (!isAllowedUrl(referer)) {
                return false;
            }
        } else if (!isAllowedUrl(origin)) {
            return false;
        }
    }

    if (isOptions) {
        if (origin === undefined || isOpaqueOrigin) {
            return false;
        }
        if (privileged) {
            return isSameHost(origin, hostUrl);
        }
        return true;
    }

    if (privileged) {
        return isPrivilegedRequestAllowed({
            pathname,
            isSafeMethod,
            origin,
            referer,
            secFetchSite,
            hostUrl
        });
    }

    if (origin !== undefined || referer !== undefined) {
        return true;
    }

    if (
        secFetchSite !== undefined &&
        !ALLOWED_NO_ORIGIN_FETCH_SITES.has(secFetchSite)
    ) {
        return false;
    }

    return true;
}
