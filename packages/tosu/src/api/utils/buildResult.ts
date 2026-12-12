import { ClientType, CountryCodes, GameState } from '@tosu/common';
import path from 'path';

import type {
    ApiAnswer,
    LeaderboardPlayer,
    TourneyIpcClient,
    TourneyValues
} from '@/api/types/v1';
import { LazerInstance } from '@/instances/lazerInstance';
import { InstanceManager } from '@/instances/manager';
import type { IUserProtected } from '@/memory/types';
import type { LeaderboardPlayer as MemoryLeaderboardPlayer } from '@/states/types';
import { calculateGrade } from '@/utils/calculators';
import { fixDecimals } from '@/utils/converters';
import { toLeaderboardHits, toLegacyHits } from '@/utils/hitResult';
import type { CalculateMods } from '@/utils/osuMods.types';

const convertMemoryPlayerToResult = (
    memoryPlayer: MemoryLeaderboardPlayer,
    mode: number
): LeaderboardPlayer => {
    const hits = toLeaderboardHits(mode, memoryPlayer.statistics);

    return {
        name: memoryPlayer.name,
        score: memoryPlayer.score,
        combo: memoryPlayer.combo,
        maxCombo: memoryPlayer.maxCombo,
        mods: memoryPlayer.mods.name,
        h300: hits['300'],
        geki: hits.geki,
        h100: hits['100'],
        katu: hits.katu,
        h50: hits['50'],
        h0: hits['0'],
        team: memoryPlayer.team,
        position: memoryPlayer.position,
        isPassing: Number(memoryPlayer.isPassing)
    };
};

