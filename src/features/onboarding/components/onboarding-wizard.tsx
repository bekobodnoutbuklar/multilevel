'use client';

import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, ArrowLeft, ArrowRight, Check, Clock, Target } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { completeOnboardingAction } from '@/features/onboarding/actions';
import { translate } from '@/lib/i18n';
import { WEEKDAYS, formatMinutes } from '@/lib/utils/date';
import { cn } from '@/lib/utils/cn';
import {
  CEFR_LEVELS,
  onboardingSchema,
  type OnboardingInput,
} from '@/lib/validation/onboarding';

const STEPS = [
  { key: 'goals', title: translate('onboarding.stepGoals'), hint: 'Daraja va imtihon sanasi' },
  { key: 'time', title: translate('onboarding.stepAvailability'), hint: 'Kunlik vaqt' },
  { key: 'style', title: translate('onboarding.stepPersonality'), hint: 'Muloqot ohangi' },
] as const;

const MINUTE_OPTIONS = [15, 30, 45, 60, 90, 120, 150, 180, 240];
const GOAL_OPTIONS = [60, 90, 120, 150, 180, 210, 240, 300, 360, 420, 480, 600, 720, 900, 1200];

const PERSONALITY_OPTIONS = [
  {
    value: 'kind',
    title: translate('onboarding.personalityKind'),
    description: translate('onboarding.personalityKindDesc'),
  },
  {
    value: 'serious',
    title: translate('onboarding.personalitySerious'),
    description: translate('onboarding.personalitySeriousDesc'),
  },
  {
    value: 'cheerful',
    title: translate('onboarding.personalityCheerful'),
    description: translate('onboarding.personalityCheerfulDesc'),
  },
] as const;

