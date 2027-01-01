import { protocol, session } from 'electron';

// Declare internal protocol for requesting to tosu endpoint
protocol.registerSchemesAsPrivileged([
    {
        scheme: 'tosu',
        privileges: {
            standard: true,
            secure: true,
            supportFetchAPI: true,
            bypassCSP: true,
            stream: true
        }
    }
]);

const TOSU_HOST = 'localhost:24050';
const TOSU_ORIGIN = `http://${TOSU_HOST}`;
const TOSU_WS_URL_PATTERN = `ws://${TOSU_HOST}/*`;

export function registerTosuProtocol() {
    // Fix tosu referer filtering
    session.defaultSession.webRequest.onBeforeSendHeaders(
        {
            urls: [TOSU_WS_URL_PATTERN, `${TOSU_ORIGIN}/*`]
        },
        (details, callback) => {
            details.requestHeaders.Referer = TOSU_ORIGIN;
            details.requestHeaders.Origin = TOSU_ORIGIN;
            details.requestHeaders['Sec-Fetch-Site'] = 'same-origin';
            callback({ requestHeaders: details.requestHeaders });
        }
    );

    // Register tosu protocol handler
    protocol.handle('tosu', (req) => {
        if (!req.url.startsWith('tosu://server')) {
            return new Response('Bad request', {
                status: 400
            });
        }

        return new Response('', {
            status: 308,
            headers: {
                Location: req.url.replace('tosu://server', TOSU_ORIGIN)
            }
        });
    });
}
