'use client';

import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils/cn';
import type { DiagnosticAnswerValue, DiagnosticQuestionView } from '@/features/diagnostic/types';

const TYPE_LABELS: Record<string, string> = {
  multiple_choice: 'Bitta javob',
  true_false_not_given: 'To‘g‘ri / Noto‘g‘ri / Berilmagan',
  matching: 'Moslashtiring',
  gap_fill: 'Bo‘sh joyni to‘ldiring',
  short_answer: 'Qisqa javob',
};

export function QuestionCard({
  question,
  index,
  value,
  onChange,
}: {
  question: DiagnosticQuestionView;
  index: number;
  value: DiagnosticAnswerValue;
  onChange: (next: DiagnosticAnswerValue) => void;
}) {
  const isChoice =
    question.questionType === 'multiple_choice' ||
    question.questionType === 'true_false_not_given' ||
    (question.questionType === 'matching' && question.options.length > 0);

  return (
    <fieldset className="rounded-lg border border-border bg-white p-4 sm:p-5">
      <legend className="sr-only">
        {index + 1}-savol: {question.prompt}
      </legend>

      <div className="flex items-start justify-between gap-4">
        <p className="text-sm font-medium leading-6 text-navy">
          <span className="mr-2 inline-flex size-5 items-center justify-center rounded-full bg-navy text-[11px] font-semibold text-white">
            {index + 1}
          </span>
          {question.prompt}
        </p>
        <Badge variant="outline" className="shrink-0 text-[10px]">
          {question.points} ball
        </Badge>
      </div>

      <p className="mt-1 text-xs text-muted-foreground">
        {TYPE_LABELS[question.questionType] ?? 'Javob'}
      </p>

      {isChoice ? (
        <div className="mt-3 space-y-2">
          {question.options.map((option) => {
            const checked = value.selectedOptionIds.includes(option.id);
            return (
              <label
                key={option.id}
                className={cn(
                  'flex cursor-pointer items-start gap-3 rounded-md border px-3 py-2.5 text-sm transition-colors',
                  checked
                    ? 'border-academic bg-academic/5 text-navy'
                    : 'border-border bg-white text-navy/80 hover:border-academic/40',
                )}
              >
                <input
                  type="radio"
                  name={`question-${question.id}`}
                  value={option.id}
                  checked={checked}
                  onChange={() => onChange({ ...value, selectedOptionIds: [option.id], answerText: '' })}
                  className="mt-1 size-4 accent-[#274C77]"
                />
                <span className="leading-5">{option.text}</span>
              </label>
            );
          })}
        </div>
      ) : null}

      {question.questionType === 'gap_fill' || question.questionType === 'short_answer' ? (
        <div className="mt-3">
          <Input
            value={value.answerText}
            onChange={(event) => onChange({ ...value, answerText: event.target.value, selectedOptionIds: [] })}
            placeholder="Javobingizni yozing"
            aria-label={`${index + 1}-savolga javob`}
            maxLength={600}
          />
          <p className="mt-1 text-xs text-muted-foreground">Bitta so‘z yoki qisqa ibora.</p>
        </div>
      ) : null}
    </fieldset>
  );
}