export function OnboardingWizard({
  defaultValues,
  fullName,
}: {
  defaultValues: OnboardingInput;
  fullName: string;
}) {
  const [step, setStep] = useState(0);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    control,
    register,
    handleSubmit,
    trigger,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<OnboardingInput>({
    resolver: zodResolver(onboardingSchema),
    mode: 'onTouched',
    defaultValues,
  });

  const availability = useWatch({ control, name: 'availability' });
  const capacity = availability
    .filter((day) => day?.isAvailable)
    .reduce((sum, day) => sum + (Number(day?.minutes) || 0), 0);
  const goal = useWatch({ control, name: 'weeklyGoalMinutes' });
  const selfLevel = useWatch({ control, name: 'selfAssessedLevel' });
  const targetLevel = useWatch({ control, name: 'targetLevel' });
  const goalExceedsCapacity = Number(goal) > capacity;

  async function goNext() {
    const fields =
      step === 0
        ? (['selfAssessedLevel', 'targetLevel', 'examDate', 'weeklyGoalMinutes'] as const)
        : step === 1
          ? (['availability'] as const)
          : ([] as const);
    const valid = await trigger(fields);
    if (valid) setStep((current) => Math.min(current + 1, STEPS.length - 1));
  }

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    const result = await completeOnboardingAction(values);
    if (!result) return;

    if (result.error) setServerError(result.error);

    if (result.fieldErrors) {
      let targetStep = step;
      for (const [key, message] of Object.entries(result.fieldErrors)) {
        if (key.startsWith('availability')) targetStep = 1;
        else if (key === 'personalityMode' || key === 'reminderTime') targetStep = 2;
        else if (
          key === 'weeklyGoalMinutes' ||
          key === 'selfAssessedLevel' ||
          key === 'targetLevel' ||
          key === 'examDate'
        ) {
          targetStep = 0;
        }
        setError(key as keyof OnboardingInput, { type: 'server', message });
      }
      setStep(targetStep);
    }
  });

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gold">
          {translate('onboarding.title')}
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-navy sm:text-3xl">
          {fullName ? `${fullName}, tayyorgarlikni sozlaymiz` : translate('onboarding.title')}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">{translate('onboarding.subtitle')}</p>
      </header>

      <ol className="grid grid-cols-3 gap-2" aria-label="Sozlash qadamlari">
        {STEPS.map((item, index) => {
          const state = index < step ? 'done' : index === step ? 'current' : 'upcoming';
          return (
            <li key={item.key} className="min-w-0">
              <div
                className={cn(
                  'flex items-center gap-2 rounded-md border px-3 py-2 text-xs font-medium',
                  state === 'current' && 'border-academic bg-academic/5 text-academic',
                  state === 'done' && 'border-success/30 bg-success/5 text-success',
                  state === 'upcoming' && 'border-border bg-white text-muted-foreground',
                )}
                aria-current={state === 'current' ? 'step' : undefined}
              >
                <span
                  className={cn(
                    'flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold',
                    state === 'current' && 'bg-academic text-white',
                    state === 'done' && 'bg-success text-white',
                    state === 'upcoming' && 'bg-mist text-muted-foreground',
                  )}
                >
                  {state === 'done' ? <Check className="size-3" aria-hidden="true" /> : index + 1}
                </span>
                <span className="truncate">{item.title}</span>
              </div>
            </li>
          );
        })}
      </ol>

      <Card className="p-5 sm:p-7">
        <form onSubmit={onSubmit} noValidate>
          {serverError ? (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2 rounded-md border border-danger/20 bg-danger/5 px-3 py-2 text-sm text-danger"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{serverError}</span>
            </div>
          ) : null}

          {step === 0 ? (
            <fieldset className="space-y-5">
              <legend className="sr-only">{STEPS[0].title}</legend>

              <div className="grid gap-5 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="selfAssessedLevel">{translate('onboarding.currentLevel')}</Label>
                  <Controller
                    control={control}
                    name="selfAssessedLevel"
                    render={({ field }) => (
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger id="selfAssessedLevel">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {CEFR_LEVELS.map((level) => (
                            <SelectItem key={level} value={level}>
                              {level}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                  {errors.selfAssessedLevel ? (
                    <p className="text-xs text-danger">{errors.selfAssessedLevel.message}</p>
                  ) : null}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="targetLevel">{translate('onboarding.targetLevel')}</Label>
                  <Controller
                    control={control}
                    name="targetLevel"
                    render={({ field }) => (
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger id="targetLevel">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {CEFR_LEVELS.map((level) => (
                            <SelectItem key={level} value={level}>
                              {level}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                  {errors.targetLevel ? (
                    <p className="text-xs text-danger">{errors.targetLevel.message}</p>
                  ) : null}
                </div>
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="examDate">{translate('onboarding.examDate')}</Label>
                  <Input id="examDate" type="date" {...register('examDate')} />
                  <p className="text-xs text-muted-foreground">{translate('onboarding.examDateHelp')}</p>
                  {errors.examDate ? (
                    <p className="text-xs text-danger">{errors.examDate.message}</p>
                  ) : null}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="weeklyGoalMinutes">Haftalik maqsad (daqiqa)</Label>
                  <Controller
                    control={control}
                    name="weeklyGoalMinutes"
                    render={({ field }) => (
                      <Select
                        value={String(field.value)}
                        onValueChange={(value) => field.onChange(Number(value))}
                      >
                        <SelectTrigger id="weeklyGoalMinutes">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {GOAL_OPTIONS.map((minutes) => (
                            <SelectItem key={minutes} value={String(minutes)}>
                              {formatMinutes(minutes)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                  <p className="text-xs text-muted-foreground">
                    Hozircha mavjud haftalik vaqt: {formatMinutes(capacity)}
                  </p>
                  {errors.weeklyGoalMinutes ? (
                    <p className="text-xs text-danger">{errors.weeklyGoalMinutes.message}</p>
                  ) : null}
                </div>
              </div>

              {goalExceedsCapacity ? (
                <p className="rounded-md border border-gold/30 bg-gold/10 px-3 py-2 text-xs text-navy">
                  Haftalik maqsad mavjud vaqtdan katta. Keyingi qadamda vaqtni ko‘paytiring yoki
                  maqsadni kamaytiring.
                </p>
              ) : null}
            </fieldset>
          ) : null}

          {step === 1 ? (
            <fieldset className="space-y-4">
              <legend className="text-base font-semibold text-navy">
                {translate('onboarding.studyDays')}
              </legend>
              <p className="text-sm text-muted-foreground">{translate('onboarding.studyDaysHelp')}</p>

              <div className="divide-y divide-border rounded-lg border border-border">
                {WEEKDAYS.map((day, index) => {
                  const row = availability[index];
                  const enabled = Boolean(row?.isAvailable);
                  return (
                    <div
                      key={day.value}
                      className={cn(
                        'flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center',
                        !enabled && 'bg-mist/40',
                      )}
                    >
                      <div className="flex flex-1 items-center gap-3">
                        <Controller
                          control={control}
                          name={`availability.${index}.isAvailable`}
                          render={({ field }) => (
                            <Switch
                              checked={field.value}
                              onCheckedChange={field.onChange}
                              aria-label={`${day.label} kuni mashq qilaman`}
                            />
                          )}
                        />
                        <span
                          className={cn(
                            'text-sm font-medium',
                            enabled ? 'text-navy' : 'text-muted-foreground',
                          )}
                        >
                          {day.label}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 sm:w-64">
                        <Clock className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                        <Controller
                          control={control}
                          name={`availability.${index}.minutes`}
                          render={({ field }) => (
                            <Select
                              value={String(field.value)}
                              onValueChange={(value) => field.onChange(Number(value))}
                              disabled={!enabled}
                            >
                              <SelectTrigger
                                className="h-9"
                                aria-label={`${day.label} kuni davomiyligi`}
                              >
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {MINUTE_OPTIONS.map((minutes) => (
                                  <SelectItem key={minutes} value={String(minutes)}>
                                    {minutes} daqiqa
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          )}
                        />
                        <Input
                          type="time"
                          className="h-9 w-28"
                          aria-label={`${day.label} kuni boshlanish vaqti`}
                          disabled={!enabled}
                          {...register(`availability.${index}.startTime`)}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-between rounded-md bg-mist px-3 py-2 text-sm">
                <span className="text-muted-foreground">Haftalik mavjud vaqt</span>
                <span className="font-semibold text-navy">{formatMinutes(capacity)}</span>
              </div>

              {errors.availability ? (
                <p className="text-xs text-danger">
                  {errors.availability.message ??
                    errors.availability.root?.message ??
                    'Kunlik vaqtni tekshiring.'}
                </p>
              ) : null}

              <p className="text-xs text-muted-foreground">
                {translate('onboarding.dailyDurationHelp')}
              </p>
            </fieldset>
          ) : null}

          {step === 2 ? (
            <fieldset className="space-y-6">
              <legend className="text-base font-semibold text-navy">
                {translate('onboarding.personality')}
              </legend>
              <p className="text-sm text-muted-foreground">{translate('onboarding.personalityHelp')}</p>

              <Controller
                control={control}
                name="personalityMode"
                render={({ field }) => (
                  <RadioGroup
                    value={field.value}
                    onValueChange={field.onChange}
                    className="grid gap-3 sm:grid-cols-3"
                  >
                    {PERSONALITY_OPTIONS.map((option) => {
                      const active = field.value === option.value;
                      return (
                        <label
                          key={option.value}
                          htmlFor={`personality-${option.value}`}
                          className={cn(
                            'flex cursor-pointer gap-3 rounded-lg border p-4 transition-colors',
                            active
                              ? 'border-academic bg-academic/5'
                              : 'border-border bg-white hover:border-academic/40',
                          )}
                        >
                          <RadioGroupItem
                            value={option.value}
                            id={`personality-${option.value}`}
                            className="mt-0.5"
                          />
                          <span>
                            <span className="block text-sm font-medium text-navy">{option.title}</span>
                            <span className="mt-1 block text-xs leading-5 text-muted-foreground">
                              {option.description}
                            </span>
                          </span>
                        </label>
                      );
                    })}
                  </RadioGroup>
                )}
              />
              {errors.personalityMode ? (
                <p className="text-xs text-danger">{errors.personalityMode.message}</p>
              ) : null}

              <div className="rounded-lg border border-border p-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-navy">Kunlik eslatma</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Belgilangan vaqtda mashq qilishni eslatib turamiz.
                    </p>
                  </div>
                  <Controller
                    control={control}
                    name="dailyReminderEnabled"
                    render={({ field }) => (
                      <Switch
                        checked={field.value}
                        onCheckedChange={field.onChange}
                        aria-label="Kunlik eslatmani yoqish"
                      />
                    )}
                  />
                </div>
                <div className="mt-4 max-w-40">
                  <Label htmlFor="reminderTime" className="mb-2 block text-xs">
                    Eslatma vaqti
                  </Label>
                  <Input id="reminderTime" type="time" {...register('reminderTime')} />
                  {errors.reminderTime ? (
                    <p className="mt-1 text-xs text-danger">{errors.reminderTime.message}</p>
                  ) : null}
                </div>
              </div>

              <div className="rounded-lg bg-mist/70 p-4 text-sm">
                <p className="flex items-center gap-2 font-medium text-navy">
                  <Target className="size-4 text-gold" aria-hidden="true" />
                  Xulosa
                </p>
                <dl className="mt-3 grid gap-1.5 text-xs text-muted-foreground">
                  <div className="flex justify-between gap-4">
                    <dt>Daraja</dt>
                    <dd className="font-medium text-navy">
                      {selfLevel} → {targetLevel}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt>Haftalik vaqt</dt>
                    <dd className="font-medium text-navy">{formatMinutes(capacity)}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt>Haftalik maqsad</dt>
                    <dd className="font-medium text-navy">{formatMinutes(Number(goal) || 0)}</dd>
                  </div>
                </dl>
                {goalExceedsCapacity ? (
                  <p className="mt-3 rounded-md border border-danger/20 bg-danger/5 px-3 py-2 text-xs text-danger">
                    Haftalik maqsad mavjud vaqtdan katta. Yakunlash uchun 1-qadamda maqsadni
                    kamaytiring yoki 2-qadamda kunlik vaqtni ko‘paytiring.
                  </p>
                ) : null}
              </div>
            </fieldset>
          ) : null}

          <div className="mt-7 flex items-center justify-between gap-3 border-t border-border pt-5">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setStep((current) => Math.max(current - 1, 0))}
              disabled={step === 0 || isSubmitting}
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              Orqaga
            </Button>

            {step < STEPS.length - 1 ? (
              <Button type="button" onClick={goNext}>
                Davom etish
                <ArrowRight className="size-4" aria-hidden="true" />
              </Button>
            ) : (
              <Button type="submit" loading={isSubmitting}>
                {isSubmitting ? translate('onboarding.completing') : translate('onboarding.complete')}
              </Button>
            )}
          </div>
        </form>
      </Card>
    </div>
  );
}