export const buildResult = (instanceManager: InstanceManager): ApiAnswer => {
    const osuInstance = instanceManager.getInstance(
        instanceManager.focusedClient
    );
    if (!osuInstance) {
        return { error: 'not_ready' };
    }

    const {
        bassDensity,
        global,
        menu,
        gameplay,
        resultScreen,
        beatmapPP,
        user
    } = osuInstance.getServices([
        'bassDensity',
        'global',
        'menu',
        'gameplay',
        'resultScreen',
        'beatmapPP',
        'user'
    ]);

    const currentMods =
        global.status === GameState.play && !gameplay.isDefaultState
            ? gameplay.mods
            : global.status === GameState.resultScreen
              ? resultScreen.mods
              : global.menuMods;

    const hits = toLegacyHits(gameplay.mode, gameplay.statistics);
    return {
        client: ClientType[osuInstance.client],
        settings: {
            showInterface: global.showInterface,
            folders: {
                game: global.gameFolder,
                skin: global.skinFolder,
                songs: global.songsFolder
            }
        },
        menu: {
            mainMenu: {
                bassDensity: bassDensity.density
            },
            state: global.status,
            gameMode: menu.gamemode,
            isChatEnabled: Number(Boolean(global.chatStatus)),
            bm: {
                time: {
                    firstObj: beatmapPP.timings.firstObj,
                    current: global.playTime,
                    full: beatmapPP.timings.full,
                    mp3: menu.mp3Length
                },
                id: menu.mapID,
                set: menu.setID,
                md5: menu.checksum,
                // TODO: make ranked status enum
                rankedStatus: menu.rankedStatus,
                metadata: {
                    artist: menu.artist,
                    artistOriginal: menu.artistOriginal,
                    title: menu.title,
                    titleOriginal: menu.titleOriginal,
                    mapper: menu.creator,
                    difficulty: menu.difficulty
                },
                stats: {
                    AR: fixDecimals(
                        beatmapPP.calculatedMapAttributes.arConverted
                    ),
                    CS: fixDecimals(
                        beatmapPP.calculatedMapAttributes.csConverted
                    ),
                    OD: fixDecimals(
                        beatmapPP.calculatedMapAttributes.odConverted
                    ),
                    HP: fixDecimals(
                        beatmapPP.calculatedMapAttributes.hpConverted
                    ),
                    SR: fixDecimals(beatmapPP.currAttributes.stars),
                    BPM: {
                        realtime: fixDecimals(beatmapPP.realtimeBPM, 4),
                        common: fixDecimals(beatmapPP.commonBPM, 4),
                        min: fixDecimals(beatmapPP.minBPM, 4),
                        max: fixDecimals(beatmapPP.maxBPM, 4)
                    },
                    circles: beatmapPP.calculatedMapAttributes.circles,
                    sliders: beatmapPP.calculatedMapAttributes.sliders,
                    spinners: beatmapPP.calculatedMapAttributes.spinners,
                    holds: beatmapPP.calculatedMapAttributes.holds,
                    maxCombo: beatmapPP.calculatedMapAttributes.maxCombo,
                    fullSR: fixDecimals(
                        beatmapPP.calculatedMapAttributes.fullStars
                    ),
                    memoryAR: fixDecimals(beatmapPP.calculatedMapAttributes.ar),
                    memoryCS: fixDecimals(beatmapPP.calculatedMapAttributes.cs),
                    memoryOD: fixDecimals(beatmapPP.calculatedMapAttributes.od),
                    memoryHP: fixDecimals(beatmapPP.calculatedMapAttributes.hp)
                },
                path: {
                    full: path.join(
                        menu.folder || '',
                        menu.backgroundFilename || ''
                    ),
                    folder: menu.folder,
                    file: menu.filename,
                    bg: menu.backgroundFilename,
                    audio: menu.audioFilename
                }
            },
            mods: {
                num: currentMods.number,
                str: currentMods.name
            },
            pp: {
                ...beatmapPP.ppAcc,
                strains: beatmapPP.strains,
                strainsAll: beatmapPP.strainsAll
            }
        },
        gameplay: {
            gameMode: gameplay.mode,
            name: gameplay.playerName,
            score: gameplay.score,
            accuracy: gameplay.accuracy,
            combo: {
                current: gameplay.combo,
                max: gameplay.maxCombo
            },
            hp: {
                normal: gameplay.playerHP,
                smooth: gameplay.playerHPSmooth
            },
            hits: {
                ...hits,
                sliderBreaks: gameplay.hitSB,
                grade: {
                    current: gameplay.gradeCurrent,
                    maxThisPlay: gameplay.gradeExpected
                },
                unstableRate: gameplay.unstableRate,
                hitErrorArray: gameplay.hitErrors
            },
            pp: {
                current: fixDecimals(beatmapPP.currAttributes.pp),
                fc: fixDecimals(beatmapPP.currAttributes.fcPP),
                maxThisPlay: fixDecimals(beatmapPP.currAttributes.maxAchievable)
            },
            keyOverlay: {
                k1: {
                    isPressed: gameplay.keyOverlay.at(0)?.isPressed ?? false,
                    count: gameplay.keyOverlay.at(0)?.count ?? 0
                },
                k2: {
                    isPressed: gameplay.keyOverlay.at(1)?.isPressed ?? false,
                    count: gameplay.keyOverlay.at(1)?.count ?? 0
                },
                m1: {
                    isPressed: gameplay.keyOverlay.at(2)?.isPressed ?? false,
                    count: gameplay.keyOverlay.at(2)?.count ?? 0
                },
                m2: {
                    isPressed: gameplay.keyOverlay.at(3)?.isPressed ?? false,
                    count: gameplay.keyOverlay.at(3)?.count ?? 0
                }
            },
            leaderboard: {
                hasLeaderboard: gameplay.leaderboardScores.length > 0,
                isVisible: gameplay.isLeaderboardVisible,
                ourplayer: convertMemoryPlayerToResult(
                    gameplay.leaderboardPlayer,
                    gameplay.mode
                ),
                slots: gameplay.leaderboardScores.map((slot) =>
                    convertMemoryPlayerToResult(slot, gameplay.mode)
                )
            },
            _isReplayUiHidden: gameplay.isReplayUiHidden
        },
        resultsScreen: {
            mode: gameplay.mode,
            name: resultScreen.playerName,
            score: resultScreen.score,
            accuracy: resultScreen.accuracy,
            maxCombo: resultScreen.maxCombo,
            mods: {
                num: resultScreen.mods.number,
                str: resultScreen.mods.name
            },
            300: resultScreen.statistics.great,
            geki: resultScreen.statistics.perfect,
            100: resultScreen.statistics.ok,
            katu: resultScreen.statistics.good,
            50: resultScreen.statistics.meh,
            0: resultScreen.statistics.miss,
            grade: resultScreen.grade,
            createdAt: resultScreen.date
        },
        userProfile: {
            rawLoginStatus: user.rawLoginStatus,
            name: user.name,
            accuracy: user.accuracy,
            rankedScore: user.rankedScore,
            id: user.id,
            level: user.level,
            playCount: user.playCount,
            playMode: user.playMode,
            rank: user.rank,
            countryCode: user.countryCode,
            performancePoints: user.performancePoints,
            rawBanchoStatus: user.rawBanchoStatus,
            backgroundColour: user.backgroundColour?.toString(16)
        },
        tourney:
            osuInstance instanceof LazerInstance &&
            global.status === GameState.lobby
                ? buildLazerTourneyData(osuInstance)
                : buildTourneyData(instanceManager)
    };
};

