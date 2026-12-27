-- The full-text index of Artemis's messages (what people and Artemis wrote), which Drizzle doesn't
-- describe: each row's id is its `artemis_message_search_entries.id`. Lower case and without accents.
CREATE VIRTUAL TABLE `artemis_message_search` USING fts5(`text`, tokenize = 'unicode61 remove_diacritics 2');
