-- ============================================================================
-- MULTILEVEL — 0007: learning content seed
-- Original reading passages, listening scripts, writing tasks, speaking
-- prompts and assessment rubrics. All content is human-authored editorial
-- material shipped with the platform. Administrators manage it from /admin.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- READING — diagnostic passage
-- ---------------------------------------------------------------------------
with p as (
  insert into public.reading_passages
    (slug, title, excerpt, body, cefr_level, topic, word_count, estimated_minutes, is_diagnostic, status)
  values (
    'diagnostic-urban-farming',
    'The Quiet Revolution of Urban Farming',
    'How empty rooftops and unused car parks became some of the most productive land in the city.',
    'Twenty years ago, the roof of the Mirzo Ulugbek community centre held nothing but broken tiles and a water tank. Today it produces tomatoes, herbs and honey, and it employs four local residents. The transformation is part of a wider movement that has quietly changed how cities think about food.

Urban farming is not a new idea. Families have grown vegetables on balconies and in courtyards for as long as cities have existed. What is new is the scale. Commercial growers now operate in warehouses, on rooftops and even in disused car parks, using soil-free systems that require a fraction of the water used by conventional farms. Supporters argue that these operations shorten the distance between producer and consumer, reduce transport emissions and give city dwellers a visible connection to the food they eat.

Critics, however, are cautious. They point out that urban farms rarely produce enough to feed a neighbourhood, and that the energy needed to light and heat indoor growing spaces can outweigh the environmental benefits. A recent study of twelve European cities found that only two of the projects examined were profitable without public subsidy. The authors concluded that the social value of urban farming is real, but that claims about food security are often exaggerated.

The most persuasive argument may be an educational one. Children who spend a term tending a school garden are more willing to try unfamiliar vegetables, and their understanding of seasonal food improves noticeably. Teachers report that the garden becomes a practical laboratory for biology, mathematics and even budgeting.

Whether urban farming will ever feed a significant share of a city is doubtful. But as a way of teaching people where food comes from, and of turning neglected spaces into productive ones, it has already succeeded.',
    'B2', 'environment', 305, 6, true, 'published'
  ) returning id
)
insert into public.reading_questions
  (passage_id, prompt, question_type, options, correct_option_ids, explanation, points, sort_order)
select p.id, q.prompt, q.qtype::public.question_type, q.options::jsonb, q.correct::text[], q.explanation, 1, q.ord
from p,
(values
  (1, 'What does the writer emphasise about the community centre roof?',
   'multiple_choice',
   '[{"id":"a","text":"It was always used for growing food."},{"id":"b","text":"It has been transformed into a productive space."},{"id":"c","text":"It was rebuilt by the local government."},{"id":"d","text":"It is now the largest farm in the city."}]',
   '{b}', 'The first paragraph contrasts the neglected roof with its current productive use.', 1),
  (2, 'According to the passage, what is genuinely new about urban farming?',
   'multiple_choice',
   '[{"id":"a","text":"The idea of growing food in cities"},{"id":"b","text":"The involvement of families"},{"id":"c","text":"The scale of commercial operations"},{"id":"d","text":"The use of honey production"}]',
   '{c}', 'The text says the idea is old; what is new is the scale.', 2),
  (3, 'Soil-free systems are described as using less water than conventional farms.',
   'true_false_not_given',
   '[{"id":"a","text":"True"},{"id":"b","text":"False"},{"id":"c","text":"Not Given"}]',
   '{a}', 'Paragraph two states they require a fraction of the water.', 3),
  (4, 'The study of twelve European cities found that most projects were profitable.',
   'true_false_not_given',
   '[{"id":"a","text":"True"},{"id":"b","text":"False"},{"id":"c","text":"Not Given"}]',
   '{b}', 'Only two of the twelve were profitable without subsidy.', 4),
  (5, 'Which benefit does the writer consider most convincing?',
   'multiple_choice',
   '[{"id":"a","text":"Reduced transport emissions"},{"id":"b","text":"Food security"},{"id":"c","text":"Educational value"},{"id":"d","text":"Job creation"}]',
   '{c}', 'The fourth paragraph calls the educational argument the most persuasive.', 5),
  (6, 'Complete the sentence with ONE word from the passage: The garden becomes a practical __________ for several school subjects.',
   'gap_fill',
   '[]',
   '{laboratory}',
   'The text describes the garden as a practical laboratory.', 6)
) as q(ord, prompt, qtype, options, correct, explanation);

