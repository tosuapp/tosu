import { ClientType, config, measureTime, wLogger } from '@tosu/common';
import {
    GradualDifficulty,
    type ScoreInfoData
} from '@tosuapp/lazer-calculator-prebuilt';
import { SlidableObject } from 'osu-parsers';

import { AbstractInstance } from '@/instances';
import { AbstractState } from '@/states/index';
import type {
    KeyOverlayButton,
    LeaderboardPlayer,
    Statistics
} from '@/states/types';
import { calculateGrade } from '@/utils/calculators';
import { defaultCalculatedMods } from '@/utils/osuMods';
import { type CalculateMods } from '@/utils/osuMods.types';
import {
    calculateCurrentFcScore,
    calculateFcScore,
    calculateMaxAchievableScore
} from '@/utils/score';

export const defaultStatistics = {
    miss: 0,
    meh: 0,
    ok: 0,
    good: 0,
    great: 0,
    perfect: 0,
    smallTickMiss: 0,
    smallTickHit: 0,
    largeTickMiss: 0,
    largeTickHit: 0,
    smallBonus: 0,
    largeBonus: 0,
    ignoreMiss: 0,
    ignoreHit: 0,
    comboBreak: 0,
    sliderTailHit: 0,
    legacyComboIncrease: 0
};

const defaultLBPlayer = {
    name: '',
    score: 0,
    combo: 0,
    maxCombo: 0,
    accuracy: 100,
    mods: Object.assign({}, defaultCalculatedMods),
    statistics: Object.assign({}, defaultStatistics),
    team: 0,
    position: 0,
    isPassing: false
} as LeaderboardPlayer;

export class Gameplay extends AbstractState {
    isDefaultState: boolean = true;
    isKeyOverlayDefaultState: boolean = true;

    gradualPerformance: GradualDifficulty | undefined;

    failed: boolean;

    retries: number;
    playerName: string;
    mods: CalculateMods = Object.assign({}, defaultCalculatedMods);
    hitErrors: number[] = [];
    mode: number;
    maxCombo: number;
    score: number;

    statistics: Statistics;
    maximumStatistics: Statistics;

    unstableRate: number;
    totalHitErrors: number = 0;
    totalSquares: number = 0;

    hitMissPrev: number;
    hitUR: number;
    hitSB: number;
    comboPrev: number;
    combo: number;
    playerHPSmooth: number;
    playerHP: number;
    accuracy: number;
    gradeCurrent: string;
    gradeExpected: string;
    keyOverlay: KeyOverlayButton[];
    isReplayUiHidden: boolean;

    isLeaderboardVisible: boolean = false;
    leaderboardPlayer: LeaderboardPlayer;
    leaderboardScores: LeaderboardPlayer[] = [];

    private cachedkeys: string = '';

    private projectionCache = {
        key: '',
        lazerBase: 0,
        judgementCount: 0
    };

    private sliderTailCache = {
        key: '',
        endTimes: [] as number[]
    };

    previousState: string = '';
    previousPlayTime = 0;
    previousHitErrorIndex = 0;

    constructor(game: AbstractInstance) {
        super(game);

        this.init();
    }

    init(isRetry?: boolean, from?: string) {
        wLogger.debug(
            `%${ClientType[this.game.client]}%`,
            `Initializing gameplay state (Retry: %${isRetry}% - From: %${from}%)`
        );

        this.failed = false;

        this.hitErrors = [];
        this.totalHitErrors = 0;
        this.totalSquares = 0;

        this.maxCombo = 0;
        this.score = 0;
        this.statistics = Object.assign({}, defaultStatistics);
        this.maximumStatistics = Object.assign({}, defaultStatistics);

        this.hitMissPrev = 0;
        this.hitUR = 0.0;
        this.hitSB = 0;
        this.comboPrev = 0;
        this.combo = 0;
        this.playerHPSmooth = 0.0;
        this.playerHP = 0.0;
        this.accuracy = 100.0;
        this.unstableRate = 0;
        this.gradeCurrent = calculateGrade({
            isLazer: this.game.client === ClientType.lazer,

            mods: this.mods.array,
            mode: this.mode,
            accuracy: this.accuracy,

            statistics: this.statistics
        });

        this.gradeExpected = this.gradeCurrent;
        this.keyOverlay = [];
        this.isReplayUiHidden = false;

        this.previousPlayTime = 0;
        this.previousHitErrorIndex = 0;

        this.gradualPerformance = undefined;
        // below is data that shouldn't be reseted on retry
        if (isRetry === true) {
            return;
        }

        this.isDefaultState = true;
        this.retries = 0;
        this.playerName = '';
        this.mode = 0;
        this.mods = Object.assign({}, defaultCalculatedMods);
        this.isLeaderboardVisible = false;
        this.leaderboardPlayer = Object.assign({}, defaultLBPlayer);
        this.leaderboardScores = [];
    }

