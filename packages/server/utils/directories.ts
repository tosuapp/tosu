import { getStaticPath, wLogger } from '@tosu/common';
import fs from 'fs';
import http from 'http';
import type { OutgoingHttpHeaders } from 'http2';
import path from 'path';

import {
    type ExtendedIncomingMessage,
    decodeRouteParam,
    getContentType,
    resolvePathInside
} from '../index';
import { OVERLAYS_STATIC } from './homepage';

const allowedRangeExtensions = [
    '.mp3',
    '.wav',
    '.ogg',
    '.gif',
    '.webm',
    '.mp4',
    '.avi',
    '.webp'
];

function isPathDirectory(path: string) {
    const stat = fs.statSync(path);
    return Boolean(stat && stat.isDirectory());
}

export function directoryWalker({
    _htmlRedirect,
    req,
    res,
    baseUrl,
    folderPath,
    pathname
}: {
    _htmlRedirect?: boolean;

    req: ExtendedIncomingMessage;
    res: http.ServerResponse;
    baseUrl: string;

    pathname: string;
    folderPath: string;
}) {
    const cleanedUrl = decodeRouteParam(pathname);
    if (cleanedUrl === null) {
        res.writeHead(404, {
            'Content-Type': getContentType('file.txt')
        });
        res.end('');
        return;
    }

    const contentType = getContentType(cleanedUrl);
    let relativeUrl = cleanedUrl;
    if (relativeUrl.startsWith('/')) {
        relativeUrl = relativeUrl.slice(1);
    }

    const filePath = resolvePathInside(folderPath, relativeUrl, {
        allowBase: true
    });
    if (!filePath) {
        res.writeHead(404, { 'Content-Type': 'text/html' });
        res.end('404 Not Found');
        return;
    }

    const isDirectory = isPathDirectory(filePath);
    const isHTML = filePath.endsWith('.html');

    if (isDirectory) {
        if (!baseUrl.endsWith('/')) {
            res.writeHead(301, {
                Location: baseUrl + '/'
            });
            res.end();
            return;
        }

        return readDirectory(filePath, baseUrl, (html: Error | string) => {
            if (html instanceof Error) {
                res.writeHead(404, { 'Content-Type': 'text/html' });
                res.end('404 Not Found');
                return;
            }

            res.writeHead(200, {
                'Content-Type': getContentType('file.html')
            });
            res.end(html);
        });
    }

    const fileSize = fs.statSync(filePath).size;

    return fs.readFile(
        filePath,
        isHTML === true ? 'utf8' : null,
        (err, content) => {
            if (err?.code === 'ENOENT' && _htmlRedirect === true) {
                return readDirectory(
                    filePath.replace('index.html', ''),
                    baseUrl,
                    (html: Error | string) => {
                        if (html instanceof Error) {
                            res.writeHead(404, { 'Content-Type': 'text/html' });
                            res.end('404 Not Found');
                            return;
                        }

                        if (isHTML === true) {
                            html = addCounterMetadata(html, filePath);
                        }

                        res.writeHead(200, {
                            'Content-Type': getContentType('file.html')
                        });
                        res.end(html);
                    }
                );
            }

            if (err?.code === 'ENOENT') {
                res.writeHead(404, { 'Content-Type': 'text/html' });
                res.end('404 Not Found');
                return;
            }

            if (err) {
                res.writeHead(500);
                res.end(`Server Error: ${err.code}`);
                return;
            }

            if (isHTML === true) {
                content = addCounterMetadata(content.toString(), filePath);
            }

            if (req.headers.range) {
                const range = req.headers.range
                    .replace('bytes=', '')
                    .split('-');
                const start = parseInt(range[0]);
                const end = range[1] ? parseInt(range[1]) : fileSize - 1;

                if (start >= fileSize || end >= fileSize) {
                    res.writeHead(416, {
                        'Content-Range': `bytes */${fileSize}`
                    });
                    return res.end();
                }

                res.writeHead(206, {
                    'Accept-Ranges': 'bytes',
                    'Content-Type': contentType,
                    'Content-Range': `bytes ${start}-${end}/${fileSize}`,
                    'Content-Length': end - start + 1
                });

                fs.createReadStream(filePath, { start, end }).pipe(res);
                return;
            }

            const headOptions: OutgoingHttpHeaders = {
                'Content-Type': contentType
            };
            if (allowedRangeExtensions.includes(path.extname(pathname))) {
                headOptions['Accept-Ranges'] = 'bytes';
                headOptions['Content-Length'] = fs.statSync(filePath).size;
            }
            res.writeHead(200, headOptions);
            res.end(content, 'utf-8');
        }
    );
}

export function readDirectory(
    folderPath: string,
    url: string,
    callback: Function
) {
    fs.readdir(folderPath, (err, folders) => {
        if (err) {
            return callback(new Error(`Files not found: ${folderPath}`));
        }

        const html = folders.map((r) => {
            const slashAtTheEnd = getContentType(r) === '' ? '/' : '';

            return `<li><a href="${url === '/' ? '' : url}${encodeURIComponent(r)}${slashAtTheEnd}">${r}</a></li>`;
        });

        return callback(
            OVERLAYS_STATIC.replace('{OVERLAYS_LIST}', html.join('\n')).replace(
                '{PAGE_URL}',
                `tosu - ${url}`
            )
        );
    });
}

export function addCounterMetadata(html: string, filePath: string) {
    try {
        const staticPath = getStaticPath();

        const counterPath = path
            .dirname(filePath.replace(staticPath, ''))
            .replace(/^(\\\\\\|\\\\|\\|\/|\/\/)/, '')
            .replace(/\\/gm, '/');

        html += `\n\n\n<script>\rwindow.COUNTER_PATH=\`${counterPath}\`\r</script>\n`;

        return html;
    } catch (error) {
        wLogger.error(
            'Failed to add counter metadata:',
            (error as any).message
        );
        wLogger.debug('Counter metadata error details:', error);

        return '';
    }
}
