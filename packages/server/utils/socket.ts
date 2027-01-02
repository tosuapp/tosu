import { type ConfigKey, config, sleep, wLogger } from '@tosu/common';
import type { AbstractInstance } from 'tosu/instances';
import type { InstanceManager } from 'tosu/instances/manager';
import { WebSocket, WebSocketServer } from 'ws';

import { getUniqueID } from './hashing';
import { safeCall } from './paths';

const STALL_TIMEOUT_MS = 30_000;

type Filter = string | { field: string; keys: Filter[] };

export interface ModifiedWebsocket extends WebSocket {
    id: string;
    pathname: string;
    query: Record<string, string>;

    filters: Filter[];
    stallTimeout?: NodeJS.Timeout;

    hostAddress: string;
    localAddress: string;
    originAddress: string;
    remoteAddress: string;
}

function canSendSnapshot(client: ModifiedWebsocket) {
    if (client.readyState !== WebSocket.OPEN) return false;

    // Skip stale snapshots while the previous write is pending.
    if (client.bufferedAmount > 0) {
        if (client.stallTimeout) return false;

        wLogger.debug(
            `Dropping frames for slow WebSocket client: %${client.id}%`
        );
        client.stallTimeout = setTimeout(() => {
            client.stallTimeout = undefined;
            if (
                client.readyState === WebSocket.OPEN &&
                client.bufferedAmount > 0
            ) {
                client.terminate();
            }
        }, STALL_TIMEOUT_MS);
        return false;
    }

    if (client.stallTimeout) {
        clearTimeout(client.stallTimeout);
        client.stallTimeout = undefined;
    }

    return true;
}

type StateFunctionKey<T> = {
    [K in keyof T]: T[K] extends (instanceManager: InstanceManager) => unknown
        ? K
        : never;
}[keyof T];

export class Websocket {
    private instanceManager: InstanceManager;
    private onMessageCallback: (
        data: string,
        socket: ModifiedWebsocket,
        ws: Websocket
    ) => void;

    private onConnectionCallback: (id: string, url: string | undefined) => void;

    socket: WebSocketServer;
    clients = new Map<string, ModifiedWebsocket>();

    constructor({
        instanceManager,
        pollRateFieldName,
        stateFunctionName,
        onMessageCallback,
        onConnectionCallback
    }: {
        instanceManager: InstanceManager;
        pollRateFieldName: ConfigKey | '';
        stateFunctionName: StateFunctionKey<AbstractInstance> | '';
        onMessageCallback?: (
            data: string,
            socket: ModifiedWebsocket,
            ws: Websocket
        ) => void;
        onConnectionCallback?: (id: string, url: string | undefined) => void;
    }) {
        this.socket = new WebSocketServer({ noServer: true });

        this.instanceManager = instanceManager;

        if (typeof onMessageCallback === 'function') {
            this.onMessageCallback = onMessageCallback;
        }
        if (typeof onConnectionCallback === 'function') {
            this.onConnectionCallback = onConnectionCallback;
        }

        this.handle = this.handle.bind(this);
        this.start = this.start.bind(this);

        this.handle(pollRateFieldName, stateFunctionName);
    }

    handle(
        pollRateFieldName: ConfigKey | '',
        stateFunctionName: StateFunctionKey<AbstractInstance> | ''
    ) {
        this.socket.on('connection', (ws: ModifiedWebsocket, request) => {
            ws.id = getUniqueID();

            ws.pathname = request.url as any;

            ws.query = (request as any).query;

            ws.hostAddress = request.headers.host || '';
            ws.localAddress = `${request.socket.localAddress}:${request.socket.localPort}`;
            ws.originAddress = request.headers.origin || '';
            ws.remoteAddress = `${request.socket.remoteAddress}:${request.socket.remotePort}`;

            wLogger.debug(`WebSocket client connected: %${ws.id}%`);

            ws.on('close', (reason, description) => {
                clearTimeout(ws.stallTimeout);
                this.clients.delete(ws.id);

                wLogger.debug(
                    `WebSocket client disconnected: %${ws.id}%`,
                    reason,
                    description
                );
            });

            ws.on('error', (reason: unknown, description: unknown) => {
                this.clients.delete(ws.id);

                wLogger.debug(
                    `WebSocket client error: %${ws.id}%`,
                    reason,
                    description
                );
            });

            if (typeof this.onMessageCallback === 'function') {
                ws.on('message', (data) => {
                    try {
                        this.onMessageCallback(data.toString(), ws, this);
                    } catch (exc) {
                        wLogger.error(
                            'WebSocket message handling failed:',
                            (exc as Error).message
                        );
                        wLogger.debug('WebSocket message error details:', exc);
                    }
                });
            }

            this.clients.set(ws.id, ws);
            if (typeof this.onConnectionCallback === 'function') {
                this.onConnectionCallback(ws.id, request.url);
            }
        });

        // resend commands internally "this.socket.emit"
        this.socket.on(
            'message',
            (
                id: string,
                command: string,
                overlayName: string,
                payload?: string
            ) => {
                this.clients.forEach((client) => {
                    if (client.id === id) return;

                    // skip sending settings to wrong overlay
                    if (
                        (command === 'getSettings' ||
                            command === 'updateSettings') &&
                        overlayName !==
                            safeCall(decodeURI, client.query.l || '')
                    )
                        return;

                    client.emit(
                        'message',
                        [command, overlayName, payload].join(':')
                    );
                });
            }
        );

        if (pollRateFieldName && stateFunctionName !== '') {
            this.start(pollRateFieldName, stateFunctionName);
        }
    }

    async start(
        pollRateFieldName: ConfigKey,
        stateFunctionName: StateFunctionKey<AbstractInstance>
    ) {
        let message = '';
        let values = {};

        while (true) {
            try {
                const osuInstance = this.instanceManager.getInstance(
                    this.instanceManager.focusedClient
                );
                if (!osuInstance || this.clients.size === 0) {
                    await sleep(500);
                    continue;
                }

                const buildedData = osuInstance[stateFunctionName](
                    this.instanceManager
                );

                this.clients.forEach((client) => {
                    if (!canSendSnapshot(client)) return;

                    if (
                        Array.isArray(client.filters) &&
                        client.filters.length > 0
                    ) {
                        values = {};
                        this.applyFilter(client.filters, buildedData, values);

                        client.send(JSON.stringify(values));
                        return;
                    }

                    message = JSON.stringify(buildedData);
                    client.send(message);
                });
            } catch (error) {
                wLogger.error(
                    'WebSocket data loop failed:',
                    (error as any).message
                );
                wLogger.debug('WebSocket loop error details:', error);
            }

            await sleep(config[pollRateFieldName] as number);
        }
    }

    applyFilter(filters: Filter[], data: any, value: any) {
        if (data === null || data === undefined) return;

        for (let i = 0; i < filters.length; i++) {
            const filter = filters[i];
            switch (typeof filter) {
                case 'string':
                    value[filter] = data[filter];
                    break;

                case 'object': {
                    if (!(filter.field && Array.isArray(filter.keys))) break;
                    if (
                        data[filter.field] === null ||
                        data[filter.field] === undefined
                    )
                        break;

                    value[filter.field] = {};
                    this.applyFilter(
                        filter.keys,
                        data[filter.field],
                        value[filter.field]
                    );
                }
            }
        }
    }
}