    resetQuick() {
        wLogger.debug(
            `%${ClientType[this.game.client]}%`,
            `Quick reset of gameplay state`
        );

        this.previousPlayTime = 0;
        this.gradualPerformance = undefined;
    }

    resetHitErrors() {
        this.hitErrors = [];
        this.totalHitErrors = 0;
        this.totalSquares = 0;

        this.previousHitErrorIndex = 0;
    }

    resetKeyOverlay() {
        if (this.isKeyOverlayDefaultState) {
            return;
        }

        wLogger.debug(
            `%${ClientType[this.game.client]}%`,
            `Resetting key overlay`
        );

        this.keyOverlay.forEach((key) => {
            key.isPressed = false;
            key.count = 0;
        });

        this.isKeyOverlayDefaultState = true;
    }

    @measureTime
    updateState() {
        try {
            const menu = this.game.get('menu');
            if (menu === null) {
                return 'not-ready';
            }

            const result = this.game.memory.gameplay();
            if (result instanceof Error) throw result;
            if (typeof result === 'string') {
                wLogger.debug(
                    `%${ClientType[this.game.client]}%`,
                    `Gameplay state update not ready:`,
                    result
                );
                return 'not-ready';
            }

            // Resetting default state value, to define other componenets that we have touched gameplay
            // needed for ex like you done with replay watching/gameplay and return to mainMenu, you need alteast one reset to gameplay/resultScreen
            this.isDefaultState = false;

            this.failed = result.failed;

            this.retries = result.retries;
            this.playerName = result.playerName;
            this.mods = result.mods;
            this.mode = result.mode;
            this.score = result.score;
            this.playerHPSmooth = result.playerHPSmooth;
            this.playerHP = result.playerHP;
            this.accuracy = result.accuracy;

            this.statistics = result.statistics;
            this.maximumStatistics = result.maximumStatistics;

            this.combo = result.combo;
            this.maxCombo = result.maxCombo;

            if (this.maxCombo > 0) {
                const baseUR = this.calculateUR();
                this.unstableRate = baseUR / this.mods.rate;
            }

            if (this.comboPrev > this.maxCombo) {
                this.comboPrev = 0;
            }
            if (
                this.combo < this.comboPrev &&
                this.statistics.miss === this.hitMissPrev
            ) {
                this.hitSB += 1;
            }
            this.hitMissPrev = this.statistics.miss;
            this.comboPrev = this.combo;

            this.updateGrade(menu.objectCount, menu.checksum);
            this.updateStarsAndPerformance();
            this.updateLeaderboard();

            this.game.resetReportCount('gameplay updateState');
        } catch (exc) {
            this.game.reportError(
                'gameplay updateState',
                10,
                ClientType[this.game.client],
                this.game.pid,
                `gameplay updateState`,
                (exc as any).message
            );
            wLogger.debug(
                `%${ClientType[this.game.client]}%`,
                `Error updating gameplay state:`,
                exc
            );
        }
    }

    @measureTime
    updateKeyOverlay() {
        try {
            const result = this.game.memory.keyOverlay(this.mode);
            if (result instanceof Error) throw result;
            if (typeof result === 'string') {
                if (result === '') return;

                wLogger.debug(
                    `%${ClientType[this.game.client]}%`,
                    `Key overlay update not ready:`,
                    result
                );
                return 'not-ready';
            }

            result.forEach((key) => {
                if (key.count < 0 || key.count > 1_000_000) {
                    key.isPressed = false;
                    key.count = 0;
                }
            });

            this.keyOverlay = result;
            this.isKeyOverlayDefaultState = false;

            const keysLine = result.map((key) => key.count).join(':');
            if (this.cachedkeys !== keysLine) {
                wLogger.debug(
                    `%${ClientType[this.game.client]}%`,
                    `Key overlay counts updated:`,
                    keysLine
                );
                this.cachedkeys = keysLine;
            }

            this.game.resetReportCount('gameplay updateKeyOverlay');
        } catch (exc) {
            this.game.reportError(
                'gameplay updateKeyOverlay',
                20,
                ClientType[this.game.client],
                this.game.pid,
                `gameplay updateKeyOverlay`,
                (exc as any).message
            );
            wLogger.debug(
                `%${ClientType[this.game.client]}%`,
                `Error updating key overlay:`,
                exc
            );
        }
    }