-- ---------------------------------------------------------------------------
-- READING — library passages
-- ---------------------------------------------------------------------------
with p as (
  insert into public.reading_passages
    (slug, title, excerpt, body, cefr_level, topic, word_count, estimated_minutes, is_diagnostic, status)
  values (
    'reading-silk-road-reconsidered',
    'The Silk Road Reconsidered',
    'The popular image of a single trading route is misleading. What actually connected Asia and Europe was a network of local markets.',
    'Few historical ideas are as persistent as the Silk Road. The name suggests a single highway stretching from China to the Mediterranean, along which caravans carried silk, spices and ideas. In reality, no merchant travelled the whole distance. Goods moved in stages, passing through dozens of hands, and most trade took place between neighbouring regions rather than across continents.

This matters because the romantic image distorts how we understand cultural exchange. If goods changed hands many times, then the people who carried a story from one market to the next were rarely the people who first told it. Ideas were translated, adapted and occasionally misunderstood. A technique that arrived in Baghdad from the east might have left its original home centuries earlier.

Archaeologists have also shown that the sea routes were at least as important as the overland ones. Ports on the Indian Ocean handled enormous volumes of trade, and monsoon winds made regular crossings possible long before the great caravanserais were built. Textiles, glass and metalwork travelled by water far more cheaply than by camel.

The most valuable exports, however, were not objects. Paper-making, printing, astronomy and mathematics moved westwards along the same routes, often carried by scholars rather than traders. When a single idea could travel further than any individual, the network became something more than a commercial system: it became an early communications infrastructure.

Understanding the Silk Road as a network rather than a road does not make it less remarkable. It makes it more so. The achievement was not the endurance of a few travellers but the ordinary, repeated willingness of thousands of communities to exchange what they had.',
    'B2', 'history', 286, 5, false, 'published'
  ) returning id
)
insert into public.reading_questions
  (passage_id, prompt, question_type, options, correct_option_ids, explanation, points, sort_order)
select p.id, q.prompt, q.qtype::public.question_type, q.options::jsonb, q.correct::text[], q.explanation, 1, q.ord
from p,
(values
  (1, 'What is the writers main criticism of the popular image of the Silk Road?',
   'multiple_choice',
   '[{"id":"a","text":"It exaggerates the value of silk."},{"id":"b","text":"It suggests one route instead of a network."},{"id":"c","text":"It ignores Chinese merchants."},{"id":"d","text":"It focuses too much on sea trade."}]',
   '{b}', 'The passage argues the image of a single highway is misleading.', 1),
  (2, 'Why does the writer mention Baghdad?',
   'multiple_choice',
   '[{"id":"a","text":"To show that ideas were adapted as they moved."},{"id":"b","text":"To identify the origin of paper-making."},{"id":"c","text":"To describe a famous market."},{"id":"d","text":"To compare land and sea routes."}]',
   '{a}', 'The Baghdad example illustrates adaptation and delay in transmission.', 2),
  (3, 'Sea routes carried more goods than overland routes.',
   'true_false_not_given',
   '[{"id":"a","text":"True"},{"id":"b","text":"False"},{"id":"c","text":"Not Given"}]',
   '{c}', 'The text says sea routes were at least as important, but gives no total comparison.', 3),
  (4, 'According to the passage, who often carried scientific knowledge westwards?',
   'multiple_choice',
   '[{"id":"a","text":"Camel drivers"},{"id":"b","text":"Scholars"},{"id":"c","text":"Glass makers"},{"id":"d","text":"Port officials"}]',
   '{b}', 'Scholars rather than traders carried many ideas.', 4),
  (5, 'Complete with ONE word: The Silk Road can be seen as an early communications __________.',
   'gap_fill',
   '[]',
   '{infrastructure}',
   'The passage calls it an early communications infrastructure.', 5)
) as q(ord, prompt, qtype, options, correct, explanation);

