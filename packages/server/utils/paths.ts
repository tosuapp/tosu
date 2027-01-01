import fs from 'fs';
import path from 'path';

const DRIVE_RELATIVE_REGEX = /^[a-zA-Z]:/;
const SINGLE_SEGMENT_FORBIDDEN = new Set(['.', '..']);

export interface OpenFolderCommand {
    command: string;
    args: string[];
}

export function decodeRouteParam(value: string): string | null {
    try {
        return decodeURIComponent(value);
    } catch {
        return null;
    }
}

export function safeCall<T>(func: (value: T) => T, value: T): T {
    try {
        return func(value);
    } catch {
        return value;
    }
}

function isWithinDir(
    base: string,
    target: string,
    allowBase: boolean
): boolean {
    const rel = path.relative(base, target);
    if (rel === '') {
        return allowBase;
    }
    return (
        rel !== '..' &&
        !rel.startsWith(`..${path.sep}`) &&
        !rel.startsWith('../') &&
        !path.isAbsolute(rel)
    );
}

function findNearestExistingPath(target: string): string | null {
    let probe = target;
    while (!fs.existsSync(probe)) {
        const parent = path.dirname(probe);
        if (parent === probe) {
            return null;
        }
        probe = parent;
    }
    return probe;
}

function hasUnsafeTargetPrefix(target: string): boolean {
    return (
        path.isAbsolute(target) ||
        target.startsWith('/') ||
        target.startsWith('\\') ||
        DRIVE_RELATIVE_REGEX.test(target)
    );
}

function isRealpathConfined(
    resolvedBase: string,
    resolvedTarget: string,
    allowBase: boolean
): boolean {
    if (!fs.existsSync(resolvedBase)) {
        return true;
    }

    const probe = findNearestExistingPath(resolvedTarget);
    if (!probe) {
        return true;
    }

    try {
        const realBase = fs.realpathSync(resolvedBase);
        const realProbe = fs.realpathSync(probe);
        const allowBaseForProbe = allowBase || probe !== resolvedTarget;
        return isWithinDir(realBase, realProbe, allowBaseForProbe);
    } catch {
        return false;
    }
}

export function resolvePathInside(
    baseDir: string,
    target: string,
    options: { allowBase?: boolean; singleSegment?: boolean } = {}
): string | null {
    const allowBase = Boolean(options.allowBase);
    const resolvedBase = path.resolve(baseDir);

    if (target === '') {
        if (allowBase) {
            return resolvedBase;
        }
        return null;
    }

    if (target.includes('\0')) {
        return null;
    }

    if (options.singleSegment) {
        if (
            target.includes('/') ||
            target.includes('\\') ||
            SINGLE_SEGMENT_FORBIDDEN.has(target)
        ) {
            return null;
        }
    }

    if (hasUnsafeTargetPrefix(target)) {
        return null;
    }

    const resolvedTarget = path.resolve(resolvedBase, target);
    if (!isWithinDir(resolvedBase, resolvedTarget, allowBase)) {
        return null;
    }

    if (!isRealpathConfined(resolvedBase, resolvedTarget, allowBase)) {
        return null;
    }

    return resolvedTarget;
}

export function getOpenFolderCommand(
    platform: string,
    folderPath: string
): OpenFolderCommand | null {
    if (platform === 'win32') {
        return { command: 'explorer.exe', args: [folderPath] };
    }
    if (platform === 'linux') {
        return { command: 'xdg-open', args: [folderPath] };
    }
    if (platform === 'darwin') {
        return { command: 'open', args: ['-R', folderPath] };
    }
    return null;
}
