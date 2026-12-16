'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  BookOpen,
  CheckCircle2,
  Clock,
  FileCheck2,
  Headphones,
  Languages,
  Mic,
  PenLine,
  PlayCircle,
  RefreshCw,
  SkipForward,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  completePlanTaskAction,
  startPlanTaskAction,
} from '@/features/planner/actions';
import { translate } from '@/lib/i18n';
import { cn } from '@/lib/utils/cn';

export interface PlanTaskView {
  id: string;
  activity_type: string;
  skill: string | null;
  title: string;
  description: string | null;
  duration_minutes: number;
  priority: number;
  sort_order: number;
  status: string;
  content_type: string | null;
  content_id: string | null;
  start_time: string | null;
  actual_minutes: number | null;
}

function TaskIcon({ task }: { task: PlanTaskView }) {
  const className = 'size-4';
  if (task.activity_type === 'vocabulary_new' || task.activity_type === 'vocabulary_review') {
    return <Languages className={className} aria-hidden="true" />;
  }
  if (task.activity_type === 'revision') return <RefreshCw className={className} aria-hidden="true" />;
  if (task.activity_type === 'mock_exam') return <FileCheck2 className={className} aria-hidden="true" />;

  switch (task.skill) {
    case 'reading':
      return <BookOpen className={className} aria-hidden="true" />;
    case 'listening':
      return <Headphones className={className} aria-hidden="true" />;
    case 'writing':
      return <PenLine className={className} aria-hidden="true" />;
    case 'speaking':
      return <Mic className={className} aria-hidden="true" />;
    default:
      return <Clock className={className} aria-hidden="true" />;
  }
}

function contentHref(task: PlanTaskView): string | null {
  if (task.activity_type === 'vocabulary_new' || task.activity_type === 'vocabulary_review') {
    return '/vocabulary';
  }
  if (task.activity_type === 'revision' || !task.content_type || !task.content_id) return null;

  switch (task.content_type) {
    case 'reading_passage':
      return `/reading/${task.content_id}`;
    case 'listening_material':
      return `/listening/${task.content_id}`;
    case 'writing_task':
      return `/writing/${task.content_id}`;
    case 'speaking_prompt':
      return `/speaking/${task.content_id}`;
    case 'mock_exam':
      return `/mock-exams/${task.content_id}`;
    default:
      return null;
  }
}

export function PlanTaskList({ tasks }: { tasks: PlanTaskView[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(
    taskId: string,
    action: () => Promise<{ ok?: boolean; error?: string }>,
  ) {
    setBusy(taskId);
    setError(null);
    const result = await action();
    if (result.error) setError(result.error);
    else router.refresh();
    setBusy(null);
  }

  return (
    <div className="space-y-3">
      {error ? (
        <p role="alert" className="rounded-md border border-danger/20 bg-danger/5 px-3 py-2 text-sm text-danger">
          {error}
        </p>
      ) : null}

      {tasks.map((task) => {
        const href = contentHref(task);
        const isBusy = busy === task.id;
        const isDone = task.status === 'completed';
        const isSkipped = task.status === 'skipped';

        return (
          <Card
            key={task.id}
            className={cn(
              'p-4 transition-opacity sm:p-5',
              (isDone || isSkipped) && 'opacity-75',
            )}
          >
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
              <div
                className={cn(
                  'flex size-10 shrink-0 items-center justify-center rounded-md',
                  isDone ? 'bg-success/10 text-success' : 'bg-mist text-navy',
                )}
              >
                {isDone ? (
                  <CheckCircle2 className="size-4" aria-hidden="true" />
                ) : (
                  <TaskIcon task={task} />
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className={cn('text-sm font-medium text-navy', isDone && 'line-through')}>
                    {task.title}
                  </h3>
                  {task.priority >= 0.25 ? (
                    <Badge variant="gold">{translate('plan.priority')}</Badge>
                  ) : null}
                  {isDone ? <Badge variant="success">Bajarildi</Badge> : null}
                  {isSkipped ? <Badge variant="muted">O‘tkazildi</Badge> : null}
                  {task.status === 'in_progress' ? <Badge variant="blue">Boshlangan</Badge> : null}
                </div>
                {task.description ? (
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">{task.description}</p>
                ) : null}
                <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <Clock className="size-3.5" aria-hidden="true" />
                    {task.duration_minutes} daqiqa
                    {isDone && task.actual_minutes ? ` · ${task.actual_minutes} daqiqa sarflandi` : ''}
                  </span>
                  {task.start_time ? <span>Boshlanish: {task.start_time.slice(0, 5)}</span> : null}
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-stretch">
                {href && !isDone && !isSkipped ? (
                  <Button asChild size="sm" variant="outline">
                    <Link href={href}>
                      <PlayCircle className="size-4" aria-hidden="true" />
                      {task.status === 'in_progress' ? 'Davom etish' : 'Ochish'}
                    </Link>
                  </Button>
                ) : null}

                {!isDone && !isSkipped ? (
                  <>
                    {task.status === 'pending' ? (
                      <Button
                        size="sm"
                        variant="subtle"
                        disabled={isBusy}
                        onClick={() => void run(task.id, () => startPlanTaskAction(task.id))}
                      >
                        {translate('plan.markInProgress')}
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      loading={isBusy}
                      onClick={() =>
                        void run(task.id, () =>
                          completePlanTaskAction({ taskId: task.id, status: 'completed' }),
                        )
                      }
                    >
                      <CheckCircle2 className="size-4" aria-hidden="true" />
                      {translate('plan.markComplete')}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={isBusy}
                      onClick={() =>
                        void run(task.id, () =>
                          completePlanTaskAction({ taskId: task.id, status: 'skipped' }),
                        )
                      }
                    >
                      <SkipForward className="size-4" aria-hidden="true" />
                      {translate('plan.skip')}
                    </Button>
                  </>
                ) : null}
              </div>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
