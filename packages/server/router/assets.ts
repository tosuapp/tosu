import { wLogger } from '@tosu/common';
import fs from 'fs';
import path from 'path';

import {
    Server,
    decodeRouteParam,
    getContentType,
    resolvePathInside
} from '../index';

const pkgAssetsPath = path.join(import.meta.dirname, 'assets');

export default function buildAssetsApi(server: Server) {
    server.app.route(/^\/assets\/(?<filePath>.*)/, 'GET', (req, res) => {
        const decodedPath = decodeRouteParam(req.params.filePath);
        const assetPath = resolvePathInside(pkgAssetsPath, decodedPath || '');
        if (!decodedPath || !assetPath) {
            res.writeHead(404, { 'Content-Type': 'text/html' });
            res.end('<html>page not found</html>');
            return;
        }

        fs.readFile(assetPath, (err, content) => {
            if (err) {
                wLogger.debug(
                    `Asset retrieval error for %${req.params.filePath}%:`,
                    err
                );
                res.writeHead(404, { 'Content-Type': 'text/html' });

                res.end('<html>page not found</html>');
                return;
            }

            res.writeHead(200, {
                'Content-Type': getContentType(req.params.filePath)
            });

            res.end(content);
        });
    });
}
