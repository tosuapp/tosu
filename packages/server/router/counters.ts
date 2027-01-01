import {
    JsonSafeParse,
    downloadFile,
    getCachePath,
    getProgramPath,
    getStaticPath,
    unzip,
    wLogger
} from '@tosu/common';
import { spawn } from 'child_process';
import { randomUUID } from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';

import {
    type ExtendedIncomingMessage,
    Server,
    decodeRouteParam,
    getOpenFolderCommand,
    resolvePathInside,
    sendJson
} from '../index';
import {
    buildExternalCounters,
    buildLocalCounters,
    saveSettings
} from '../utils/counters';
import type { ISettings } from '../utils/counters.types';
import { verifyOfficialCounterDownloadUrl } from '../utils/externalCounters';
import { parseCounterSettings } from '../utils/parseSettings';

const SPECIAL_OPEN_FOLDERS: Record<string, () => string> = {
    'tosu.exe': () => path.resolve(getProgramPath()),
    'static.exe': () => path.resolve(getStaticPath())
};

function resolveRequestHostname(
    req: ExtendedIncomingMessage
): string | undefined {
    if (req.headers.host) {
        return URL.parse(`http://${req.headers.host}/`)?.hostname;
    }
    if (req.headers.referer) {
        return URL.parse(req.headers.referer)?.hostname;
    }
    return req.socket.remoteAddress;
}

function resolveOpenFolderPath(
    folderName: string,
    staticPath: string
): string | null {
    const specialResolver = SPECIAL_OPEN_FOLDERS[folderName];
    if (specialResolver) {
        return specialResolver();
    }

    const decodedName = decodeRouteParam(folderName);
    if (!decodedName) {
        return null;
    }

    return resolvePathInside(staticPath, decodedName);
}

function handleCounterSearch(
    req: ExtendedIncomingMessage,
    res: http.ServerResponse
) {
    const decodedQuery = decodeRouteParam(req.params.query) ?? '';
    const query = decodedQuery.replace(/[^a-z0-9A-Z]/, '').toLowerCase();
    const address = resolveRequestHostname(req);

    if (
        req.headers.referer &&
        URL.parse(req.headers.referer)?.pathname === '/available'
    ) {
        return buildExternalCounters(res, address, query);
    }

    return buildLocalCounters(res, address, query);
}

async function handleCounterDownload(
    server: Server,
    req: ExtendedIncomingMessage,
    res: http.ServerResponse
) {
    const folderName = req.query.name;
    if (!folderName) {
        res.statusCode = 400;
        return sendJson(res, { error: 'no folder name' });
    }

    const staticPath = getStaticPath();
    const folderPath = resolvePathInside(staticPath, folderName, {
        singleSegment: true
    });
    if (!folderPath) {
        res.statusCode = 400;
        return sendJson(res, { error: 'Invalid folder name' });
    }

    const verification = await verifyOfficialCounterDownloadUrl(req.params.url);
    if (!verification.ok) {
        if (verification.statusCode === 403) {
            wLogger.warn(
                `Blocked counter download from untrusted URL: %${req.params.url}%`
            );
        } else {
            wLogger.error(
                `Failed to verify download URL for counter %${folderName}%`
            );
        }
        res.statusCode = verification.statusCode;
        return sendJson(res, { error: verification.error });
    }

    if (fs.existsSync(folderPath) && req.query.update !== 'true') {
        return sendJson(res, { error: 'Folder already exist' });
    }

    const cacheFolder = getCachePath();
    if (!fs.existsSync(cacheFolder)) {
        fs.mkdirSync(cacheFolder, { recursive: true });
    }

    const tempPath = path.join(cacheFolder, `${randomUUID()}.zip`);
    try {
        const downloadedPath = await downloadFile(verification.url, tempPath);
        await unzip(downloadedPath, folderPath);

        wLogger.info(
            `PP Counter %${folderName}% downloaded successfully (%${req.headers.referer}%)`
        );

        server.WS_COMMANDS.socket.emit(
            'message',
            'unzip',
            'getOverlays',
            `__ingame__`
        );

        return sendJson(res, {
            status: 'Finished',
            path: downloadedPath
        });
    } catch (reason) {
        wLogger.error(
            `Failed to install counter %${folderName}%:`,
            (reason as Error).message
        );
        wLogger.debug('Counter install error details:', reason);

        return sendJson(res, {
            error: (reason as Error).message
        });
    } finally {
        await fs.promises.rm(tempPath, { force: true }).catch(() => undefined);
    }
}

function handleCounterOpen(
    req: ExtendedIncomingMessage,
    res: http.ServerResponse
) {
    const folderName = req.params.name;
    if (!folderName) {
        res.statusCode = 400;
        return sendJson(res, { error: 'no folder name' });
    }

    const folderPath = resolveOpenFolderPath(folderName, getStaticPath());
    if (!folderPath) {
        res.statusCode = 400;
        return sendJson(res, { error: 'Invalid folder name' });
    }

    const stat = fs.statSync(folderPath, { throwIfNoEntry: false });
    if (!stat?.isDirectory()) {
        res.statusCode = 400;
        return sendJson(res, { error: "Folder doesn't exists" });
    }

    const openCmd = getOpenFolderCommand(process.platform, folderPath);
    if (!openCmd) {
        res.statusCode = 400;
        return sendJson(res, {
            error: `Unsupported platform: ${process.platform}`
        });
    }

    wLogger.info(
        `Opening PP Counter folder: %${folderName}% (%${req.headers.referer}%)`
    );

    let responded = false;
    const child = spawn(openCmd.command, openCmd.args, {
        detached: true,
        stdio: 'ignore',
        shell: false
    });

    child.once('error', (err) => {
        if (responded) return;
        responded = true;

        wLogger.error(`Failed to open folder %${folderName}%:`, err.message);
        wLogger.debug('Folder open error details:', err);

        res.statusCode = 500;
        sendJson(res, { error: `Error opening folder: ${err.message}` });
    });

    child.once('spawn', () => {
        if (responded) return;
        responded = true;

        child.unref();
        sendJson(res, { status: 'opened' });
    });
}

