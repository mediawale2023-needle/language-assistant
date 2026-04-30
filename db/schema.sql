CREATE TABLE IF NOT EXISTS calls (
  id SERIAL PRIMARY KEY,
  call_sid TEXT UNIQUE NOT NULL,
  from_number TEXT,
  started_at TIMESTAMPTZ DEFAULT NOW(),
  ended_at TIMESTAMPTZ,
  duration_seconds INTEGER,
  transcript JSONB DEFAULT '[]'::jsonb,
  briefing JSONB
);

CREATE TABLE IF NOT EXISTS grammar_corrections (
  id SERIAL PRIMARY KEY,
  call_id INTEGER REFERENCES calls(id) ON DELETE CASCADE,
  original TEXT NOT NULL,
  corrected TEXT NOT NULL,
  error_type TEXT,
  explanation TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vocabulary (
  id SERIAL PRIMARY KEY,
  call_id INTEGER REFERENCES calls(id) ON DELETE CASCADE,
  word TEXT NOT NULL,
  meaning TEXT,
  example TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS news_topics (
  id SERIAL PRIMARY KEY,
  call_id INTEGER REFERENCES calls(id) ON DELETE CASCADE,
  category TEXT,
  headline TEXT,
  summary TEXT,
  source_url TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS progress (
  id SERIAL PRIMARY KEY,
  user_phone TEXT UNIQUE NOT NULL,
  streak_days INTEGER DEFAULT 0,
  total_calls INTEGER DEFAULT 0,
  total_corrections INTEGER DEFAULT 0,
  last_call_date DATE,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_corrections_call ON grammar_corrections(call_id);
CREATE INDEX IF NOT EXISTS idx_vocab_call ON vocabulary(call_id);
CREATE INDEX IF NOT EXISTS idx_topics_call ON news_topics(call_id);
