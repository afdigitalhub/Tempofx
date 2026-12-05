-- Academy module 13 (market structure and analysis in depth): allow lesson ids m13-l1 … m19-l9.
ALTER TABLE academy_progress DROP CONSTRAINT IF EXISTS academy_progress_lesson_id_check;
ALTER TABLE academy_progress ADD CONSTRAINT academy_progress_lesson_id_check CHECK (lesson_id ~ '^m(0[1-9]|1[0-9])-l[1-9]$');