    updateHitErrors() {
        try {
            const result = this.game.memory.hitErrors(
                this.previousHitErrorIndex
            );
            if (result instanceof Error) throw result;
            if (typeof result === 'string') {
                if (result === '') return;

                wLogger.debug(
                    `%${ClientType[this.game.client]}%`,
                    `Hit errors update not ready:`,
                    result
                );

                return 'not-ready';
            }

            for (const hit of result.array) {
                this.hitErrors.push(hit);
                this.totalHitErrors += hit;
                this.totalSquares += hit * hit;
            }
            this.previousHitErrorIndex = result.index;

            this.game.resetReportCount('gameplay updateHitErrors');
        } catch (exc) {
            this.game.reportError(
                'gameplay updateHitErrors',
                50,
                ClientType[this.game.client],
                this.game.pid,
                `gameplay updateHitErrors`,
                (exc as any).message
            );
            wLogger.debug(
                `%${ClientType[this.game.client]}%`,
                `Error updating hit errors:`,
                exc
            );
        }
    }

    private calculateUR(): number {
        if (this.hitErrors.length < 1) {
            return 0;
        }

        const average = this.totalHitErrors / this.hitErrors.length;
        const variance =
            this.totalSquares / this.hitErrors.length - average * average;

        return Math.sqrt(Math.max(variance, 0)) * 10;
    }

    /**
     * Caches the maximum score values used to project the best possible accuracy.
     *
     * For lazer this is the weighted maximum base score from `maximumStatistics`;
     * for stable it is the total judgment count from the parsed beatmap.
     */
    private getProjectionBase(checksum: string) {
        const key = `${this.game.client}:${this.mode}:${checksum}:${this.mods.checksum}`;

        if (this.projectionCache.key === key) {
            return this.projectionCache;
        }

        const cache = {
            key,
            lazerBase: 0,
            judgementCount: 0
        };

        if (this.game.client === ClientType.lazer) {
            const max = this.maximumStatistics;

            switch (this.mode) {
                case 0:
                    cache.lazerBase =
                        300 * max.great +
                        150 * max.sliderTailHit +
                        30 * max.largeTickHit +
                        10 * max.smallTickHit;
                    break;
                case 1:
                    cache.lazerBase = 300 * max.great;
                    break;
                case 2:
                    cache.lazerBase =
                        300 * (max.great + max.largeTickHit + max.smallTickHit);
                    break;
                case 3:
                    cache.lazerBase = 305 * max.perfect;
                    break;
            }
        } else {
            const { beatmapPP } = this.game.getServices(['beatmapPP']);
            const maxScore = beatmapPP.maxScore;

            if (maxScore) {
                switch (this.mode) {
                    case 2:
                        cache.judgementCount =
                            maxScore.greats +
                            maxScore.largeTickHits +
                            maxScore.smallTickHits;
                        break;
                    case 3:
                        cache.judgementCount = maxScore.perfects;
                        break;
                }
            }
        }

        if (cache.lazerBase > 0 || cache.judgementCount > 0) {
            this.projectionCache = cache;
        }

        return cache;
    }