with p as (
  insert into public.reading_passages
    (slug, title, excerpt, body, cefr_level, topic, word_count, estimated_minutes, is_diagnostic, status)
  values (
    'reading-attention-economy',
    'The Attention Economy',
    'When information is free, the scarce resource becomes human attention — and the consequences are not neutral.',
    'The phrase attention economy rests on a simple observation: when information is abundant, the limiting factor is the capacity of people to attend to it. Platforms that appear to offer free services are therefore not really in the information business. They are in the business of capturing, measuring and reselling attention.

This has consequences that are easy to overlook. A system optimised for engagement does not necessarily promote understanding. Content that provokes a strong emotional reaction travels further than content that informs, not because audiences are foolish, but because the measurement system rewards intensity. Designers who wish to be responsible must therefore work against the incentives of the very systems that employ them.

Some commentators propose individual solutions: delete the application, disable notifications, impose a weekly limit. These measures can help, yet they place the entire burden on the user. A more structural response would treat attention as a shared resource, in the way that clean air is treated. If a product is designed to be difficult to put down, the cost is borne by families, schools and workplaces, not only by the individual who loses an evening.

Regulation is beginning to reflect this. Several jurisdictions now require platforms to disclose how recommendation systems rank content, and to offer users a chronological feed. Whether such measures will meaningfully change behaviour is uncertain. What is clear is that the debate has shifted: the question is no longer whether attention deserves protection, but how that protection should be designed.

For students, the practical lesson is uncomfortable but useful. The ability to sustain attention is trainable, and it is also erodible. A study environment that removes the possibility of interruption is worth more than an elaborate schedule that assumes perfect concentration.',
    'C1', 'media', 297, 6, false, 'published'
  ) returning id
)
insert into public.reading_questions
  (passage_id, prompt, question_type, options, correct_option_ids, explanation, points, sort_order)
select p.id, q.prompt, q.qtype::public.question_type, q.options::jsonb, q.correct::text[], q.explanation, 1, q.ord
from p,
(values
  (1, 'What does the writer mean by saying platforms are in the business of reselling attention?',
   'multiple_choice',
   '[{"id":"a","text":"They charge users for access."},{"id":"b","text":"They profit from measuring and monetising user attention."},{"id":"c","text":"They sell information to universities."},{"id":"d","text":"They resell advertising space to governments."}]',
   '{b}', 'The opening paragraph defines the business model as capturing and reselling attention.', 1),
  (2, 'Why does emotionally intense content spread further?',
   'multiple_choice',
   '[{"id":"a","text":"Audiences prefer to be angry."},{"id":"b","text":"Because the measurement system rewards intensity."},{"id":"c","text":"Because it is factually more accurate."},{"id":"d","text":"Because regulation requires it."}]',
   '{b}', 'The writer explicitly rejects the idea that audiences are foolish.', 2),
  (3, 'The writer is critical of purely individual solutions.',
   'true_false_not_given',
   '[{"id":"a","text":"True"},{"id":"b","text":"False"},{"id":"c","text":"Not Given"}]',
   '{a}', 'The text says such measures place the entire burden on the user.', 3),
  (4, 'Which comparison does the writer use for attention?',
   'multiple_choice',
   '[{"id":"a","text":"Clean air"},{"id":"b","text":"Free information"},{"id":"c","text":"A chronological feed"},{"id":"d","text":"A weekly limit"}]',
   '{a}', 'Attention is compared with clean air as a shared resource.', 4),
  (5, 'What is the writers final practical point for students?',
   'multiple_choice',
   '[{"id":"a","text":"Elaborate schedules guarantee success."},{"id":"b","text":"Attention can be trained and can decay."},{"id":"c","text":"Notifications should be disabled permanently."},{"id":"d","text":"Studying in groups is always better."}]',
   '{b}', 'The closing paragraph says attention is trainable and erodible.', 5)
) as q(ord, prompt, qtype, options, correct, explanation);

