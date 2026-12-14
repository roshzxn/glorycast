PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS bible_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    file_slug TEXT NOT NULL UNIQUE,
    selected_font TEXT NOT NULL DEFAULT 'Baloo Thambi',
    copyright TEXT NOT NULL DEFAULT '',
    left_to_right INTEGER NOT NULL DEFAULT 1,
    booknames_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bible_verses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    version_id INTEGER NOT NULL REFERENCES bible_versions(id) ON DELETE CASCADE,
    book INTEGER NOT NULL,
    chapter INTEGER NOT NULL,
    verse INTEGER NOT NULL,
    word TEXT NOT NULL,
    UNIQUE(version_id, book, chapter, verse)
);

CREATE INDEX IF NOT EXISTS idx_bible_ref ON bible_verses(version_id, book, chapter, verse);

CREATE VIRTUAL TABLE IF NOT EXISTS bible_verses_fts USING fts5(
    word,
    content='bible_verses',
    content_rowid='id',
    tokenize='unicode61'
);

CREATE TRIGGER IF NOT EXISTS bible_verses_ai AFTER INSERT ON bible_verses BEGIN
    INSERT INTO bible_verses_fts(rowid, word) VALUES (new.id, new.word);
END;

CREATE TRIGGER IF NOT EXISTS bible_verses_ad AFTER DELETE ON bible_verses BEGIN
    INSERT INTO bible_verses_fts(bible_verses_fts, rowid, word) VALUES ('delete', old.id, old.word);
END;

CREATE TRIGGER IF NOT EXISTS bible_verses_au AFTER UPDATE ON bible_verses BEGIN
    INSERT INTO bible_verses_fts(bible_verses_fts, rowid, word) VALUES ('delete', old.id, old.word);
    INSERT INTO bible_verses_fts(rowid, word) VALUES (new.id, new.word);
END;

CREATE TABLE IF NOT EXISTS songs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    title2 TEXT NOT NULL DEFAULT '',
    cat TEXT NOT NULL DEFAULT 'My Songs',
    subcat TEXT NOT NULL DEFAULT '',
    font TEXT NOT NULL DEFAULT 'Baloo Thambi',
    font2 TEXT NOT NULL DEFAULT 'Cabin',
    lyrics TEXT NOT NULL,
    lyrics2 TEXT NOT NULL DEFAULT '',
    lyrics_plain TEXT NOT NULL DEFAULT '',
    lyrics2_plain TEXT NOT NULL DEFAULT '',
    slideseq TEXT NOT NULL DEFAULT '',
    key TEXT NOT NULL DEFAULT '',
    tags TEXT NOT NULL DEFAULT '',
    copy TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    yvideo TEXT NOT NULL DEFAULT '',
    bkgndfname TEXT NOT NULL DEFAULT '',
    timestamp TEXT NOT NULL DEFAULT '',
    rating INTEGER NOT NULL DEFAULT 0,
    chordsavailable INTEGER NOT NULL DEFAULT 0,
    usagecount INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_songs_cat_name ON songs(cat, name);
CREATE INDEX IF NOT EXISTS idx_songs_subcat ON songs(subcat);

CREATE VIRTUAL TABLE IF NOT EXISTS songs_fts USING fts5(
    name,
    title2,
    lyrics_plain,
    lyrics2_plain,
    subcat,
    tags,
    content='songs',
    content_rowid='id',
    tokenize='unicode61'
);

CREATE TRIGGER IF NOT EXISTS songs_ai AFTER INSERT ON songs BEGIN
    INSERT INTO songs_fts(rowid, name, title2, lyrics_plain, lyrics2_plain, subcat, tags)
    VALUES (new.id, new.name, new.title2, new.lyrics_plain, new.lyrics2_plain, new.subcat, new.tags);
END;

CREATE TRIGGER IF NOT EXISTS songs_ad AFTER DELETE ON songs BEGIN
    INSERT INTO songs_fts(songs_fts, rowid, name, title2, lyrics_plain, lyrics2_plain, subcat, tags)
    VALUES ('delete', old.id, old.name, old.title2, old.lyrics_plain, old.lyrics2_plain, old.subcat, old.tags);
END;

CREATE TRIGGER IF NOT EXISTS songs_au AFTER UPDATE ON songs BEGIN
    INSERT INTO songs_fts(songs_fts, rowid, name, title2, lyrics_plain, lyrics2_plain, subcat, tags)
    VALUES ('delete', old.id, old.name, old.title2, old.lyrics_plain, old.lyrics2_plain, old.subcat, old.tags);
    INSERT INTO songs_fts(rowid, name, title2, lyrics_plain, lyrics2_plain, subcat, tags)
    VALUES (new.id, new.name, new.title2, new.lyrics_plain, new.lyrics2_plain, new.subcat, new.tags);
END;

CREATE TABLE IF NOT EXISTS chords (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    lyrics TEXT NOT NULL DEFAULT '',
    chords TEXT NOT NULL DEFAULT '',
    key TEXT NOT NULL DEFAULT '',
    chordsby TEXT NOT NULL DEFAULT '',
    timestamp TEXT NOT NULL DEFAULT '',
    bpm INTEGER NOT NULL DEFAULT 0,
    notes TEXT NOT NULL DEFAULT '',
    timesignature TEXT NOT NULL DEFAULT '4/4',
    rhythm TEXT NOT NULL DEFAULT '',
    complexity TEXT NOT NULL DEFAULT '',
    tags TEXT NOT NULL DEFAULT '',
    rating INTEGER NOT NULL DEFAULT 0,
    original INTEGER NOT NULL DEFAULT 1,
    usagecount INTEGER NOT NULL DEFAULT 0,
    category TEXT NOT NULL DEFAULT 'General',
    additional TEXT NOT NULL DEFAULT '',
    songnum TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_chords_songnum ON chords(songnum);
CREATE INDEX IF NOT EXISTS idx_chords_title ON chords(title);

CREATE TABLE IF NOT EXISTS cross_references (
    from_book INTEGER NOT NULL,
    from_chapter INTEGER NOT NULL,
    from_verse INTEGER NOT NULL,
    to_book INTEGER NOT NULL,
    to_start_ch INTEGER NOT NULL,
    to_start_v INTEGER NOT NULL,
    to_end_ch INTEGER NOT NULL,
    to_end_v INTEGER NOT NULL,
    weight INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_crossref_from ON cross_references(from_book, from_chapter, from_verse, weight DESC);
