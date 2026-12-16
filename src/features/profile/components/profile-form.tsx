'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, CheckCircle2, Save } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { updateProfileAction } from '@/features/profile/actions';
import { translate } from '@/lib/i18n';
import type { CefrLevel } from '@/types/domain';

const CEFR_LEVELS: CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

const SELECT_CLASS =
  'flex h-10 w-full rounded-md border border-input bg-card px-3 py-2 text-sm text-navy shadow-sm transition-colors focus-visible:border-academic focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-60';

interface ProfileFormProps {
  initialFullName: string;
  initialTargetLevel: CefrLevel;
  initialExamDate: string | null;
  initialWeeklyGoalMinutes: number;
}

/** Student profile form: display name and deterministic study targets. */
export function ProfileForm({
  initialFullName,
  initialTargetLevel,
  initialExamDate,
  initialWeeklyGoalMinutes,
}: ProfileFormProps) {
  const router = useRouter();
  const [fullName, setFullName] = useState(initialFullName);
  const [targetLevel, setTargetLevel] = useState<CefrLevel>(initialTargetLevel);
  const [examDate, setExamDate] = useState(initialExamDate ?? '');
  const [weeklyGoalMinutes, setWeeklyGoalMinutes] = useState<number>(initialWeeklyGoalMinutes);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (saving) return;
    setSaved(false);
    setError(null);

    if (fullName.trim().length < 2) {
      setError(translate('profile.fullNameRequired'));
      return;
    }
    const goal = Number(weeklyGoalMinutes);
    if (!Number.isFinite(goal) || goal < 0 || goal > 3000) {
      setError(translate('errors.validationError'));
      return;
    }

    setSaving(true);
    try {
      const result = await updateProfileAction({
        fullName: fullName.trim(),
        targetLevel,
        examDate: examDate || undefined,
        weeklyGoalMinutes: Math.round(goal),
      });
      if (!result.ok) {
        setError(
          result.error === 'invalid'
            ? translate('errors.validationError')
            : translate('errors.generic'),
        );
        return;
      }
      setSaved(true);
      router.refresh();
    } catch {
      setError(translate('errors.generic'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-danger/20 bg-danger/5 px-3 py-2.5 text-sm text-danger"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}
      {saved ? (
        <div
          role="status"
          className="flex items-start gap-2 rounded-md border border-success/25 bg-success/5 px-3 py-2.5 text-sm text-success"
        >
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span className="font-medium">{translate('profile.updated')}</span>
        </div>
      ) : null}

      <Card className="space-y-4 p-5 sm:p-6">
        <h2 className="text-base font-semibold text-navy">{translate('profile.details')}</h2>
        <div className="space-y-2">
          <Label htmlFor="profile-full-name">
            {translate('profile.fullName')} <span className="text-danger">*</span>
          </Label>
          <Input
            id="profile-full-name"
            value={fullName}
            onChange={(event) => {
              setFullName(event.target.value);
              setSaved(false);
            }}
            maxLength={120}
            autoComplete="name"
            disabled={saving}
          />
        </div>
      </Card>

      <Card className="space-y-4 p-5 sm:p-6">
        <h2 className="text-base font-semibold text-navy">{translate('profile.goals')}</h2>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="profile-target-level">{translate('profile.targetLevel')}</Label>
            <select
              id="profile-target-level"
              value={targetLevel}
              onChange={(event) => {
                setTargetLevel(event.target.value as CefrLevel);
                setSaved(false);
              }}
              disabled={saving}
              className={SELECT_CLASS}
            >
              {CEFR_LEVELS.map((level) => (
                <option key={level} value={level}>
                  {level}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="profile-exam-date">{translate('profile.examDate')}</Label>
            <Input
              id="profile-exam-date"
              type="date"
              value={examDate}
              onChange={(event) => {
                setExamDate(event.target.value);
                setSaved(false);
              }}
              disabled={saving}
            />
            <p className="text-xs leading-5 text-muted-foreground">
              {translate('profile.examDateHelp')}
            </p>
          </div>

          <div className="space-y-2 sm:col-span-2 sm:max-w-xs">
            <Label htmlFor="profile-weekly-goal">{translate('profile.weeklyGoal')}</Label>
            <Input
              id="profile-weekly-goal"
              type="number"
              min={0}
              max={3000}
              step={15}
              value={weeklyGoalMinutes}
              onChange={(event) => {
                setWeeklyGoalMinutes(Number(event.target.value));
                setSaved(false);
              }}
              disabled={saving}
              className="tabular-nums"
            />
            <p className="text-xs leading-5 text-muted-foreground">
              {translate('profile.weeklyGoalHelp')}
            </p>
          </div>
        </div>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" loading={saving} disabled={saving} className="sm:min-w-44">
          {!saving ? <Save className="size-4" aria-hidden="true" /> : null}
          {saving ? translate('profile.saving') : translate('profile.updateProfile')}
        </Button>
      </div>
    </form>
  );
}
