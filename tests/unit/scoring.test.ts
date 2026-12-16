import { describe, expect, it } from 'vitest';

import {
  bandToPercentage,
  combineCriteria,
  DEFAULT_LEVEL_BANDS,
  levelFromPercentage,
  parseLevelBands,
  scoreAttempt,
  scoreQuestion,
} from '@/lib/scoring';
import type { ScorableQuestion } from '@/lib/scoring';

const mcq = (overrides: Partial<ScorableQuestion> = {}): ScorableQuestion => ({
  id: 'q1',
  question_type: 'multiple_choice',
  correct_option_ids: ['b'],
  points: 1,
  ...overrides,
});

describe('scoreQuestion', () => {
  it('scores an exact multiple-choice match', () => {
    const result = scoreQuestion(mcq(), {
      contentId: 'q1',
      selectedOptionIds: ['b'],
      answerText: null,
    });
    expect(result.isCorrect).toBe(true);
    expect(result.points).toBe(1);
  });

  it('rejects an incorrect option', () => {
    const result = scoreQuestion(mcq(), {
      contentId: 'q1',
      selectedOptionIds: ['a'],
      answerText: null,
    });
    expect(result.isCorrect).toBe(false);
    expect(result.points).toBe(0);
  });

  it('requires the full selection for multi-answer questions', () => {
    const question = mcq({ correct_option_ids: ['a', 'c'] });
    expect(
      scoreQuestion(question, { contentId: 'q1', selectedOptionIds: ['a'], answerText: null })
        .isCorrect,
    ).toBe(false);
    expect(
      scoreQuestion(question, {
        contentId: 'q1',
        selectedOptionIds: ['c', 'a'],
        answerText: null,
      }).isCorrect,
    ).toBe(true);
  });

  it('treats an empty answer as unanswered', () => {
    const result = scoreQuestion(mcq(), {
      contentId: 'q1',
      selectedOptionIds: [],
      answerText: '',
    });
    expect(result.answered).toBe(false);
    expect(result.points).toBe(0);
  });

  it('matches gap-fill answers case and punctuation insensitively', () => {
    const question = mcq({
      question_type: 'gap_fill',
      correct_option_ids: ['laboratory'],
    });
    expect(
      scoreQuestion(question, {
        contentId: 'q1',
        selectedOptionIds: [],
        answerText: '  Laboratory. ',
      }).isCorrect,
    ).toBe(true);
  });

  it('accepts any of several accepted gap-fill spellings', () => {
    const question = mcq({ question_type: 'short_answer', correct_option_ids: ['third', '3'] });
    expect(
      scoreQuestion(question, { contentId: 'q1', selectedOptionIds: [], answerText: '3' })
        .isCorrect,
    ).toBe(true);
    expect(
      scoreQuestion(question, { contentId: 'q1', selectedOptionIds: [], answerText: 'third' })
        .isCorrect,
    ).toBe(true);
    expect(
      scoreQuestion(question, { contentId: 'q1', selectedOptionIds: [], answerText: 'second' })
        .isCorrect,
    ).toBe(false);
  });
});

describe('scoreAttempt', () => {
  it('aggregates raw score, percentage and counters', () => {
    const questions = [
      mcq({ id: 'q1', correct_option_ids: ['a'] }),
      mcq({ id: 'q2', correct_option_ids: ['b'] }),
      mcq({ id: 'q3', correct_option_ids: ['c'] }),
    ];
    const result = scoreAttempt(questions, [
      { contentId: 'q1', selectedOptionIds: ['a'], answerText: null },
      { contentId: 'q2', selectedOptionIds: ['x'], answerText: null },
    ]);
    expect(result.rawScore).toBe(1);
    expect(result.maxScore).toBe(3);
    expect(result.correct).toBe(1);
    expect(result.incorrect).toBe(1);
    expect(result.unanswered).toBe(1);
    expect(result.percentage).toBeCloseTo(33.3, 1);
  });

  it('returns zero for an empty attempt', () => {
    const result = scoreAttempt([], []);
    expect(result.rawScore).toBe(0);
    expect(result.percentage).toBe(0);
  });
});

describe('levelFromPercentage', () => {
  it('maps percentages onto the default internal bands', () => {
    expect(levelFromPercentage(0)).toBe('A1');
    expect(levelFromPercentage(40)).toBe('A2');
    expect(levelFromPercentage(55)).toBe('B1');
    expect(levelFromPercentage(70)).toBe('B2');
    expect(levelFromPercentage(85)).toBe('C1');
    expect(levelFromPercentage(95)).toBe('C2');
  });

  it('handles null and out-of-range values safely', () => {
    expect(levelFromPercentage(null)).toBe('A1');
    expect(levelFromPercentage(150)).toBe('C2');
    expect(levelFromPercentage(-5)).toBe('A1');
  });

  it('honours administrator-provided bands', () => {
    expect(
      levelFromPercentage(70, [
        { min: 0, level: 'A1' },
        { min: 70, level: 'C1' },
      ]),
    ).toBe('C1');
  });

  it('parses settings payloads and falls back on invalid input', () => {
    expect(parseLevelBands({ bands: [{ min: 0, level: 'B1' }] })).toEqual([
      { min: 0, level: 'B1' },
    ]);
    expect(parseLevelBands(null)).toEqual(DEFAULT_LEVEL_BANDS);
    expect(parseLevelBands({ bands: [{ min: 'x', level: 'B1' }] })).toEqual(DEFAULT_LEVEL_BANDS);
  });
});

describe('combineCriteria', () => {
  const rubrics = [
    { code: 'task', weight: 0.5, maxBand: 9 },
    { code: 'grammar', weight: 0.5, maxBand: 9 },
  ];

  it('computes a weighted band', () => {
    const result = combineCriteria(
      [
        { code: 'task', band: 6 },
        { code: 'grammar', band: 8 },
      ],
      rubrics,
    );
    expect(result.overallBand).toBe(7);
    expect(result.valid).toBe(true);
  });

  it('reports missing criteria instead of guessing', () => {
    const result = combineCriteria([{ code: 'task', band: 6 }], rubrics);
    expect(result.valid).toBe(false);
    expect(result.missingCodes).toEqual(['grammar']);
    expect(result.overallBand).toBe(6);
  });

  it('clamps bands to the rubric maximum', () => {
    const result = combineCriteria(
      [
        { code: 'task', band: 20 },
        { code: 'grammar', band: 9 },
      ],
      rubrics,
    );
    expect(result.overallBand).toBe(9);
  });

  it('rounds to the nearest half band', () => {
    const result = combineCriteria(
      [
        { code: 'task', band: 6 },
        { code: 'grammar', band: 7 },
      ],
      rubrics,
    );
    expect(result.overallBand).toBe(6.5);
  });
});

describe('bandToPercentage', () => {
  it('maps bands to the internal percentage scale', () => {
    expect(bandToPercentage(9)).toBe(100);
    expect(bandToPercentage(4.5)).toBe(50);
    expect(bandToPercentage(0)).toBe(0);
  });
});
