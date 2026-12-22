-- A month of sittings for the demo reader, so "Try the demo" opens on a garden that is already growing.
-- The demo account is shared and read-only, so these rows are all a visitor will ever see in it.
-- 15 sittings, 293 of 312 pages: the book is not finished. Goal 20 matches the demo reader's daily goal.

-- Start from a clean slate: drops anything visitors typed into the demo before it became read-only.
-- Scoped to the demo reader (user 1); on a fresh database it deletes nothing.
DELETE FROM reading_session WHERE my_book_id IN (SELECT id FROM my_book WHERE user_id = 1);

-- logged_at is the same evening as local_date, so the leaves (ordered by logged_at) follow the calendar.
INSERT INTO reading_session (my_book_id, local_date, logged_at, pages_read, goal_pages, pulled_forward, dragged)
VALUES
    (1, '2026-11-04', '2026-11-04 21:10:00+00', 22, 20,
     'The opening image of the orchard lit at dusk, every lantern a different colour.',
     'Three pages of family tree before anything happens.'),
    (1, '2026-11-06', '2026-11-06 20:45:00+00', 18, 20,
     'Wren finding the burnt corner of the orchard map in her grandmother''s sewing box.',
     'Fell asleep twice; the inn chapter is slow.'),
    (1, '2026-11-08', '2026-11-08 19:30:00+00', 20, 20,
     'The rule that a lantern only lights for someone who has told it a true thing.',
     'Too many keepers introduced at once, hard to tell them apart.'),
    (1, '2026-11-11', '2026-11-11 21:55:00+00', 20, 20,
     'Wren lying to the oldest lantern and watching it go dark in her hands.',
     'The weather description went on for a full page.'),
    (1, '2026-11-13', '2026-11-13 20:20:00+00', 21, 20,
     'Finally learning why the orchard''s east wall has no gate.',
     'Kept losing my place switching between the map and the text.'),
    (1, '2026-11-15', '2026-11-15 22:05:00+00', 15, 20,
     'Short chapter, but the bargain with the moth-seller was tense.',
     'Busy day, only read before bed.'),
    (1, '2026-11-18', '2026-11-18 20:40:00+00', 21, 20,
     'Tamsin and Wren arguing on the bridge felt real, both of them half right.',
     'The council''s seating rules took a while to explain.'),
    (1, '2026-11-20', '2026-11-20 21:15:00+00', 23, 20,
     'The council scene: the vote on closing the orchard came down to one keeper.',
     'Wanted more time with the dissenting keeper before the chapter cut away.'),
    (1, '2026-11-23', '2026-11-23 19:50:00+00', 19, 20,
     'A quiet chapter of Wren mending lanterns that made the stakes feel personal.',
     'Lost momentum after the big council chapter.'),
    (1, '2026-11-25', '2026-11-25 21:35:00+00', 20, 20,
     'The orchard map turns out to be drawn from the inside of the wall, not the outside.',
     'The letters chapter is a lot of small handwriting-style text.'),
    (1, '2026-11-28', '2026-11-28 20:00:00+00', 21, 20,
     'Night walk through the unlit rows; I read it with the lamp off for fun.',
     'Guessed the hidden keeper''s identity a little too early.'),
    (1, '2026-12-01', '2026-12-01 22:20:00+00', 12, 20,
     'One good line about lanterns remembering every face they have lit.',
     'Tired after exams, stopped mid-chapter.'),
    (1, '2026-12-04', '2026-12-04 20:30:00+00', 21, 20,
     'The frost night: the keepers carrying every lantern into the cellar in one long line.',
     'Repetitive middle section of the cellar scene.'),
    (1, '2026-12-08', '2026-12-08 21:00:00+00', 20, 20,
     'Tamsin admitting she burned the map, and why.',
     'The flashback interrupts right at the best moment.'),
    (1, '2026-12-13', '2026-12-13 20:15:00+00', 20, 20,
     'Wren walking up to the east wall with the last unlit lantern. Cannot stop now.',
     'Ended on a cliffhanger right before bed.');