    /**
     * Mirrors lazer's `ScoreProcessor.MaximumAccuracy`: keeps the current results
     * and assumes every remaining object is hit with its maximum result.
     *
     * @see https://github.com/ppy/osu/blob/6de01889181489597befc0aa2e6b2477b8cfd571/osu.Game/Rulesets/Scoring/ScoreProcessor.cs#L391-L395
     */
    private calculateLazerMaximumAccuracy(checksum: string): number | null {
        const { lazerBase } = this.getProjectionBase(checksum);

        if (lazerBase <= 0) {
            return null;
        }

        const hits = this.statistics;
        let currentBase = 0;
        let currentMaxBase = 0;

        switch (this.mode) {
            case 0: {
                currentBase =
                    300 * hits.great +
                    100 * hits.ok +
                    50 * hits.meh +
                    150 * hits.sliderTailHit +
                    30 * hits.largeTickHit +
                    10 * hits.smallTickHit;

                const maxTailHits = this.maximumStatistics.sliderTailHit;
                const judgedTails =
                    maxTailHits > 0
                        ? this.getJudgedSliderTails(checksum)
                        : null;
                const correctedTails = judgedTails ?? hits.sliderTailHit;
                const missedTails =
                    judgedTails !== null
                        ? Math.max(0, judgedTails - hits.sliderTailHit)
                        : 0;

                currentMaxBase =
                    300 *
                        (hits.great +
                            hits.ok +
                            hits.meh +
                            Math.max(0, hits.miss - missedTails)) +
                    150 * correctedTails +
                    30 * (hits.largeTickHit + hits.largeTickMiss) +
                    10 * (hits.smallTickHit + hits.smallTickMiss);

                break;
            }
            case 1: {
                currentBase = 300 * hits.great + 150 * hits.ok;
                currentMaxBase = 300 * (hits.great + hits.ok + hits.miss);
                break;
            }
            case 2: {
                const caught = hits.great + hits.ok + hits.meh;
                currentBase = 300 * caught;
                currentMaxBase =
                    300 * (caught + hits.miss + hits.smallTickMiss);
                break;
            }
            case 3: {
                currentBase =
                    305 * hits.perfect +
                    300 * hits.great +
                    200 * hits.good +
                    100 * hits.ok +
                    50 * hits.meh;

                currentMaxBase =
                    305 *
                    (hits.perfect +
                        hits.great +
                        hits.good +
                        hits.ok +
                        hits.meh +
                        hits.miss);

                break;
            }
            default:
                return null;
        }

        return this.projectAccuracy(currentBase, currentMaxBase, lazerBase);
    }

    /**
     * Projects the best possible accuracy for stable mania and catch.
     */
    private calculateStableMaximumAccuracy(checksum: string): number | null {
        const { judgementCount } = this.getProjectionBase(checksum);

        if (judgementCount <= 0) {
            return null;
        }

        const hits = this.statistics;

        if (this.mode === 3) {
            const perfectWeight = this.mods.array.some(
                (mod) => mod.acronym === 'V2'
            )
                ? 61
                : 60;

            const totalHits =
                hits.perfect +
                hits.great +
                hits.good +
                hits.ok +
                hits.meh +
                hits.miss;
            const remaining = Math.max(0, judgementCount - totalHits);

            const numerator =
                perfectWeight * hits.perfect +
                60 * hits.great +
                40 * hits.good +
                20 * hits.ok +
                10 * hits.meh +
                perfectWeight * remaining;
            const denominator = (totalHits + remaining) * perfectWeight;

            if (denominator === 0) {
                return null;
            }

            return (numerator / denominator) * 100;
        }

        const caught = hits.great + hits.ok + hits.meh;
        const totalHits = caught + hits.miss + hits.smallTickMiss;
        const remaining = Math.max(0, judgementCount - totalHits);
        const denominator = totalHits + remaining;

        if (denominator === 0) {
            return null;
        }

        return ((caught + remaining) / denominator) * 100;
    }

    /**
     * Counts slider tails whose end time has already passed.
     *
     * Used by lazer standard projection to distinguish missed tails from tails
     * that have not been judged yet. The sorted end times are cached per beatmap.
     */
    private getJudgedSliderTails(checksum: string): number | null {
        const key = `${checksum}:${this.mode}`;

        if (this.sliderTailCache.key !== key) {
            const { beatmapPP } = this.game.getServices(['beatmapPP']);
            const beatmap = beatmapPP.lazerBeatmap;

            if (!beatmap) {
                return null;
            }

            const endTimes = beatmap.hitObjects
                .filter(
                    (object): object is SlidableObject =>
                        object instanceof SlidableObject
                )
                .map((object) => object.endTime)
                .sort((a, b) => a - b);

            this.sliderTailCache = { key, endTimes };
        }

        const { global } = this.game.getServices(['global']);
        const endTimes = this.sliderTailCache.endTimes;

        let low = 0;
        let high = endTimes.length;

        while (low < high) {
            const middle = (low + high) >> 1;

            if (endTimes[middle] <= global.playTime) {
                low = middle + 1;
            } else {
                high = middle;
            }
        }

        return low;
    }