function handleCounterDelete(
    server: Server,
    req: ExtendedIncomingMessage,
    res: http.ServerResponse
) {
    const rawName = req.params.name;
    if (!rawName) {
        res.statusCode = 400;
        return sendJson(res, { error: 'no folder name' });
    }

    const decodedName = decodeRouteParam(rawName);
    if (!decodedName) {
        res.statusCode = 400;
        return sendJson(res, { error: 'Invalid folder name' });
    }

    const folderPath = resolvePathInside(getStaticPath(), decodedName);
    if (!folderPath) {
        res.statusCode = 400;
        return sendJson(res, { error: 'Invalid folder name' });
    }

    if (!fs.existsSync(folderPath)) {
        res.statusCode = 404;
        return sendJson(res, { error: "Folder doesn't exists" });
    }

    wLogger.info(`PP Counter removed: %${rawName}% (%${req.headers.referer}%)`);

    fs.rmSync(folderPath, { recursive: true, force: true });

    server.WS_COMMANDS.socket.emit(
        'message',
        'remove',
        'getOverlays',
        `__ingame__`
    );

    return sendJson(res, { status: 'deleted' });
}

function handleGetCounterSettings(
    req: ExtendedIncomingMessage,
    res: http.ServerResponse
) {
    const rawFolderName = req.params.name;
    if (!rawFolderName) {
        res.statusCode = 400;
        return sendJson(res, { error: 'No folder name' });
    }

    const folderName = decodeRouteParam(rawFolderName);
    if (!folderName) {
        res.statusCode = 400;
        return sendJson(res, { error: 'Invalid folder name' });
    }

    const settings = parseCounterSettings(folderName, 'parse');
    if (settings instanceof Error) {
        wLogger.debug(
            `Failed to parse settings for %${folderName}%:`,
            settings
        );

        return sendJson(res, { error: settings.message });
    }

    wLogger.info(
        `Settings accessed for %${folderName}% (%${req.headers.referer}%)`
    );

    return sendJson(res, settings);
}

function handleSaveCounterSettings(
    server: Server,
    req: ExtendedIncomingMessage,
    res: http.ServerResponse
) {
    const body: ISettings[] | Error = JsonSafeParse({
        isFile: false,
        payload: req.body,
        defaultValue: new Error('Failed to parse body')
    });
    if (body instanceof Error) throw body;

    const rawFolderName = req.params.name;
    if (!rawFolderName) {
        res.statusCode = 400;
        return sendJson(res, { error: 'no folder name' });
    }

    const folderName = decodeRouteParam(rawFolderName);
    if (!folderName) {
        res.statusCode = 400;
        return sendJson(res, { error: 'Invalid folder name' });
    }

    if (req.query.update === 'yes') {
        const result = parseCounterSettings(
            folderName,
            'dev/save',
            body as any
        );
        if (result instanceof Error) {
            wLogger.debug(
                `Failed to update settings for %${folderName}%:`,
                result
            );

            return sendJson(res, { error: result.message });
        }

        wLogger.info(
            `Settings re-created for %${folderName}% (%${req.headers.referer}%)`
        );

        fs.writeFileSync(
            result.settingsPath!,
            JSON.stringify(result.settings),
            'utf8'
        );

        return sendJson(res, { result: 'success' });
    }

    wLogger.info(
        `Settings saved for %${folderName}% (%${req.headers.referer}%)`
    );

    const html = saveSettings(folderName, body as any);
    if (html instanceof Error) {
        wLogger.debug(`Failed to save settings for %${folderName}%:`, html);

        return sendJson(res, { error: html.message });
    }

    server.WS_COMMANDS.socket.emit(
        'message',
        'save settings',
        'getSettings',
        folderName
    );

    return sendJson(res, { result: 'success' });
}

export default function buildCountersApi(server: Server) {
    server.app.route(
        /^\/api\/counters\/search\/(?<query>.*)/,
        'GET',
        (req, res) => handleCounterSearch(req, res)
    );
    server.app.route(
        /^\/api\/counters\/download\/(?<url>.*)/,
        'POST',
        (req, res) => handleCounterDownload(server, req, res)
    );
    server.app.route(
        /^\/api\/counters\/open\/(?<name>.*)/,
        'POST',
        (req, res) => handleCounterOpen(req, res)
    );
    server.app.route(
        /^\/api\/counters\/delete\/(?<name>.*)/,
        'POST',
        (req, res) => handleCounterDelete(server, req, res)
    );
    server.app.route(
        /^\/api\/counters\/settings\/(?<name>.*)/,
        'GET',
        (req, res) => handleGetCounterSettings(req, res)
    );
    server.app.route(
        /^\/api\/counters\/settings\/(?<name>.*)/,
        'POST',
        (req, res) => handleSaveCounterSettings(server, req, res)
    );
}
