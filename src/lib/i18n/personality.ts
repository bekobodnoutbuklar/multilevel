import type { PersonalityMode } from '@/types/domain';

/**
 * Personality system.
 *
 * Three fixed communication styles that only change the tone of predefined
 * messages. They never influence scoring, scheduling mathematics or content
 * difficulty. The same templates are mirrored into `message_templates` so
 * administrators can edit them; this module is the deterministic fallback and
 * the source used by server rendering (no database round-trip required).
 */

export type PersonalityMessageKey =
  | 'welcome'
  | 'daily_motivation'
  | 'task_complete'
  | 'streak'
  | 'achievement'
  | 'reminder'
  | 'empty_state'
  | 'evaluation_ready';

type TemplateSet = Record<PersonalityMessageKey, string>;

const templates: Record<PersonalityMode, TemplateSet> = {
  kind: {
    welcome: 'Xush kelibsiz, {name}. Bugun kichik bir qadam tashlasangiz ham, o‘zingiz uchun muhim ish qildingiz.',
    daily_motivation:
      'Bugungi reja sizning haqiqiy natijalaringizga moslab tuzildi. Shoshilmang, izchillik muhim.',
    task_complete: 'Barakalla. Bu vazifani tugatganingiz — bugungi muvaffaqiyatingizning bir qismi.',
    streak: 'Siz {days} kun ketma-ket mashq qildingiz. Bu sabringizning natijasi.',
    achievement: 'Yangi yutuq: {title}. Siz haqiqatan rivojlanmoqdasiz.',
    reminder: 'Bugungi rejada hali {count} ta vazifa qoldi. Imkon bo‘lganda davom eting.',
    empty_state: 'Hozircha ma’lumot yo‘q. Birinchi mashqni boshlaganingizda bu joy to‘ladi.',
    evaluation_ready: 'Yozma ishingiz tekshirildi. Fikr-mulohazalarni xotirjam o‘qing.',
  },
  serious: {
    welcome: 'Xush kelibsiz, {name}. Reja tayyor. Belgilangan vazifalarni ketma-ket bajaring.',
    daily_motivation: 'Bugungi ustuvor yo‘nalish — {skill}. Vaqt chegarasiga rioya qiling.',
    task_complete: 'Vazifa bajarildi. Keyingi bandga o‘ting.',
    streak: '{days} kunlik uzluksiz mashq. Bu ko‘rsatkichni saqlab turing.',
    achievement: 'Yangi yutuq qayd etildi: {title}.',
    reminder: 'Bugungi rejada {count} ta vazifa bajarilmagan.',
    empty_state: 'Ma’lumot mavjud emas. Avval diagnostikani yakunlang.',
    evaluation_ready: 'Yozma ish baholandi. Natija va izohlar bilan tanishing.',
  },
  cheerful: {
    welcome: 'Salom, {name}! Bugun ajoyib kun — rejamiz sizni kutmoqda!',
    daily_motivation: 'Bugun {skill} bo‘yicha katta yutuqqa yaqinlashamiz! Boshladikmi?',
    task_complete: 'Zo‘r! Yana bitta vazifa tugadi — davom etamiz!',
    streak: '{days} kun! Siz to‘xtamayapsiz — bu juda zo‘r!',
    achievement: 'Yangi yutuq! {title} — tabriklaymiz!',
    reminder: 'Yana {count} ta vazifa qoldi — oxirgi qadamlar eng shirin!',
    empty_state: 'Bu yer hali bo‘sh — lekin bu sarguzashtning boshlanishi!',
    evaluation_ready: 'Natija tayyor! Qani, nima yozilganini birga ko‘ramiz!',
  },
};

export const PERSONALITY_MODES: ReadonlyArray<{
  value: PersonalityMode;
  label: string;
  description: string;
}> = [
  { value: 'kind', label: 'Mehribon', description: 'Qo‘llab-quvvatlovchi, xotirjam, sabrli.' },
  { value: 'serious', label: 'Jiddiy', description: 'Aniq, tartibli, professional.' },
  { value: 'cheerful', label: 'Quvnoq', description: 'G‘ayratli, ijobiy, do‘stona.' },
];

export function isPersonalityMode(value: string): value is PersonalityMode {
  return value === 'kind' || value === 'serious' || value === 'cheerful';
}

export function personalityMessage(
  mode: PersonalityMode | null | undefined,
  key: PersonalityMessageKey,
  vars?: Record<string, string | number>,
): string {
  const safeMode = mode && isPersonalityMode(mode) ? mode : 'kind';
  const template = templates[safeMode][key];
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = vars[name];
    return value === undefined ? match : String(value);
  });
}

export function personalityLabel(mode: PersonalityMode): string {
  return PERSONALITY_MODES.find((item) => item.value === mode)?.label ?? 'Mehribon';
}