    /**
     * Slider tails that are already missed and can no longer be recovered.
     * Only meaningful for lazer standard.
     */
    private getMissedSliderTails(checksum: string): number {
        if (
            this.game.client !== ClientType.lazer ||
            this.mode !== 0 ||
            this.maximumStatistics.sliderTailHit <= 0
        ) {
            return 0;
        }

        const judgedTails = this.getJudgedSliderTails(checksum);

        if (judgedTails === null) {
            return 0;
        }

        return Math.max(0, judgedTails - this.statistics.sliderTailHit);
    }

    /**
     * Projects accuracy from the current base score and the maximum score of the
     * remaining objects. `maxBase - currentMaxBase` is the maximum base score
     * still obtainable.
     */
    private projectAccuracy(
        currentBase: number,
        currentMaxBase: number,
        maxBase: number
    ): number {
        if (maxBase <= 0) {
            return this.accuracy;
        }

        const remainingBase = Math.max(0, maxBase - currentMaxBase);
        const accuracy = (currentBase + remainingBase) / maxBase;

        return Math.min(accuracy, 1) * 100;
    }

    /**
     * Computes the best possible final grade from the current judgments.
     *
     * The accuracy-based modes (stable mania/catch and every lazer mode) get a
     * projected `MaximumAccuracy`-style accuracy; stable standard/taiko keep the
     * existing hit-count projection, since their grade is based on 300 ratios.
     */
    private updateGrade(objectCount: number, checksum: string) {
        this.gradeCurrent = calculateGrade({
            isLazer: this.game.client === ClientType.lazer,

            mods: this.mods.array,
            mode: this.mode,
            accuracy: this.accuracy,

            statistics: this.statistics
        });

        let expectedAccuracy = this.accuracy;
        let expectedStatistics: Statistics = this.statistics;

        if (this.game.client === ClientType.lazer) {
            const projected = this.calculateLazerMaximumAccuracy(checksum);

            if (projected !== null) {
                expectedAccuracy = projected;
            }
        } else if (this.mode === 2 || this.mode === 3) {
            const projected = this.calculateStableMaximumAccuracy(checksum);

            if (projected !== null) {
                expectedAccuracy = projected;
            }
        } else {
            expectedStatistics = Object.assign({}, this.statistics, {
                great:
                    this.statistics.great +
                    objectCount -
                    this.statistics.great -
                    this.statistics.ok -
                    this.statistics.meh -
                    this.statistics.miss
            } as Statistics);
        }

        this.gradeExpected = calculateGrade({
            isLazer: this.game.client === ClientType.lazer,

            mods: this.mods.array,
            mode: this.mode,
            accuracy: expectedAccuracy,

            statistics: expectedStatistics
        });
    }

    @measureTime
    private updateLeaderboard() {
        try {
            const result = this.game.memory.leaderboard(this.mode);
            if (result instanceof Error) throw result;

            this.isLeaderboardVisible = result[0];
            this.leaderboardPlayer =
                result[1] || Object.assign({}, defaultLBPlayer);
            this.leaderboardScores = result[2];

            this.game.resetReportCount('gameplay updateLeaderboard');
        } catch (exc) {
            this.game.reportError(
                'gameplay updateLeaderboard',
                10,
                ClientType[this.game.client],
                this.game.pid,
                `gameplay updateLeaderboard`,
                (exc as any).message
            );
            wLogger.debug(
                `%${ClientType[this.game.client]}%`,
                `Error updating leaderboard:`,
                exc
            );
        }
    }