-- ---------------------------------------------------------------------------
-- LISTENING — transcript-based materials (audio is attached by an admin)
-- ---------------------------------------------------------------------------
with m as (
  insert into public.listening_materials
    (slug, title, description, transcript, cefr_level, topic, duration_seconds, allow_transcript, is_diagnostic, status)
  values (
    'listening-university-library',
    'At the University Library',
    'A student asks a librarian for help finding resources for a research project.',
    'STUDENT: Excuse me, I wonder if you could help me. I am looking for material on urban transport for a research project.
LIBRARIAN: Of course. Are you looking for books or journal articles?
STUDENT: Mainly journal articles, but I would also like one or two general introductions.
LIBRARIAN: The introductions are on the second floor, in the social sciences section. For journals you will need the digital archive, which you can access from any of the terminals.
STUDENT: Can I access it from home?
LIBRARIAN: Yes, once you have activated your library account. You will need your student number and the password you received by email.
STUDENT: And can I download the articles?
LIBRARIAN: You can download up to twenty articles a month. After that, you can request them through interlibrary loan, but that usually takes about a week.
STUDENT: That should be fine. One more thing: is there a quiet study area?
LIBRARIAN: The third floor is silent. The second floor is for group work, so it can get quite noisy in the afternoons.',
    'B1', 'education', 95, true, true, 'published'
  ) returning id
)
insert into public.listening_questions
  (material_id, prompt, question_type, options, correct_option_ids, explanation, points, sort_order)
select m.id, q.prompt, q.qtype::public.question_type, q.options::jsonb, q.correct::text[], q.explanation, 1, q.ord
from m,
(values
  (1, 'Where are the general introductions kept?',
   'multiple_choice',
   '[{"id":"a","text":"On the first floor"},{"id":"b","text":"On the second floor"},{"id":"c","text":"On the third floor"},{"id":"d","text":"In the digital archive"}]',
   '{b}', 'The librarian says they are on the second floor.', 1),
  (2, 'What does the student need to activate a home account?',
   'multiple_choice',
   '[{"id":"a","text":"A library card and a form"},{"id":"b","text":"A student number and an emailed password"},{"id":"c","text":"A supervisor signature"},{"id":"d","text":"An interlibrary loan request"}]',
   '{b}', 'Student number plus the password sent by email.', 2),
  (3, 'The student can download up to twenty articles a month.',
   'true_false_not_given',
   '[{"id":"a","text":"True"},{"id":"b","text":"False"},{"id":"c","text":"Not Given"}]',
   '{a}', 'The librarian states a limit of twenty per month.', 3),
  (4, 'How long does an interlibrary loan usually take?',
   'multiple_choice',
   '[{"id":"a","text":"One day"},{"id":"b","text":"Three days"},{"id":"c","text":"About a week"},{"id":"d","text":"One month"}]',
   '{c}', 'The librarian says about a week.', 4),
  (5, 'Which floor is recommended for silent study?',
   'gap_fill',
   '[]',
   '{third,3,three}',
   'The third floor is silent.', 5)
) as q(ord, prompt, qtype, options, correct, explanation);

with m as (
  insert into public.listening_materials
    (slug, title, description, transcript, cefr_level, topic, duration_seconds, allow_transcript, is_diagnostic, status)
  values (
    'listening-radio-interview',
    'Radio Interview: Learning Languages',
    'A short radio interview about how adults learn languages successfully.',
    'PRESENTER: Dr Karimova, many adults believe they are too old to learn a new language. Is that true?
GUEST: It is a convenient excuse. Adults learn differently from children, but they are often faster at the beginning, because they already understand how language works and they can organise their own study.
PRESENTER: So what matters most?
GUEST: Regular contact matters more than long sessions. Twenty minutes every day will take you further than three hours on Sunday. The second factor is what I call useful difficulty: material that is slightly beyond your current level, but not so far that you understand nothing.
PRESENTER: And what about speaking?
GUEST: Speaking is where most learners hesitate, and hesitation is expensive. If you wait until you are ready, you will wait for years. You need a listener who is patient and who will not switch to English the moment you pause.
PRESENTER: Any final advice?
GUEST: Measure what you can control. Do not measure how fluent you feel this week; measure how many days you practised.',
    'B2', 'language', 110, true, false, 'published'
  ) returning id
)
insert into public.listening_questions
  (material_id, prompt, question_type, options, correct_option_ids, explanation, points, sort_order)
