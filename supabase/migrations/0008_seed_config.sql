-- ============================================================================
-- MULTILEVEL — 0008: system configuration and personality message templates
-- ============================================================================

insert into public.system_settings (key, value, description) values
(
  'score_level_mapping',
  '{"bands":[{"min":0,"level":"A1"},{"min":35,"level":"A2"},{"min":50,"level":"B1"},
             {"min":65,"level":"B2"},{"min":80,"level":"C1"},{"min":92,"level":"C2"}]}'::jsonb,
  'MULTILEVEL internal percentage-to-CEFR mapping. Not an official Multilevel conversion table. Administrators may revise it when requirements change.'
),
(
  'planner_weights',
  '{"base":0.35,"weakness":0.30,"stagnation":0.15,"urgency":0.15,"overdue":0.05}'::jsonb,
  'Weights used by the deterministic daily planner. Must sum to 1.0.'
),
(
  'planner_limits',
  '{"minTaskMinutes":10,"maxTaskMinutes":60,"maxSkillTasks":2,"vocabularyNew":10,"vocabularyReview":10,"minVocabularyMinutes":15,"maxVocabularyMinutes":30}'::jsonb,
  'Task duration limits and daily vocabulary targets.'
),
(
  'sm2_settings',
  '{"initialEase":2.5,"minEase":1.3,"easyBonus":1.3,"hardPenalty":0.15,"lapsePenalty":0.2,"graduatingInterval":2,"masteredIntervalDays":60}'::jsonb,
  'Spaced repetition parameters for the SM-2 inspired vocabulary scheduler.'
),
(
  'study_day_defaults',
  '{"defaultMinutes":60,"defaultStartTime":"18:00","timezone":"Asia/Tashkent"}'::jsonb,
  'Fallback availability used when a student has not configured a day.'
),
(
  'diagnostic_limits',
  '{"readingQuestions":6,"listeningQuestions":5,"totalMinutes":70}'::jsonb,
  'How many items are drawn into a diagnostic attempt.'
)
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- Personality message templates (Uzbek). These are fixed editorial strings;
-- no generative model is involved anywhere in the platform.
-- ---------------------------------------------------------------------------
insert into public.message_templates (key, personality_mode, locale, body) values
('welcome', 'kind', 'uz', 'Xush kelibsiz, {name}. Bugun kichik bir qadam tashlasangiz ham, o''zingiz uchun muhim ish qildingiz.'),
('welcome', 'serious', 'uz', 'Xush kelibsiz, {name}. Reja tayyor. Belgilangan vazifalarni ketma-ket bajaring.'),
('welcome', 'cheerful', 'uz', 'Salom, {name}! Bugun ajoyib kun — rejamiz sizni kutmoqda!'),

('daily_motivation', 'kind', 'uz', 'Bugungi reja sizning haqiqiy natijalaringizga moslab tuzildi. Shoshilmang, izchillik muhim.'),
('daily_motivation', 'serious', 'uz', 'Bugungi ustuvor yo''nalish — {skill}. Vaqt chegarasiga rioya qiling.'),
('daily_motivation', 'cheerful', 'uz', 'Bugun {skill} bo''yicha katta yutuqqa yaqinlashamiz! Boshladikmi?'),

('task_complete', 'kind', 'uz', 'Barakalla. Bu vazifani tugatganingiz — bugungi muvaffaqiyatingizning bir qismi.'),
('task_complete', 'serious', 'uz', 'Vazifa bajarildi. Keyingi bandga o''ting.'),
('task_complete', 'cheerful', 'uz', 'Zo''r! Yana bitta vazifa tugadi — davom etamiz!'),

('streak', 'kind', 'uz', 'Siz {days} kun ketma-ket mashq qildingiz. Bu sabringizning natijasi.'),
('streak', 'serious', 'uz', '{days} kunlik uzluksiz mashq. Bu ko''rsatkichni saqlab turing.'),
('streak', 'cheerful', 'uz', '{days} kun! Siz to''xtamayapsiz — bu juda zo''r!'),

('achievement', 'kind', 'uz', 'Yangi yutuq: {title}. Siz haqiqatan rivojlanmoqdasiz.'),
('achievement', 'serious', 'uz', 'Yangi yutuq qayd etildi: {title}.'),
('achievement', 'cheerful', 'uz', 'Yangi yutuq! {title} — tabriklaymiz!'),

('reminder', 'kind', 'uz', 'Bugungi rejada hali {count} ta vazifa qoldi. O''zingizni siqmang, imkon bo''lganda davom eting.'),
('reminder', 'serious', 'uz', 'Bugungi rejada {count} ta vazifa bajarilmagan.'),
('reminder', 'cheerful', 'uz', 'Yana {count} ta vazifa qoldi — oxirgi qadamlar eng shirin!'),

('empty_state', 'kind', 'uz', 'Hozircha ma''lumot yo''q. Birinchi mashqni boshlaganingizda bu joy to''ladi.'),
('empty_state', 'serious', 'uz', 'Ma''lumot mavjud emas. Avval diagnostikani yakunlang.'),
('empty_state', 'cheerful', 'uz', 'Bu yer hali bo''sh — lekin bu sarguzashtning boshlanishi!'),

('evaluation_ready', 'kind', 'uz', 'Yozma ishingiz tekshirildi. Fikr-mulohazalarni xotirjam o''qing.'),
('evaluation_ready', 'serious', 'uz', 'Yozma ish baholandi. Natija va izohlar bilan tanishing.'),
('evaluation_ready', 'cheerful', 'uz', 'Natija tayyor! Qani, nima yozilganini birga ko''ramiz!')
on conflict (key, personality_mode, locale) do nothing;
