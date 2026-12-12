import type {
    DifficultyAttrsData,
    PlayBeatmap,
    ScoreInfoData
} from '@tosuapp/lazer-calculator-prebuilt';

/**
 * Calculate the maximum achievable score based on current score.
 * @param beatmap Current beatmap.
 * @param combo Current combo count.
 * @param current Current score data.
 * @param curDiff Current difficulty attributes.
 * @param max Maximum possible score.
 * @param beatmapDiff Current beatmap difficulty attributes.
 * @param missedSliderTails Slider tails that are already missed and cannot be recovered.
 */
export function calculateMaxAchievableScore(
    beatmap: PlayBeatmap,
    combo: number,
    current: ScoreInfoData,
    curDiff: DifficultyAttrsData,
    max: ScoreInfoData,
    beatmapDiff: DifficultyAttrsData,
    missedSliderTails = 0
): ScoreInfoData {
    const score = populateMaxHits(beatmap.mode, current, curDiff, max);
    if (beatmap.mode === 0 && missedSliderTails > 0) {
        const tails = Math.min(missedSliderTails, current.misses);
        score.greats += tails;
        score.misses -= tails;
    }
    // Calculate max achievable combo using current max combo or current combo plus remaining combo
    const remainingCombo = max.maxCombo - curDiff.maxCombo;
    score.maxCombo = Math.max(score.maxCombo, combo + remainingCombo);

    // If the current score is a legacy score and std, calculate the max achievable score.
    // This is required because std pp calculation uses legacy score values for miss estimation.
    // See https://osu.ppy.sh/wiki/en/Gameplay/Score/ScoreV1/osu%21 for formula reference.
    // Approximates the legacy ScoreV1 total score; a proper implementation needs a
    // port of osu!'s OsuLegacyScoreSimulator.
    if (current.isLegacyScore && beatmap.mode === 0) {
        // Combo multiplier sum base in remaining section.
        const comboMultiplierBase =
            Math.max(curDiff.maxCombo - 1, 0) +
            Math.max(max.maxCombo - 1, 0) -
            1;

        // Adjusted combo multiplier sum base in remaining section adding current combo.
        const adjustedComboMultiplierBase =
            Math.max(combo - 1, 0) * 2 + remainingCombo - 1;

        const remainingAccScore =
            stdMaxAccScore(beatmapDiff) - stdMaxAccScore(curDiff);
        const remainingComboScore =
            (beatmapDiff.maximumLegacyComboScore -
                curDiff.maximumLegacyComboScore) *
            (adjustedComboMultiplierBase / comboMultiplierBase);

        score.totalScore += remainingAccScore + remainingComboScore;
    }

    score.accuracy = beatmap.calculateAccuracy(score);
    return score;
}

/**
 * Calculate a full combo score based on current score.
 * @param beatmap Current beatmap.
 * @param current Current score data.
 * @param curDiff Current difficulty attributes.
 * @param max Maximum possible score.
 */
export function calculateFcScore(
    beatmap: PlayBeatmap,
    current: ScoreInfoData,
    curDiff: DifficultyAttrsData,
    max: ScoreInfoData
): ScoreInfoData {
    const score = populateMaxHits(beatmap.mode, current, curDiff, max);
    score.maxCombo = max.maxCombo;

    // Remove misses and replace to max hit.
    setMaxHit(
        beatmap.mode,
        score,
        getMaxHit(beatmap.mode, score) + current.misses + current.comboBreaks
    );
    score.comboBreaks = 0;
    score.misses = 0;

    // Full combo scores doesn't have large tick and slider end misses.
    score.largeTickHits = max.largeTickHits;
    score.largeTickMisses = 0;
    score.sliderEndHits = max.sliderEndHits;

    score.accuracy = beatmap.calculateAccuracy(score);
    return score;
}

/**
 * Calculate the score for the map as it stands now, assuming no misses and
 * full combo for every object played so far. Objects after the current
 * progress are ignored. This is StreamCompanion's live `noChokePp`.
 * @param beatmap Current beatmap.
 * @param current Current score data.
 * @param curDiff Difficulty attributes of the objects played so far.
 */
export function calculateCurrentFcScore(
    beatmap: PlayBeatmap,
    current: ScoreInfoData,
    curDiff: DifficultyAttrsData
): ScoreInfoData {
    const score = { ...current };

    score.maxCombo = curDiff.maxCombo;

    // Remove misses and combo breaks, replacing them with maximum hits.
    setMaxHit(
        beatmap.mode,
        score,
        getMaxHit(beatmap.mode, score) + current.misses + current.comboBreaks
    );
    score.comboBreaks = 0;
    score.misses = 0;

    // Assume every slider and tick played so far was hit.
    score.sliderEndHits = curDiff.nSliders;
    score.largeTickHits += current.largeTickMisses;
    score.largeTickMisses = 0;
    score.smallTickHits += current.smallTickMisses;
    score.smallTickMisses = 0;

    score.accuracy = beatmap.calculateAccuracy(score);
    return score;
}

/**
 * Populate the remaining maximum hit results for the current beatmap
 * @param mode Current game mode.
 * @param current Current score data.
 * @param curDiff Current difficulty attributes.
 * @param max Maximum possible score.
 */
function populateMaxHits(
    mode: number,
    current: ScoreInfoData,
    curDiff: DifficultyAttrsData,
    max: ScoreInfoData
): ScoreInfoData {
    const score = {
        ...current,
        largeTickHits: max.largeTickHits - current.largeTickMisses,

        // Calculate max archivable slider end hits based on difference between max and current hits
        sliderEndHits:
            max.sliderEndHits - (curDiff.nSliders - current.sliderEndHits),

        // Small hit ticks doesn't affect combo but only accuracy.
        smallTickHits: max.smallTickHits - current.smallTickMisses
    };
    setMaxHit(
        mode,
        score,
        getMaxHit(mode, max) -
            (mode === 3 ? current.greats : 0) -
            current.goods -
            current.oks -
            current.mehs -
            current.misses
    );

    return score;
}

function setMaxHit(mode: number, score: ScoreInfoData, count: number) {
    switch (mode) {
        // osu!mania
        case 3:
            score.perfects = count;
            break;

        // osu!standard, osu!taiko, osu!catch
        default:
            score.greats = count;
            break;
    }
}

function getMaxHit(mode: number, score: ScoreInfoData) {
    switch (mode) {
        // osu!mania
        case 3:
            return score.perfects;

        // osu!standard, osu!taiko, osu!catch
        default:
            return score.greats;
    }
}

/**
 * Approximate the accuracy portion of osu!'s legacy ScoreV1 total score.
 * The returned value doesn't include bonus scores and is only used to project
 * max achievable legacy scores. A proper implementation needs a port of osu!'s
 * OsuLegacyScoreSimulator.
 */
function stdMaxAccScore(diff: DifficultyAttrsData): number {
    return (
        (diff.nCircles + diff.nSliders + diff.nSpinners) *
        (300 + diff.nestedScorePerObject)
    );
}