const buildLazerTourneyData = (
    osuInstance: LazerInstance
): TourneyValues | undefined => {
    const { global, lazerMultiSpectating } = osuInstance.getServices([
        'global',
        'lazerMultiSpectating'
    ]);

    if (!lazerMultiSpectating.lazerSpectatingData) {
        return undefined;
    }

    const lazerSpectatingData = lazerMultiSpectating.lazerSpectatingData;

    const mappedOsuTourneyClients = lazerSpectatingData.spectatingClients.map(
        (client) => {
            const currentMods =
                global.status === GameState.play
                    ? client.score!.mods
                    : global.status === GameState.resultScreen
                      ? ((client.resultScreen! as any).mods as CalculateMods)
                      : global.menuMods;

            return {
                team: client.team === 'red' ? 'left' : 'right',
                spectating: {
                    name: client.user.name,
                    country:
                        CountryCodes[
                            (client.user as IUserProtected).countryCode
                        ]?.toUpperCase() || '',
                    userID: (client.user as IUserProtected).id,
                    accuracy: (client.user as IUserProtected).accuracy,
                    rankedScore: (client.user as IUserProtected).rankedScore,
                    playCount: (client.user as IUserProtected).playCount,
                    globalRank: (client.user as IUserProtected).rank,
                    totalPP: (client.user as IUserProtected).performancePoints
                },
                gameplay: {
                    gameMode: client.score!.mode,
                    name: client.score!.playerName,
                    score: client.score!.score,
                    accuracy: client.score!.accuracy,
                    combo: {
                        current: client.score!.combo,
                        max: client.score!.maxCombo
                    },
                    hp: {
                        normal: client.score!.playerHP,
                        smooth: client.score!.playerHPSmooth
                    },
                    hits: {
                        300: client.score!.statistics.great,
                        geki: client.score!.statistics.perfect,
                        100: client.score!.statistics.ok,
                        katu: client.score!.statistics.good,
                        50: client.score!.statistics.meh,
                        0: client.score!.statistics.miss,
                        sliderBreaks: 0, // Not exposed by lazer spectator score info.
                        grade: {
                            current: calculateGrade({
                                isLazer: true,

                                mods: client.score!.mods.array,
                                mode: client.score!.mode,
                                accuracy: client.score!.accuracy,

                                statistics: client.score!.statistics
                            }),
                            // not supported
                            maxThisPlay: ''
                        },
                        // not supported
                        unstableRate: 0,
                        // not supported
                        hitErrorArray: []
                    },
                    mods: {
                        num: currentMods.number,
                        str: currentMods.name
                    }
                }
            };
        }
    );

    const mappedChat = lazerSpectatingData.chat.map((message) => {
        const ipcClient = mappedOsuTourneyClients.find(
            (client) => client.spectating.name === message.name
        );

        return {
            team: ipcClient
                ? ipcClient.team
                : message.name === 'BanchoBot'
                  ? 'bot'
                  : 'unknown',
            time: message.time,
            name: message.name,
            messageBody: message.content
        };
    });

    return {
        manager: {
            ipcState: global.status,
            bestOF: 0,
            teamName: {
                left: '',
                right: ''
            },
            stars: {
                left: 0,
                right: 0
            },
            bools: {
                scoreVisible: global.status === GameState.lobby,
                starsVisible: false
            },
            chat: mappedChat,
            gameplay: {
                score: {
                    left: lazerSpectatingData.spectatingClients
                        .filter((client) => client.team === 'red')
                        .reduce((pv, cv) => (pv += cv.score?.score || 0), 0),
                    right: lazerSpectatingData.spectatingClients
                        .filter((client) => client.team === 'blue')
                        .reduce((pv, cv) => (pv += cv.score?.score || 0), 0)
                }
            }
        },
        ipcClients: mappedOsuTourneyClients
    };
};

