import {
  CheckCircle2,
  Lightbulb,
  XCircle,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { isTextQuestionType } from '@/features/practice/helpers';
import type { PracticeReviewItem } from '@/features/practice/types';
import { cn } from '@/lib/utils/cn';

export function PracticeReviewList({ items }: { items: PracticeReviewItem[] }) {
  if (items.length === 0) {
    return (
      <p className="rounded-md border border-border bg-white px-3 py-2 text-sm text-muted-foreground">
        Bu mashqda savollar topilmadi.
      </p>
    );
  }

  return (
    <ol className="space-y-3">
      {items.map((item, index) => {
        const textMode = isTextQuestionType(item.question_type);
        return (
          <li key={item.question_id}>
            <Card className="p-5">
              <div className="flex items-start gap-3">
                <span
                  className={cn(
                    'flex size-7 shrink-0 items-center justify-center rounded-full text-white',
                    item.is_correct ? 'bg-success' : 'bg-danger',
                  )}
                >
                  {item.is_correct ? (
                    <CheckCircle2 className="size-4" aria-hidden="true" />
                  ) : (
                    <XCircle className="size-4" aria-hidden="true" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium leading-6 text-navy">
                    {index + 1}. {item.prompt}
                  </p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {item.points} / {item.max_points} ball
                  </p>

                  {textMode ? (
                    <div className="mt-3 space-y-1.5 text-sm">
                      <p className="text-navy">
                        <span className="text-muted-foreground">Javobingiz: </span>
                        {item.answer_text?.trim() || '—'}
                      </p>
                      <p className="text-success">
                        <span className="text-muted-foreground">To‘g‘ri javob: </span>
                        {item.correct_option_ids.join(', ') || '—'}
                      </p>
                    </div>
                  ) : (
                    <ul className="mt-3 space-y-1.5">
                      {item.options.map((option) => {
                        const isCorrect = item.correct_option_ids.includes(option.id);
                        const isSelected = item.selected_option_ids.includes(option.id);
                        return (
                          <li
                            key={option.id}
                            className={cn(
                              'flex items-start gap-2 rounded-md border px-2.5 py-2 text-sm',
                              isCorrect
                                ? 'border-success/30 bg-success/5 text-navy'
                                : isSelected
                                  ? 'border-danger/30 bg-danger/5 text-navy'
                                  : 'border-border bg-white text-muted-foreground',
                            )}
                          >
                            <span className="mt-0.5 font-semibold uppercase">{option.id}</span>
                            <span className="min-w-0 flex-1">{option.text}</span>
                            {isCorrect ? (
                              <Badge variant="success" className="shrink-0">
                                To‘g‘ri
                              </Badge>
                            ) : isSelected ? (
                              <Badge variant="danger" className="shrink-0">
                                Siz tanladingiz
                              </Badge>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  {item.explanation ? (
                    <div className="mt-3 flex items-start gap-2 rounded-md bg-mist/60 px-3 py-2">
                      <Lightbulb className="mt-0.5 size-4 shrink-0 text-gold" aria-hidden="true" />
                      <p className="text-xs leading-5 text-muted-foreground">{item.explanation}</p>
                    </div>
                  ) : null}
                </div>
              </div>
            </Card>
          </li>
        );
      })}
    </ol>
  );
}