    @measureTime
    private updateStarsAndPerformance() {
        try {
            if (!config.calculatePP) {
                wLogger.debug(
                    `%${ClientType[this.game.client]}%`,
                    `PP calculation disabled`
                );
                return;
            }

            const { global, beatmapPP, menu } = this.game.getServices([
                'global',
                'beatmapPP',
                'menu'
            ]);

            if (!global.gameFolder) {
                wLogger.debug(
                    `%${ClientType[this.game.client]}%`,
                    `Game folder not found, skipping PP calc`
                );
                return;
            }

            const currentBeatmap = beatmapPP.getCurrentBeatmap();
            if (
                !currentBeatmap ||
                !beatmapPP.difficultyAttributes ||
                !beatmapPP.maxScore
            ) {
                wLogger.debug(
                    `%${ClientType[this.game.client]}%`,
                    `Current beatmap unavailable, skipping PP calc`
                );
                return;
            }

            const currentState = `${menu.checksum}:${menu.gamemode}:${this.mods.checksum}:${menu.mp3Length}`;
            const isUpdate = this.previousState !== currentState;

            // update precalculated attributes
            if (isUpdate || !this.gradualPerformance) {
                this.gradualPerformance =
                    currentBeatmap.createGradualDifficulty();

                this.previousState = currentState;
            }

            const timeOffset = global.playTime - this.previousPlayTime;
            if (timeOffset <= 0) {
                if (timeOffset === 0) return;

                // Mostly for lazer replay, correct position on rewind
                this.gradualPerformance =
                    currentBeatmap.createGradualDifficulty();
            }

            const offset = this.gradualPerformance.skipToTime(global.playTime);
            if (offset === 0) return;

            const currDiffAttrs =
                this.gradualPerformance.createDifficultyAttrs();

            const scoreInfo: ScoreInfoData = {
                totalScore: this.score,
                isLegacyScore: this.game.client === ClientType.stable,
                accuracy: 0.0,
                maxCombo: this.maxCombo,
                perfects: this.statistics.perfect,
                greats: this.statistics.great,
                goods: this.statistics.good,
                oks: this.statistics.ok,
                mehs: this.statistics.meh,
                misses: this.statistics.miss,
                sliderEndHits: this.statistics.sliderTailHit,
                smallTickHits: this.statistics.smallTickHit,
                smallTickMisses: this.statistics.smallTickMiss,
                largeTickHits: this.statistics.largeTickHit,
                largeTickMisses: this.statistics.largeTickMiss,
                largeBonuses: this.statistics.largeBonus,
                smallBonuses: this.statistics.smallBonus,
                comboBreaks: this.statistics.comboBreak,
                ignoreHits: this.statistics.ignoreHit,
                ignoreMisses: this.statistics.ignoreMiss
            };
            // Do not trust client accuracy for performance calculation, calculate it based on hit results
            scoreInfo.accuracy =
                this.gradualPerformance.calculateProgressiveAccuracy(scoreInfo);

            const currPerformance = currentBeatmap.calculatePerformance(
                currDiffAttrs,
                scoreInfo
            );

            const currDiff = currDiffAttrs.getData();
            beatmapPP.currAttributes.remainingCombo = Math.max(
                beatmapPP.calculatedMapAttributes.maxCombo - currDiff.maxCombo,
                0
            );
            beatmapPP.updateCurrentAttributes(
                currDiff.stars,
                currPerformance.pp
            );

            beatmapPP.updatePPAttributes('curr', currPerformance);

            const currentFcPerformance = currentBeatmap.calculatePerformance(
                currDiffAttrs,
                calculateCurrentFcScore(currentBeatmap, scoreInfo, currDiff)
            );
            beatmapPP.currAttributes.currentFcPP = currentFcPerformance.pp;

            const maxAchievablePerformance =
                currentBeatmap.calculatePerformance(
                    beatmapPP.difficultyAttributes,
                    calculateMaxAchievableScore(
                        currentBeatmap,
                        this.combo,
                        scoreInfo,
                        currDiff,
                        beatmapPP.maxScore,
                        beatmapPP.difficultyAttributes.getData(),
                        this.getMissedSliderTails(menu.checksum)
                    )
                );

            beatmapPP.currAttributes.maxAchievable =
                maxAchievablePerformance.pp;

            const fcPerformance = currentBeatmap.calculatePerformance(
                beatmapPP.difficultyAttributes,
                calculateFcScore(
                    currentBeatmap,
                    scoreInfo,
                    currDiff,
                    beatmapPP.maxScore
                )
            );
            beatmapPP.currAttributes.fcPP = fcPerformance.pp;
            beatmapPP.updatePPAttributes('fc', fcPerformance);

            this.previousPlayTime = global.playTime;

            this.game.resetReportCount('gameplay updateStarsAndPerformance');
        } catch (exc) {
            this.game.reportError(
                'gameplay updateStarsAndPerformance',
                10,
                ClientType[this.game.client],
                this.game.pid,
                `gameplay updateStarsAndPerformance`,
                (exc as any).message
            );
            wLogger.debug(
                `%${ClientType[this.game.client]}%`,
                `Error in PP calculation loop:`,
                exc
            );
        }
    }
}