const buildTourneyData = (
    instanceManager: InstanceManager
): TourneyValues | undefined => {
    const osuTourneyManager = Object.values(
        instanceManager.osuInstances
    ).filter((instance) => instance.isTourneyManager);
    if (osuTourneyManager.length < 1) {
        return {
            manager: {
                ipcState: 0,
                bestOF: 0,
                teamName: {
                    left: '',
                    right: ''
                },
                stars: {
                    left: 0,
                    right: 0
                },
                bools: {
                    scoreVisible: false,
                    starsVisible: false
                },
                chat: [],
                gameplay: {
                    score: {
                        left: 0,
                        right: 0
                    }
                }
            },
            ipcClients: []
        };
    }

    const osuTourneyClients = Object.values(
        instanceManager.osuInstances
    ).filter((instance) => instance.isTourneySpectator);

    const mappedOsuTourneyClients = osuTourneyClients
        .sort((a, b) => a.ipcId - b.ipcId)
        .map<TourneyIpcClient>((instance, iterator) => {
            const { global, gameplay, resultScreen, tourneyManager } =
                instance.getServices([
                    'global',
                    'gameplay',
                    'resultScreen',
                    'tourneyManager'
                ]);

            const currentMods =
                global.status === GameState.play && !gameplay.isDefaultState
                    ? gameplay.mods
                    : global.status === GameState.resultScreen
                      ? resultScreen.mods
                      : global.menuMods;

            const spectatorTeam =
                iterator < osuTourneyClients.length / 2 ? 'left' : 'right';

            return {
                team: spectatorTeam,
                spectating: {
                    name: tourneyManager.userName,
                    country: tourneyManager.userCountry,
                    userID: tourneyManager.userID,
                    accuracy: tourneyManager.userAccuracy,
                    rankedScore: tourneyManager.userRankedScore,
                    playCount: tourneyManager.userPlayCount,
                    globalRank: tourneyManager.userGlobalRank,
                    totalPP: tourneyManager.userPP
                },
                gameplay: {
                    gameMode: gameplay.mode,
                    name: gameplay.playerName,
                    score: gameplay.score,
                    accuracy: gameplay.accuracy,
                    combo: {
                        current: gameplay.combo,
                        max: gameplay.maxCombo
                    },
                    hp: {
                        normal: gameplay.playerHP,
                        smooth: gameplay.playerHPSmooth
                    },
                    hits: {
                        300: gameplay.statistics.great,
                        geki: gameplay.statistics.perfect,
                        100: gameplay.statistics.ok,
                        katu: gameplay.statistics.good,
                        50: gameplay.statistics.meh,
                        0: gameplay.statistics.miss,
                        sliderBreaks: gameplay.hitSB,
                        grade: {
                            current: gameplay.gradeCurrent,
                            maxThisPlay: gameplay.gradeExpected
                        },
                        unstableRate: gameplay.unstableRate,
                        hitErrorArray: gameplay.hitErrors
                    },
                    mods: {
                        num: currentMods.number,
                        str: currentMods.name
                    }
                }
            };
        });

    const { tourneyManager } = osuTourneyManager[0].getServices([
        'tourneyManager'
    ]);

    const mappedChat = tourneyManager.messages.map((message) => {
        const ipcClient = mappedOsuTourneyClients.find(
            (client) => client.spectating.name === message.name
        );

        return {
            team: ipcClient
                ? ipcClient.team
                : message.name === 'BanchoBot'
                  ? 'bot'
                  : 'unknown',
            time: message.time,
            name: message.name,
            messageBody: message.content
        };
    });

    return {
        manager: {
            ipcState: tourneyManager.ipcState,
            bestOF: tourneyManager.bestOf,
            teamName: {
                left: tourneyManager.firstTeamName,
                right: tourneyManager.secondTeamName
            },
            stars: {
                left: tourneyManager.leftStars,
                right: tourneyManager.rightStars
            },
            bools: {
                scoreVisible: tourneyManager.scoreVisible,
                starsVisible: tourneyManager.starsVisible
            },
            chat: mappedChat,
            gameplay: {
                score: {
                    left: tourneyManager.firstTeamScore,
                    right: tourneyManager.secondTeamScore
                }
            }
        },
        ipcClients: [...mappedOsuTourneyClients]
    };
};