select m.id, q.prompt, q.qtype::public.question_type, q.options::jsonb, q.correct::text[], q.explanation, 1, q.ord
from m,
(values
  (1, 'What is the guests opinion of the idea that adults are too old to learn?',
   'multiple_choice',
   '[{"id":"a","text":"It is scientifically proven"},{"id":"b","text":"It is an excuse"},{"id":"c","text":"It applies only to pronunciation"},{"id":"d","text":"It is true after the age of fifty"}]',
   '{b}', 'The guest calls it a convenient excuse.', 1),
  (2, 'What does the guest say about adult learners at the beginning?',
   'multiple_choice',
   '[{"id":"a","text":"They are usually slower"},{"id":"b","text":"They are often faster"},{"id":"c","text":"They need longer sessions"},{"id":"d","text":"They cannot organise study"}]',
   '{b}', 'Adults are often faster at the beginning.', 2),
  (3, 'According to the guest, three hours once a week is better than twenty minutes a day.',
   'true_false_not_given',
   '[{"id":"a","text":"True"},{"id":"b","text":"False"},{"id":"c","text":"Not Given"}]',
   '{b}', 'The guest says the opposite.', 3),
  (4, 'What does useful difficulty mean?',
   'multiple_choice',
   '[{"id":"a","text":"Material far above your level"},{"id":"b","text":"Material slightly beyond your level"},{"id":"c","text":"Material you already know"},{"id":"d","text":"Material with difficult grammar only"}]',
   '{b}', 'Slightly beyond the current level.', 4),
  (5, 'Complete with ONE word: Measure how many __________ you practised.',
   'gap_fill',
   '[]',
   '{days}',
   'The final advice is to count practice days.', 5)
) as q(ord, prompt, qtype, options, correct, explanation);

-- ---------------------------------------------------------------------------
-- WRITING TASKS
-- ---------------------------------------------------------------------------
insert into public.writing_tasks
  (slug, title, prompt, instructions, cefr_level, task_type, min_words, max_words, time_limit_minutes, is_diagnostic, status)
values
(
  'writing-diagnostic-opinion',
  'Diagnostic: Technology and Study Habits',
  'Some people believe that digital tools have made students less able to concentrate. To what extent do you agree or disagree?',
  'Write a clear argument. State your position in the introduction, support it with reasons and examples, and finish with a conclusion. Use formal academic English.',
  'B2', 'task2', 180, 280, 40, true, 'published'
),
(
  'writing-formal-letter',
  'Formal Letter: Course Feedback',
  'You recently completed a short course. Write a letter to the course director giving feedback on what was useful and what should be improved.',
  'Use a formal register. Begin with an appropriate greeting and close formally. Include a clear purpose statement in the first paragraph.',
  'B1', 'task1', 120, 180, 25, false, 'published'
),
(
  'writing-opinion-urban',
  'Opinion Essay: City Living',
  'Cities offer more opportunities but less space. Which advantage matters more for young people starting their careers?',
  'Present both sides briefly, then argue for one. Use at least two developed examples. Avoid personal anecdotes as your only evidence.',
  'C1', 'task2', 220, 320, 45, false, 'published'
),
(
  'writing-report-data',
  'Report: Study Time and Results',
  'The table shows hours of study per week and average examination scores for four groups of students. Describe the main trends and suggest two explanations.',
  'Describe the data objectively in the first part. Offer explanations in the second part, using cautious language such as may, might and appears to.',
  'B2', 'task1', 150, 220, 30, false, 'published'
);

-- ---------------------------------------------------------------------------
-- SPEAKING PROMPTS
-- ---------------------------------------------------------------------------
insert into public.speaking_prompts
  (slug, title, prompt, instructions, part, cefr_level, preparation_seconds, speaking_seconds, is_diagnostic, status)
values
(
  'speaking-diagnostic-introduction',
  'Diagnostic: About You and Your Studies',
  'Describe how you organise your study time, and explain one habit you would like to change.',
  'You have one minute to prepare. Speak for up to two minutes. Structure your answer: current habit, difficulty, intended change.',
  1, 'B2', 60, 120, true, 'published'
),
(
  'speaking-describe-place',
  'Describe a Place You Find Inspiring',
  'Describe a place you find inspiring and explain why it has that effect on you.',
  'You have one minute to prepare. Speak for up to two minutes. Include sensory detail and a specific memory.',
  2, 'B2', 60, 120, false, 'published'
),
(
  'speaking-opinion-technology',
  'Discussion: Technology in Education',
  'Should schools provide every student with a tablet? Consider cost, distraction and equal access.',
  'You have one minute to prepare. Speak for up to two minutes. Address at least two of the three points.',
  3, 'C1', 60, 150, false, 'published'
),
(
  'speaking-abstract-question',
  'Abstract Discussion: Progress',
  'Is progress always an improvement? Give an example where change made something worse.',
  'You have thirty seconds to prepare. Speak for up to two minutes. Define progress before giving your example.',
  4, 'C1', 30, 120, false, 'published'
);

-- ---------------------------------------------------------------------------
-- ASSESSMENT RUBRICS (internal MULTILEVEL bands, not official conversions)
-- ---------------------------------------------------------------------------
insert into public.assessment_rubrics (skill, code, name_uz, name_en, description, max_band, weight)
values
('writing', 'task_achievement', 'Vazifani bajarish', 'Task achievement', 'Does the response address every part of the task with relevant, developed ideas?', 9, 0.25),
('writing', 'coherence_cohesion', 'Izchillik va bog''lanish', 'Coherence and cohesion', 'Is the text organised logically, with clear paragraphing and effective linking?', 9, 0.25),
('writing', 'lexical_resource', 'Leksik boylik', 'Lexical resource', 'Is the vocabulary varied, precise and appropriate to the register?', 9, 0.25),
('writing', 'grammatical_range', 'Grammatik qamrov va aniqlik', 'Grammatical range and accuracy', 'Is there a range of structures used accurately?', 9, 0.25),
('speaking', 'fluency_coherence', 'Ravonlik va izchillik', 'Fluency and coherence', 'Does the candidate speak at length without undue hesitation and organise ideas clearly?', 9, 0.25),
('speaking', 'lexical_resource', 'Leksik boylik', 'Lexical resource', 'Is vocabulary flexible and precise enough for the topic?', 9, 0.25),
('speaking', 'grammatical_range', 'Grammatik qamrov va aniqlik', 'Grammatical range and accuracy', 'Are complex structures used with reasonable accuracy?', 9, 0.25),
('speaking', 'pronunciation', 'Talaffuz', 'Pronunciation', 'Is speech intelligible, with appropriate stress and intonation?', 9, 0.25);

-- ---------------------------------------------------------------------------
-- CATEGORIES
-- ---------------------------------------------------------------------------
insert into public.content_categories (slug, name_uz, name_en, kind, sort_order) values
('environment', 'Atrof-muhit', 'Environment', 'reading', 1),
('history', 'Tarix', 'History', 'reading', 2),
('media', 'Media', 'Media', 'reading', 3),
('education', 'Ta''lim', 'Education', 'general', 4),
('language', 'Til', 'Language', 'general', 5),
('science', 'Fan', 'Science', 'reading', 6),
('society', 'Jamiyat', 'Society', 'general', 7),
('technology', 'Texnologiya', 'Technology', 'reading', 8)
on conflict (slug) do nothing;
